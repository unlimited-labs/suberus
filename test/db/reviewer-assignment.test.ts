import { expect, it } from "vitest";
import {
	assignReviewer,
	cancelAssignment,
} from "@/features/reviews/server/assignments";
import { bulkAssignReviewer } from "@/features/submissions/server/admin-submissions";
import { prisma } from "@/shared/server/db.server";
import { createSubmission, createUser, sentEmails } from "./fixtures";

async function setup() {
	const owner = await createUser();
	return {
		submission: await createSubmission(owner.id),
		reviewer: await createUser("REVIEWER"),
		editor: await createUser("EDITOR"),
		otherEditor: await createUser("EDITOR"),
	};
}

async function assignAndCancel(
	submissionId: string,
	reviewerId: string,
	editorId: string,
) {
	const { assignmentId = "" } = await assignReviewer(
		submissionId,
		reviewerId,
		editorId,
		"2027-01-10",
	);
	await prisma.sentReminder.create({
		data: {
			userId: reviewerId,
			reminderType: "REVIEWER_REMINDER",
			entityId: assignmentId,
			reminderIndex: 7,
		},
	});
	await prisma.reviewAssignment.update({
		where: { id: assignmentId },
		data: {
			assignedAt: new Date("2026-01-01"),
			startedAt: new Date("2026-01-02"),
		},
	});
	expect(await cancelAssignment(assignmentId, editorId)).toMatchObject({
		success: true,
	});
	return assignmentId;
}

it("gives a cancelled reviewer a fresh assignment in the same round", async () => {
	const { submission, reviewer, editor, otherEditor } = await setup();
	const id = await assignAndCancel(submission.id, reviewer.id, editor.id);

	expect(
		await assignReviewer(
			submission.id,
			reviewer.id,
			otherEditor.id,
			"2027-02-20",
		),
	).toEqual({ success: true, assignmentId: id });

	const [assignment, ...rest] = await prisma.reviewAssignment.findMany();
	expect(rest).toEqual([]);
	expect(assignment).toMatchObject({
		status: "PENDING",
		assignedBy: otherEditor.id,
		cancelledAt: null,
		startedAt: null,
		completedAt: null,
	});
	expect(assignment.assignedAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
	expect(assignment.deadline?.toISOString()).toContain("2027-02-20");
	expect(await prisma.sentReminder.count()).toBe(0);
	expect(
		sentEmails().filter((m) => m.event === "REVIEWER_ASSIGNED"),
	).toHaveLength(2);
	expect(
		await prisma.activityLog.count({ where: { type: "REVIEW_ASSIGNED" } }),
	).toBe(2);
});

it("assigns the whole selection when one of them was cancelled before", async () => {
	const { submission, reviewer, editor } = await setup();
	const next = await createSubmission(submission.userId);
	await assignAndCancel(submission.id, reviewer.id, editor.id);

	expect(
		await bulkAssignReviewer([submission.id, next.id], reviewer.id, editor.id),
	).toEqual({ assigned: 2, failures: [] });
});

it("skips a submission deleted in the meantime and assigns the rest", async () => {
	const { submission, reviewer, editor } = await setup();

	expect(
		await bulkAssignReviewer(
			[crypto.randomUUID(), submission.id],
			reviewer.id,
			editor.id,
		),
	).toEqual({
		assigned: 1,
		failures: [
			expect.objectContaining({
				message: expect.stringContaining("Submission not found"),
			}),
		],
	});
});

it("assigns once when two editors pick the same reviewer at the same time", async () => {
	const { submission, reviewer, editor, otherEditor } = await setup();

	const results = await Promise.all([
		assignReviewer(submission.id, reviewer.id, editor.id),
		assignReviewer(submission.id, reviewer.id, otherEditor.id),
	]);

	expect(results.filter((r) => r.success)).toHaveLength(1);
	expect(results.find((r) => !r.success)?.error).toBe(
		"Reviewer already assigned to this submission",
	);
	expect(sentEmails()).toHaveLength(1);
});
