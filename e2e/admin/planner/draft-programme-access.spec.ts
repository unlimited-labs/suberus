import type { Request } from "@playwright/test";
import { loginAs } from "../../helpers/auth";
import {
	createProgramSession,
	createProgramTrack,
	createRoom,
	createScheduleBreak,
	getTestUserIds,
	setSchedulePublished,
} from "../../helpers/test-db";
import { EDITOR_USER, TEST_USER } from "../../helpers/test-users";
import { ProgramPlannerPage } from "../../pom/program-planner.page";
import { expect, isoDay, resetPlannerProgramDefaults, test } from "./fixtures";

test.describe.serial("Planner — draft programme", () => {
	test.beforeEach(async () => {
		await resetPlannerProgramDefaults();
		await setSchedulePublished(false);
	});
	test.afterAll(() => setSchedulePublished(false));

	test("an editor reads it, a participant replaying the same requests does not", async ({
		page,
		testRun,
	}) => {
		const id = testRun.testRunId;
		const slot = { startAt: isoDay(0, 10), endAt: isoDay(0, 12) };
		const roomId = await createRoom(id, "Secret room");
		await createProgramTrack(id, "Secret track", { color: "#ef4444" });
		const sessionId = await createProgramSession({
			testRunId: id,
			title: "Secret keynote",
			roomId,
			...slot,
		});
		await createScheduleBreak(id, { title: "Secret dinner", ...slot });
		const names = ["room", "track", "keynote", "dinner"].map((n) => `${id}_Secret ${n}`);

		await loginAs(page, EDITOR_USER, { clearCookies: true });
		await page.goto("/admin/dashboard");
		// Client-side navigation: a full load would read the data on the server.
		const reads = names.map((name) =>
			page.waitForResponse(
				async (r) =>
					r.url().includes("/_serverFn/") &&
					(await r.text().catch(() => "")).includes(name),
			),
		);
		await page.getByRole("link", { name: "Program Planner" }).first().click();
		const requests: Request[] = (await Promise.all(reads)).map((r) => r.request());
		expect(new Set(requests.map((r) => r.url())).size).toBe(names.length);
		await expect(new ProgramPlannerPage(page).sessionCard(sessionId)).toBeVisible();

		await loginAs(page, TEST_USER, { clearCookies: true });
		for (const [i, request] of requests.entries()) {
			const replay = await page.request.get(request.url(), {
				headers: { ...request.headers(), "sec-fetch-site": "same-origin" },
			});
			expect(replay.status(), names[i]).toBe(403);
			expect(await replay.text()).not.toContain("Secret");
		}
	});

	test("a participant learns that it is published, not who did it", async ({ page }) => {
		const { adminUserId } = await getTestUserIds();
		await setSchedulePublished(true, adminUserId);

		await loginAs(page, TEST_USER, { clearCookies: true });
		const state = page.waitForResponse(
			async (r) =>
				r.url().includes("/_serverFn/") &&
				(await r.text().catch(() => "")).includes('"PUBLISHED"'),
		);
		await page.goto("/submissions");

		const body = await (await state).text();
		expect(body).not.toContain(adminUserId);
		expect(body).not.toContain("publishedAt");
	});
});
