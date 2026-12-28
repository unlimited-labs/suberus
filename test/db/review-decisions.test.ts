import { describe, expect, it } from "vitest";
import {
	getAssignmentForReview,
	submitReview,
} from "@/features/reviews/server/reviews";
import { DEFAULT_ORAL_PRESENTATION_CONFIG } from "@/features/settings/defaults";
import { SUBMISSION_TYPE_TO_KEY } from "@/features/settings/types";
import { bulkChangeStatus } from "@/features/submissions/server/admin-submissions";
import {
	overrideDecision,
	submitEditorDecision,
} from "@/features/workflow/server/decisions";
import {
	checkAndTriggerReviewCompletion,
	completeStalledReviews,
} from "@/features/workflow/server/workflow";
import { prisma } from "@/shared/server/db.server";
import {
	addCompletedReview,
	createSession,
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

describe("a decision", () => {
	const awaiting = async (presenter?: string) => {
		const owner = await createUser("AUTHOR", "owner@test.local");
		return createSubmission(
			owner.id,
			{ status: "AWAITING_DECISION" },
			presenter,
		);
	};
	const recipients = () =>
		sentEmails()
			.map((m) => m.to)
			.toSorted();

	it("reaches the submitter as well as the presenter", async () => {
		const { id } = await awaiting("presenter@test.local");
		await submitEditorDecision(id, (await createUser("EDITOR")).id, "REJECT");
		expect(recipients()).toEqual(["owner@test.local", "presenter@test.local"]);
	});

	it("is mailed once when they are the same person", async () => {
		const { id } = await awaiting("Owner@test.local");
		await submitEditorDecision(id, (await createUser("EDITOR")).id, "REJECT");
		expect(sentEmails()).toHaveLength(1);
	});

	it("is taken once when two editors decide at the same moment", async () => {
		const { id } = await awaiting();
		const [a, b] = [await createUser("EDITOR"), await createUser("EDITOR")];

		const results = await Promise.all([
			submitEditorDecision(id, a.id, "ACCEPT"),
			submitEditorDecision(id, b.id, "REJECT"),
		]);

		expect(results.filter((r) => r.success)).toHaveLength(1);
		expect(await prisma.editorDecision.count()).toBe(1);
	});

	it("made in bulk leaves the same record, without a made-up letter", async () => {
		const { id } = await awaiting();
		const { reviewer } = await addCompletedReview(id, "REJECT");
		const review = await prisma.review.findFirstOrThrow({
			where: { reviewerId: reviewer.id },
		});

		await bulkChangeStatus([id], "REJECTED", (await createUser("EDITOR")).id);

		expect(await prisma.editorDecision.findFirst()).toMatchObject({
			decision: "REJECT",
			basedOnReviews: [review.id],
		});
		expect(sentEmails()[0].variables.letterToAuthor).toBe("");
	});

	it("turning down an accepted talk marks it cancelled in the programme", async () => {
		const owner = await createUser();
		const editor = await createUser("EDITOR");
		const { id } = await createSubmission(owner.id, { status: "ACCEPTED" });
		const session = await createSession();
		await prisma.presentationSlot.create({
			data: {
				sessionId: session.id,
				submissionId: id,
				order: 0,
				durationMin: 15,
			},
		});
		const slot = () => prisma.presentationSlot.findFirstOrThrow();

		await overrideDecision(id, editor.id, "mistake");
		expect((await slot()).cancelled).toBe(false);
		await submitEditorDecision(id, editor.id, "REJECT");
		expect((await slot()).cancelled).toBe(true);
	});
});

it("finishes a review whose required number of reviewers was lowered", async () => {
	const { id } = await underReview(1);
	await prisma.submission.update({
		where: { id },
		data: { status: "SUBMITTED" },
	});
	await addCompletedReview(id, "ACCEPT");

	expect(await completeStalledReviews()).toBe(1);

	expect(await statusOf(id)).toBe("ACCEPTED");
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
