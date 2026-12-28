import type { Page } from "@playwright/test";
import { test, expect } from "../helpers/base-fixtures";
import {
	addPresentationToSession,
	createProgramSession,
	createSubmission,
	createSubmissionWithAssignment,
	createSubmissionWithDecision,
	createSubmissionWithReview,
	deleteProgramSession,
	getAssignmentStatus,
	getPrisma,
} from "../helpers/test-db";
import {
	AssignmentStatus,
	EditorDecisionType,
	SubmissionStatus,
} from "../../src/generated/prisma/enums";
import { withdrawAsAuthor } from "../helpers/submission-actions";
import { ADMIN_USER } from "../helpers/test-users";
import { loginAs } from "../helpers/auth";

interface NewSubmission {
	testRunId: string;
	title: string;
}

const inStatus = (status: SubmissionStatus) => async (data: NewSubmission) =>
	(await createSubmission({ ...data, status })).id;

const WITHDRAWABLE = {
	DRAFT: inStatus(SubmissionStatus.DRAFT),
	SUBMITTED: inStatus(SubmissionStatus.SUBMITTED),
	UNDER_REVIEW: async (data: NewSubmission) =>
		(await createSubmissionWithAssignment(data)).submissionId,
	REVIEWS_COMPLETE: inStatus(SubmissionStatus.REVIEWS_COMPLETE),
	AWAITING_DECISION: async (data: NewSubmission) =>
		(await createSubmissionWithReview(data)).submissionId,
	REVISE_REQUIRED: async (data: NewSubmission) =>
		(
			await createSubmissionWithDecision({
				...data,
				editorDecision: EditorDecisionType.REVISE_AND_RESUBMIT,
			})
		).submissionId,
	RESUBMITTED: inStatus(SubmissionStatus.RESUBMITTED),
	CONDITIONALLY_ACCEPTED: inStatus(SubmissionStatus.CONDITIONALLY_ACCEPTED),
};

async function expectWithdrawn(page: Page) {
	await expect(
		page.locator('[data-testid="submission-status"]').first(),
	).toContainText("Withdrawn", { timeout: 10000 });
}

test.describe("Author Withdrawal", () => {
	for (const [status, create] of Object.entries(WITHDRAWABLE)) {
		test(`author withdraws ${status} submission`, async ({ page, testRun, cleanup }) => {
			const id = await create({
				testRunId: testRun.testRunId,
				title: `Withdraw ${status} Test`,
			});
			cleanup.track(id);

			await withdrawAsAuthor(page, id);

			await expect(page.locator("[data-sonner-toast]")).toBeVisible({ timeout: 10000 });
			await expectWithdrawn(page);
		});
	}

	test("author withdraws ACCEPTED submission and its scheduled slot is cancelled", async ({
		page,
		testRun,
		cleanup,
	}) => {
		const { id } = await createSubmission({
			testRunId: testRun.testRunId,
			title: "Withdraw Accepted Test",
			status: SubmissionStatus.ACCEPTED,
		});
		cleanup.track(id);
		const sessionId = await createProgramSession({
			testRunId: testRun.testRunId,
			title: "Withdraw Accepted Session",
			startAt: new Date("2030-01-01T10:00:00Z"),
			endAt: new Date("2030-01-01T11:00:00Z"),
		});
		const slotId = await addPresentationToSession(sessionId, id);

		await withdrawAsAuthor(page, id);

		await expectWithdrawn(page);
		const slot = await getPrisma().presentationSlot.findUniqueOrThrow({ where: { id: slotId } });
		expect(slot.cancelled).toBe(true);
		await deleteProgramSession(sessionId);
	});

	test("withdrawn submission hides action buttons", async ({ page, testRun, cleanup }) => {
		const { id } = await createSubmission({
			testRunId: testRun.testRunId,
			title: "Withdraw Actions Hidden Test",
			status: SubmissionStatus.SUBMITTED,
		});
		cleanup.track(id);

		await withdrawAsAuthor(page, id);
		await expect(page.locator("[data-sonner-toast]")).toBeVisible({ timeout: 10000 });

		// Scoped to the page body: the just-closed confirm dialog keeps its own
		// "Withdraw Submission" button in the DOM, which trips strict mode.
		const actions = page.getByRole("main");
		await expect(actions.getByRole("button", { name: "Edit Submission" })).not.toBeVisible();
		await expect(actions.getByRole("button", { name: "Withdraw Submission" })).not.toBeVisible();
	});

	for (const status of [SubmissionStatus.UNDER_REVIEW, SubmissionStatus.REVIEWS_COMPLETE]) {
		test(`withdrawal from ${status} cancels active reviewer assignments`, async ({
			page,
			testRun,
			cleanup,
		}) => {
			const { submissionId, assignmentId } = await createSubmissionWithAssignment({
				testRunId: testRun.testRunId,
				title: `Withdraw Cancels From ${status}`,
			});
			cleanup.track(submissionId);
			await getPrisma().submission.update({
				where: { id: submissionId },
				data: { status },
			});

			await withdrawAsAuthor(page, submissionId);
			await expect(page.locator("[data-sonner-toast]")).toBeVisible({ timeout: 10000 });

			expect(await getAssignmentStatus(assignmentId)).toBe(AssignmentStatus.CANCELLED);
		});
	}

	test("admin sees withdrawn submission with correct status", async ({
		page,
		testRun,
		cleanup,
	}) => {
		const { id } = await createSubmission({
			testRunId: testRun.testRunId,
			title: "Admin Sees Withdrawn Test",
			status: SubmissionStatus.SUBMITTED,
		});
		cleanup.track(id);
		await withdrawAsAuthor(page, id);
		await expect(page.locator("[data-sonner-toast]")).toBeVisible({ timeout: 10000 });

		await loginAs(page, ADMIN_USER, { clearCookies: true });
		await page.goto(`/admin/submissions/${id}`);

		await expect(page.getByText("Withdrawn").first()).toBeVisible({ timeout: 10000 });
	});
});
