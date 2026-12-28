import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
	getAssignmentForReview,
	uploadReviewAttachment,
} from "@/features/reviews/server/reviews";
import { addCompletedReview, createSubmission, createUser } from "./fixtures";

it("lets the reviewer add a missing attachment to a submitted review", async () => {
	const owner = await createUser();
	const { id } = await createSubmission(owner.id);
	const { reviewer, assignment } = await addCompletedReview(id, "ACCEPT");
	const load = () => getAssignmentForReview(assignment.id, reviewer.id);

	const before = await load();
	expect(before?.existingAttachment).toBeUndefined();
	const reviewId = before?.existingReview?.id ?? "";
	const pdf = readFileSync("e2e/submissions/fixtures/document.pdf");
	expect(
		await uploadReviewAttachment(
			reviewId,
			reviewer.id,
			new File([pdf], "notes.pdf"),
		),
	).toMatchObject({ success: true });

	expect((await load())?.existingAttachment).toMatchObject({
		originalName: "notes.pdf",
	});
});
