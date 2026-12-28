import { test, expect } from "./fixtures";
import { createSubmission, getPrisma, getTestUserIds } from "../helpers/test-db";
import { REVIEWER_USER } from "../helpers/test-users";
import { skipOnMobile } from "../helpers/skip-on-mobile";
import { SubmissionStatus, SubmissionType } from "../../src/generated/prisma/enums";

test.describe("Author - My Submissions List", () => {
	test("displays submissions page with New Submission button", async ({ page }) => {
		await page.goto("/submissions");

		await expect(page.getByRole("heading", { name: "Submissions" })).toBeVisible();
		await expect(page.getByRole("link", { name: "New Submission", exact: true })).toBeVisible();
	});

	test("shows empty state or submissions list after loading", async ({ page }) => {
		await page.goto("/submissions");

		await expect(page.getByRole("heading", { name: "Submissions" })).toBeVisible({ timeout: 10000 });
	});

	test("clicking New Submission navigates to form", async ({ page }) => {
		await page.goto("/submissions");

		await page.getByRole("link", { name: "New Submission", exact: true }).click();
		await page.waitForURL("/submissions/new", { timeout: 15000 });

		await expect(page.getByLabel("Title")).toBeVisible({ timeout: 10000 });
	});
});

test.describe("Author - Submission Detail View", () => {
	test("can view submission detail", async ({ page, testRun, cleanup }) => {
		const { id, title } = await createSubmission({
			testRunId: testRun.testRunId,
			title: "Author View Detail Test",
			status: SubmissionStatus.SUBMITTED,
		});
		cleanup.track(id);

		await page.goto(`/submissions/${id}`);

		await expect(page.getByText(title)).toBeVisible();
	});

	test("submission detail shows tabs (Overview, History)", async ({ page, testRun, cleanup }, testInfo) => {
		// Skip on mobile - tabs may be displayed differently
		skipOnMobile(testInfo);

		const { id } = await createSubmission({
			testRunId: testRun.testRunId,
			title: "Author View Tabs Test",
			status: SubmissionStatus.SUBMITTED,
		});
		cleanup.track(id);

		await page.goto(`/submissions/${id}`);

		await expect(page.getByRole("tab", { name: /Overview/i })).toBeVisible();
		await expect(page.getByRole("tab", { name: /History/i })).toBeVisible();
	});

	test("submission detail shows status", async ({ page, testRun, cleanup }, testInfo) => {
		const { id } = await createSubmission({
			testRunId: testRun.testRunId,
			title: "Author View Status Test",
			status: SubmissionStatus.SUBMITTED,
		});
		cleanup.track(id);

		await page.goto(`/submissions/${id}`);

		if (testInfo.project.name.includes("mobile")) {
			const mobileSidebar = page.locator('[data-testid="submission-sidebar"]');
			await expect(mobileSidebar.getByTestId("submission-status")).toBeVisible();
		} else {
			await expect(page.getByTestId("submission-status").first()).toBeVisible();
		}
	});

	test("author info is visible in Overview tab", async ({ page, testRun, cleanup }, testInfo) => {
		// Skip on mobile - tabs may be displayed differently
		skipOnMobile(testInfo);

		const { id } = await createSubmission({
			testRunId: testRun.testRunId,
			title: "Author View Authors Test",
			status: SubmissionStatus.SUBMITTED,
			withAuthor: true,
		});
		cleanup.track(id);

		await page.goto(`/submissions/${id}`);

		await expect(page.getByText("Test Author")).toBeVisible();
	});

	test("can switch to History tab and see status history", async ({ page, testRun, cleanup }, testInfo) => {
		// Skip on mobile - tabs may be displayed differently
		skipOnMobile(testInfo);

		const { id } = await createSubmission({
			testRunId: testRun.testRunId,
			title: "Author View History Test",
			status: SubmissionStatus.SUBMITTED,
		});
		cleanup.track(id);

		await page.goto(`/submissions/${id}`);
		await page.getByRole("tab", { name: /History/i }).click();

		await expect(page.getByText(/Submitted/i).first()).toBeVisible();
	});

	for (const { type, mode } of [
		{ type: SubmissionType.POSTER, mode: "single-blind" },
		{ type: SubmissionType.ABSTRACT, mode: "double-blind" },
	]) {
		test(`author's page data never names the reviewer who completed the round (${mode})`, async ({ page, testRun, cleanup }) => {
			const { id, title } = await createSubmission({
				testRunId: testRun.testRunId,
				title: `Blind History ${mode}`,
				type,
				status: SubmissionStatus.UNDER_REVIEW,
			});
			cleanup.track(id);
			const { reviewerUserId } = await getTestUserIds();
			const event = await getPrisma().activityLog.create({
				data: {
					type: "SUBMISSION_STATUS_CHANGED",
					submissionId: id,
					performedBy: reviewerUserId,
					detail: {
						type: "SUBMISSION_STATUS_CHANGED",
						fromStatus: SubmissionStatus.UNDER_REVIEW,
						toStatus: SubmissionStatus.REVIEWS_COMPLETE,
						round: 1,
						event: "ALL_REVIEWS_COMPLETE",
						reason: "All reviews completed - auto-transition",
					},
				},
			});

			const html = await (await page.request.get(`/submissions/${id}`)).text();

			expect(html).toContain(title);
			expect(html).toContain(event.id);
			expect(html).not.toContain(`${REVIEWER_USER.firstName} ${REVIEWER_USER.lastName}`);
			expect(html).not.toContain(reviewerUserId);
		});
	}

	test("back button navigates to submissions list", async ({ page, testRun, cleanup }) => {
		const { id } = await createSubmission({
			testRunId: testRun.testRunId,
			title: "Author View Back Test",
			status: SubmissionStatus.SUBMITTED,
		});
		cleanup.track(id);

		await page.goto(`/submissions/${id}`);
		await page.getByRole("link", { name: /Back/i }).click();
		await page.waitForURL("/submissions");

		await expect(page.getByRole("heading", { name: "Submissions" })).toBeVisible();
	});

	test("submission appears in list", async ({ page, testRun, cleanup }, testInfo) => {
		const { id, title } = await createSubmission({
			testRunId: testRun.testRunId,
			title: "Author View List Test",
			status: SubmissionStatus.SUBMITTED,
		});
		cleanup.track(id);

		await page.goto("/submissions");

		if (testInfo.project.name.includes("mobile")) {
			const mobileCards = page.getByTestId("mobile-submissions-cards");
			await expect(mobileCards.getByText(title)).toBeVisible({ timeout: 15000 });
		} else {
			await expect(page.getByText(title).first()).toBeVisible({ timeout: 15000 });
		}
	});
});
