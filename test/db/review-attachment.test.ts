import { readFileSync } from "node:fs";
import { subMinutes } from "date-fns";
import { expect, it } from "vitest";
import { uploadReviewAttachment } from "@/features/reviews/server/review-attachment";
import { getAssignmentForReview } from "@/features/reviews/server/reviews";
import type { SubmissionStatus } from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import { addCompletedReview, createSubmission, createUser } from "./fixtures";

const pdf = readFileSync("e2e/submissions/fixtures/document.pdf");

async function reviewed(
	status: SubmissionStatus,
	sentMinutesAgo: number,
	currentRound = 1,
) {
	const owner = await createUser();
	const { id } = await createSubmission(owner.id, { status, currentRound });
	const { reviewer, assignment } = await addCompletedReview(id, "ACCEPT");
	const review = await prisma.review.update({
		where: { assignmentId: assignment.id },
		data: { createdAt: subMinutes(new Date(), sentMinutesAgo) },
	});
	return {
		load: () => getAssignmentForReview(assignment.id, reviewer.id),
		upload: () =>
			uploadReviewAttachment(
				review.id,
				reviewer.id,
				new File([pdf], "notes.pdf"),
			),
	};
}

it.each<[string, SubmissionStatus, number, number, boolean]>([
	["before the decision", "AWAITING_DECISION", 9999, 1, true],
	["just after it", "ACCEPTED", 59, 1, true],
	["long after it", "ACCEPTED", 61, 1, false],
	["after a withdrawal", "WITHDRAWN", 61, 1, false],
	["in a later round", "UNDER_REVIEW", 61, 2, false],
])(
	"a missing attachment %s: %s, sent %i min ago, round %i",
	async (_, status, minutes, round, open) => {
		const { load, upload } = await reviewed(status, minutes, round);
		expect((await load())?.canAddAttachment).toBe(open);

		expect((await upload()).success).toBe(open);

		const after = await load();
		expect(after?.existingAttachment?.originalName).toBe(
			open ? "notes.pdf" : undefined,
		);
		expect(after?.canAddAttachment).toBe(false);
	},
);

it("keeps the attachment that is already there", async () => {
	const { upload } = await reviewed("UNDER_REVIEW", 0);
	await upload();

	expect(await upload()).toMatchObject({ success: false });
	expect(await prisma.file.count()).toBe(1);
});
