import { expect } from "@playwright/test";
import { test, ADMIN_USER, EDITOR_USER } from "./fixtures";
import { loginAs } from "../helpers/auth";
import { clearMailpitForAddress, waitForEmail, getMailpitMessage } from "../helpers/mailpit";
import { getPrisma, setAppSetting } from "../helpers/test-db";

async function openTemplateEditor(
	page: import("@playwright/test").Page,
	descriptionText: string,
) {
	const card = page
		.getByTestId("email-template-card")
		.filter({ hasText: descriptionText });
	await card.getByRole("button").click();
}

test.describe("Admin Settings - Email Templates", () => {
	test.beforeEach(async ({ adminSettingsPage }) => {
		await adminSettingsPage.goto();
		await adminSettingsPage.page.getByTestId("settings-tab-emails").click();
		await expect(
			adminSettingsPage.page.getByRole("heading", {
				name: "Email Templates",
			}),
		).toBeVisible();
	});

	test("displays email templates from database", async ({ page }) => {
		await expect(
			page.getByText("Sent when a new submission is created"),
		).toBeVisible();
		await expect(
			page.getByText("Sent when a reviewer is assigned to a submission"),
		).toBeVisible();
		await expect(
			page.getByText("Sent when a submission is accepted"),
		).toBeVisible();
		await expect(
			page.getByText("Sent when a submission is rejected"),
		).toBeVisible();
	});

	test("shows active/disabled badges", async ({ page }) => {
		const activeBadges = page.locator("[data-slot='badge']", {
			hasText: "Active",
		});
		await expect(activeBadges.first()).toBeVisible();
	});

	test("can open edit dialog for template", async ({ page }) => {
		await openTemplateEditor(
			page,
			"Sent when a new submission is created",
		);

		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();
		await expect(dialog.getByLabel("Subject")).toBeVisible();
		await expect(dialog.getByLabel("Body")).toBeVisible();
		await expect(dialog.getByLabel("CC", { exact: true })).toBeVisible();
		await expect(dialog.getByLabel("BCC", { exact: true })).toBeVisible();
		await expect(dialog.getByRole("switch", { name: "Active" })).toBeVisible();
		await expect(dialog.getByText("Available placeholders")).toBeVisible();
	});

	test("can edit and save email template subject", async ({ page }) => {
		await openTemplateEditor(
			page,
			"Sent when a new submission is created",
		);

		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();

		const subjectInput = dialog.getByLabel("Subject");
		const originalSubject = await subjectInput.inputValue();
		const newSubject = `${originalSubject} [EDITED]`;
		await subjectInput.clear();
		await subjectInput.fill(newSubject);

		await dialog.getByRole("button", { name: "Save" }).click();

		await expect(page.getByText(/saved/i)).toBeVisible();

		await expect(dialog).not.toBeVisible();

		await expect(page.getByText(newSubject)).toBeVisible();

		const db = getPrisma();
		await db.emailTemplate.update({
			where: { eventType: "SUBMISSION_RECEIVED" },
			data: { subject: originalSubject },
		});
	});

	test("refuses to save an unknown placeholder", async ({ page }) => {
		await openTemplateEditor(page, "Sent when a new submission is created");
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Body").fill("Dear {{autorName}}");
		await dialog.getByRole("button", { name: "Save" }).click();

		await expect(
			page.getByText("Unknown placeholders: {{autorName}}"),
		).toBeVisible();
		await expect(dialog).toBeVisible();
	});

	test("can toggle template enabled state", async ({ page }) => {
		const db = getPrisma();
		const template = await db.emailTemplate.findUnique({
			where: { eventType: "DEADLINE_APPROACHING" },
		});
		const originalEnabled = template!.isEnabled;

		await openTemplateEditor(
			page,
			"Sent when a deadline is approaching",
		);

		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();

		await dialog.getByRole("switch", { name: "Active" }).click();
		await dialog.getByRole("button", { name: "Save" }).click();

		await expect(page.getByText(/saved/i)).toBeVisible();

		const updated = await db.emailTemplate.findUnique({
			where: { eventType: "DEADLINE_APPROACHING" },
		});
		expect(updated!.isEnabled).toBe(!originalEnabled);

		await db.emailTemplate.update({
			where: { eventType: "DEADLINE_APPROACHING" },
			data: { isEnabled: originalEnabled },
		});
	});

	test("can edit CC and BCC fields", async ({ page }) => {
		await openTemplateEditor(
			page,
			"Sent when a new user account is created",
		);

		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();

		const ccInput = dialog.getByLabel("CC", { exact: true });
		const bccInput = dialog.getByLabel("BCC", { exact: true });
		await ccInput.clear();
		await ccInput.fill("cc-test@example.com");
		await bccInput.clear();
		await bccInput.fill("bcc1@example.com, bcc2@example.com");
		await dialog.getByRole("button", { name: "Save" }).click();

		await expect(page.getByText(/saved/i)).toBeVisible();

		const db = getPrisma();
		const updated = await db.emailTemplate.findUnique({
			where: { eventType: "ACCOUNT_CREATED" },
		});
		expect(updated!.ccEmails).toEqual(["cc-test@example.com"]);
		expect(updated!.bccEmails).toEqual([
			"bcc1@example.com",
			"bcc2@example.com",
		]);

		await db.emailTemplate.update({
			where: { eventType: "ACCOUNT_CREATED" },
			data: { ccEmails: [], bccEmails: [] },
		});
	});

	test("rejects a template save replayed by an editor", async ({ page }) => {
		const where = { eventType: "PASSWORD_RESET" } as const;
		const db = getPrisma();
		const { description } = await db.emailTemplate.findUniqueOrThrow({ where });
		await openTemplateEditor(page, description!);

		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("BCC", { exact: true }).fill("editor-bcc@example.com");
		const saveRequest = page.waitForRequest(
			(r) =>
				r.method() === "POST" &&
				(r.postData() ?? "").includes("editor-bcc@example.com"),
		);
		await dialog.getByRole("button", { name: "Save" }).click();
		const saved = await saveRequest;
		expect((await saved.response())?.status()).toBe(200);
		await db.emailTemplate.update({ where, data: { bccEmails: [] } });

		await loginAs(page, EDITOR_USER, { clearCookies: true });
		const replay = await page.request.post(saved.url(), {
			headers: { ...saved.headers(), "sec-fetch-site": "same-origin" },
			data: saved.postData()!,
		});

		expect(replay.status()).toBe(403);
		const after = await db.emailTemplate.findUniqueOrThrow({ where });
		expect(after.bccEmails).toEqual([]);
	});
});

test.describe("Admin Settings - Email Footer", () => {
	test.beforeEach(async ({ adminSettingsPage }) => {
		await adminSettingsPage.goto();
		await adminSettingsPage.page.getByTestId("settings-tab-emails").click();
		await expect(
			adminSettingsPage.page.getByRole("heading", {
				name: "Email Templates",
			}),
		).toBeVisible();
	});

	test("admin can configure email footer", async ({ page }) => {
		const footerText = "Best regards,\nConference Committee";

		const footerTextarea = page.getByLabel("Footer text");
		await expect(footerTextarea).toBeVisible();
		await footerTextarea.clear();
		await footerTextarea.fill(footerText);
		await page.getByRole("button", { name: "Save Footer" }).click();

		await expect(page.getByText(/saved/i)).toBeVisible({ timeout: 5000 });

		await setAppSetting(
			"EMAIL_FOOTER_TEXT" as Parameters<typeof setAppSetting>[0],
			"",
		);
	});
});

test.describe("Admin Settings - Placeholder Tooltips & Test Email", () => {
	test.describe.configure({ mode: "serial" });

	test.beforeEach(async ({ adminSettingsPage }) => {
		await adminSettingsPage.goto();
		await adminSettingsPage.page.getByTestId("settings-tab-emails").click();
		await expect(
			adminSettingsPage.page.getByRole("heading", {
				name: "Email Templates",
			}),
		).toBeVisible();
	});

	test("shows tooltip on placeholder badge hover", async ({ page }, testInfo) => {
		// Tooltips don't work on mobile (no hover)
		test.skip(testInfo.project.name === "mobile-admin", "No hover on mobile");

		await openTemplateEditor(
			page,
			"Sent when a new submission is created",
		);
		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();

		const badge = dialog.getByText("{{submissionTitle}}", { exact: true });
		await badge.hover();

		await expect(
			page.getByRole("tooltip", { name: "Title of the submission" }),
		).toBeVisible();
	});

	test("sends test email with placeholder data", async ({ page }) => {
		await clearMailpitForAddress(ADMIN_USER.email);
		await openTemplateEditor(
			page,
			"Sent when a new submission is created",
		);
		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();

		await dialog.getByRole("button", { name: "Send Test" }).click();

		await expect(
			page.getByText(/test email sent/i),
		).toBeVisible({ timeout: 15000 });

		const email = await waitForEmail(
			ADMIN_USER.email,
			"[TEST]",
			10000,
		);
		expect(email).not.toBeNull();
		expect(email!.Subject).toContain("[TEST]");

		const emailDetails = await getMailpitMessage(email!.ID);
		expect(emailDetails).not.toBeNull();
		expect(emailDetails!.Text).toContain("Ada Lovelace");
		expect(emailDetails!.Text).toContain("Example Submission Title");
	});

	test("appends the configured footer to a delivered email", async ({ page }) => {
		const footerText = "Best regards, the {{conferenceName}} Committee";
		await setAppSetting(
			"EMAIL_FOOTER_TEXT" as Parameters<typeof setAppSetting>[0],
			footerText,
		);
		await clearMailpitForAddress(ADMIN_USER.email);

		try {
			await openTemplateEditor(page, "Sent when a new submission is created");
			const dialog = page.getByRole("dialog");
			await expect(dialog).toBeVisible();

			await dialog.getByRole("button", { name: "Send Test" }).click();
			await expect(page.getByText(/test email sent/i)).toBeVisible({ timeout: 15000 });

			const email = await waitForEmail(ADMIN_USER.email, "[TEST]", 10000);
			expect(email).not.toBeNull();
			const emailDetails = await getMailpitMessage(email!.ID);
			expect(emailDetails!.Text).toContain("Best regards, the");
			expect(emailDetails!.Text).not.toContain("{{conferenceName}}");
		} finally {
			await setAppSetting(
				"EMAIL_FOOTER_TEXT" as Parameters<typeof setAppSetting>[0],
				"",
			);
		}
	});
});
