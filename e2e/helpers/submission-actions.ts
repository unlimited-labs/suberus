import { expect, type Page } from "@playwright/test";
import { SubmissionPage, VALID_SUBMISSION } from "../submissions/fixtures";
import { loginAs } from "./auth";
import { TEST_USER } from "./test-users";

/**
 * Submission-detail actions live either as a contextual primary button or as
 * items in the "Actions" dropdown (sidebar). These helpers run/assert an action
 * regardless of which form it currently takes.
 */

const ACTIONS_TRIGGER = "submission-actions-trigger";

function primaryButton(page: Page, name: string) {
	return page.getByRole("button", { name, exact: true });
}

function menuItem(page: Page, name: string) {
	return page.getByRole("menuitem", { name, exact: true });
}

export async function runSubmissionAction(page: Page, name: string) {
	const primary = primaryButton(page, name);
	if (await primary.isVisible().catch(() => false)) {
		await primary.click();
		return;
	}
	await page.getByTestId(ACTIONS_TRIGGER).click();
	await menuItem(page, name).click();
}

export async function expectActionAvailable(page: Page, name: string) {
	if (await primaryButton(page, name).isVisible().catch(() => false)) return;
	await page.getByTestId(ACTIONS_TRIGGER).click();
	await expect(menuItem(page, name)).toBeVisible();
	await page.keyboard.press("Escape");
}

export async function expectActionUnavailable(page: Page, name: string) {
	await expect(primaryButton(page, name)).toHaveCount(0);
	await page.getByTestId(ACTIONS_TRIGGER).click();
	await expect(menuItem(page, name)).toHaveCount(0);
	await page.keyboard.press("Escape");
}

export async function withdrawAsAuthor(page: Page, submissionId: string) {
	await loginAs(page, TEST_USER, { clearCookies: true });
	await page.goto(`/submissions/${submissionId}`);
	await page.getByRole("button", { name: "Withdraw Submission" }).click();
	await page
		.locator("[role=dialog]")
		.getByRole("button", { name: "Withdraw Submission" })
		.click();
}

/** Leaves the author as filled in from the session: the signed-in user. */
export async function fillSubmissionForm(page: Page, title: string) {
	const form = new SubmissionPage(page);
	await form.goto();
	await form.selectType("ABSTRACT");
	await form.fillTitle(title);
	await form.fillContent(VALID_SUBMISSION.content);
	await form.fillAffiliation(0, "Test University");
	for (const keyword of VALID_SUBMISSION.keywords) {
		await form.addKeyword(keyword);
	}
}
