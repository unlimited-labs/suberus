import type { Request } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { getPrisma, setAppSetting } from "../helpers/test-db";
import { ProgramSettingsPage } from "../pom/program-settings.page";
import { EDITOR_USER, expect, test } from "./fixtures";

test("an editor cannot replay what an administrator saved in Settings", async ({
	page,
	testRun,
	adminSettingsPage,
}) => {
	test.slow();
	const db = getPrisma();
	const name = testRun.prefix("Admin only");
	const saved: Request[] = [];
	page.on("request", (r) => {
		if (r.method() === "POST" && r.url().includes("/_serverFn/")) saved.push(r);
	});

	await adminSettingsPage.goto();
	await adminSettingsPage.switchToSurveyTab();
	await page.getByTestId("add-question-button").click();
	await page.getByRole("dialog").getByLabel("Question label").fill(name);
	await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
	await expect(page.getByText("Question added")).toBeVisible();

	await page.goto("/admin/settings?tab=tracks");
	await page.getByRole("button", { name: "Create Track" }).click();
	await page.getByRole("dialog").getByLabel("Name").fill(name);
	await page.getByRole("button", { name: "Create", exact: true }).click();
	await expect(page.getByText("Track created")).toBeVisible();

	const program = new ProgramSettingsPage(page);
	await program.goto();
	await program.createRoom({ name });
	await program.createProgramTrack({ name });

	await page.goto("/admin/settings?tab=submissions");
	await adminSettingsPage.saveAllButton.click();
	await expect(page.getByText("Submission settings saved")).toBeVisible();

	const writes = saved.filter((r) => {
		const body = r.postData() ?? "";
		return body.includes(name) || body.includes("heuristic");
	});
	expect(writes).toHaveLength(5);
	for (const write of writes) {
		expect((await write.response())?.status()).toBe(200);
	}

	const rows = () =>
		Promise.all([
			db.surveyQuestion.count({ where: { label: name } }),
			db.conferenceTrack.count({ where: { name } }),
			db.room.count({ where: { name } }),
			db.programTrack.count({ where: { name } }),
		]);
	expect(await rows()).toEqual([1, 1, 1, 1]);
	await db.surveyQuestion.deleteMany({ where: { label: name } });
	await db.conferenceTrack.deleteMany({ where: { name } });
	await db.room.deleteMany({ where: { name } });
	await db.programTrack.deleteMany({ where: { name } });

	const ai = { where: { key: "EXTRACTION_AI" } };
	const { value } = await db.appSetting.findUniqueOrThrow(ai);
	await setAppSetting("EXTRACTION_AI", !value);
	try {
		await loginAs(page, EDITOR_USER, { clearCookies: true });
		for (const write of writes) {
			const replay = await page.request.post(write.url(), {
				headers: { ...write.headers(), "sec-fetch-site": "same-origin" },
				data: write.postData()!,
			});
			expect(replay.status()).toBe(403);
		}
		expect(await rows()).toEqual([0, 0, 0, 0]);
		expect((await db.appSetting.findUniqueOrThrow(ai)).value).toBe(!value);
	} finally {
		await setAppSetting("EXTRACTION_AI", value);
	}
});
