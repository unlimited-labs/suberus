import { describe, expect, it } from "vitest";
import {
	getAssignmentForReview,
	submitReview,
} from "@/features/reviews/server/reviews";
import { DEFAULT_ORAL_PRESENTATION_CONFIG } from "@/features/settings/defaults";
import { SUBMISSION_TYPE_TO_KEY } from "@/features/settings/types";
import {
	checkAndTriggerReviewCompletion,
	submitEditorDecision,
} from "@/features/workflow/server/workflow";
import { prisma } from "@/shared/server/db.server";
import {
	addCompletedReview,
	createSubmission,
	createUser,
	sentEmails,
	statusOf,
} from "./fixtures";

async function underReview(requiredReviewers = 2) {
	await prisma.appSetting.create({
		data: {
			key: SUBMISSION_TYPE_TO_KEY.ABSTRACT,
			value: {
				...DEFAULT_ORAL_PRESENTATION_CONFIG,
				requiredReviewers,
				requiresEditorDecision: false,
			},
		},
	});
	const owner = await createUser();
	return createSubmission(owner.id, { status: "UNDER_REVIEW" });
}

describe("reviewers decide", () => {
	it.each([
		["ACCEPT", "ACCEPTED", "DECISION_ACCEPTED"],
		[
			"ACCEPT_WITH_MINOR_REVISIONS",
			"CONDITIONALLY_ACCEPTED",
			"DECISION_CONDITIONALLY_ACCEPTED",
		],
		["REVISE_AND_RESUBMIT", "REVISE_REQUIRED", "DECISION_REVISE_REQUIRED"],
		["REJECT", "REJECTED", "DECISION_REJECTED"],
	] as const)("unanimous %s → %s", async (decision, status, event) => {
		const { id } = await underReview();
		await addCompletedReview(id, decision);
		await addCompletedReview(id, decision);

		await checkAndTriggerReviewCompletion(id);

		expect(await statusOf(id)).toBe(status);
		expect(sentEmails().map((m) => m.event)).toContain(event);
	});

	it("leaves disagreement to the editor", async () => {
		const { id } = await underReview();
		await addCompletedReview(id, "ACCEPT");
		await addCompletedReview(id, "REJECT");

		await checkAndTriggerReviewCompletion(id);

		expect(await statusOf(id)).toBe("REVIEWS_COMPLETE");
	});

	it("waits for the required number of reviews", async () => {
		const { id } = await underReview();
		await addCompletedReview(id, "ACCEPT");

		await checkAndTriggerReviewCompletion(id);

		expect(await statusOf(id)).toBe("UNDER_REVIEW");
	});
});

describe("the editor decides", () => {
	it.each([
		["ACCEPT", "ACCEPTED", "DECISION_ACCEPTED"],
		[
			"CONDITIONALLY_ACCEPT",
			"CONDITIONALLY_ACCEPTED",
			"DECISION_CONDITIONALLY_ACCEPTED",
		],
		["REVISE_AND_RESUBMIT", "REVISE_REQUIRED", "DECISION_REVISE_REQUIRED"],
		["REJECT", "REJECTED", "DECISION_REJECTED"],
	] as const)("%s → %s", async (decision, status, event) => {
		const [owner, editor] = [await createUser(), await createUser("EDITOR")];
		const { id } = await createSubmission(owner.id, {
			status: "AWAITING_DECISION",
		});

		await submitEditorDecision(id, editor.id, decision, "why", "Dear author");

		expect(await statusOf(id)).toBe(status);
		expect(
			await prisma.editorDecision.findFirst({ where: { submissionId: id } }),
		).toMatchObject({ decision, editorId: editor.id, reasoning: "why" });
		expect(sentEmails()).toContainEqual(
			expect.objectContaining({
				event,
				variables: expect.objectContaining({ letterToAuthor: "Dear author" }),
			}),
		);
	});
});

it("keeps a review away from other reviewers", async () => {
	const { id } = await underReview();
	const reviewer = await createUser("REVIEWER");
	const stranger = await createUser("REVIEWER");
	const assignment = await prisma.reviewAssignment.create({
		data: {
			submissionId: id,
			reviewerId: reviewer.id,
			round: 1,
			status: "PENDING",
			orderIndex: 0,
		},
	});

	expect(await getAssignmentForReview(assignment.id, stranger.id)).toBeNull();
	expect(
		await submitReview(assignment.id, stranger.id, {
			decision: "ACCEPT",
			comments: "",
		}),
	).toMatchObject({ success: false });
	expect(await prisma.review.count()).toBe(0);
});
