import { describe, expect, it } from "vitest";
import {
	checkSubmissionDeleteWarnings,
	deleteSubmission,
} from "@/features/submissions/server/admin-submissions";
import { checkUserDeletable, deleteUser } from "@/features/users/server/users";
import { prisma } from "@/shared/server/db.server";
import { deleteFile } from "@/shared/server/storage";
import {
	addCompletedReview,
	createSession,
	createSubmission,
	createUser,
} from "./fixtures";

const status = (response: unknown) =>
	response instanceof Response ? response.status : response;

describe("deleting a user", () => {
	it("names a paid fee and an open assignment as the reason not to", async () => {
		const [user, owner] = [await createUser("REVIEWER"), await createUser()];
		const { id } = await createSubmission(owner.id);
		await prisma.fee.create({ data: { userId: user.id, paid: true } });
		await prisma.reviewAssignment.create({
			data: { submissionId: id, reviewerId: user.id, round: 1, orderIndex: 0 },
		});

		const { deletable, reasons } = await checkUserDeletable(user.id);

		expect(deletable).toBe(false);
		expect(reasons.join()).toMatch(
			/open review assignment.*paid conference fee/,
		);
	});

	it("works with a cancelled fee and a cancelled assignment, files included", async () => {
		const admin = await createUser("ADMIN");
		const [user, owner] = [await createUser("REVIEWER"), await createUser()];
		const { id } = await createSubmission(owner.id);
		await prisma.fee.create({ data: { userId: user.id, paid: false } });
		await prisma.reviewAssignment.create({
			data: {
				submissionId: id,
				reviewerId: user.id,
				round: 1,
				orderIndex: 0,
				status: "CANCELLED",
			},
		});
		const document = await prisma.generatedDocument.create({
			data: { userId: user.id, name: "Invoice", storageKey: "documents/g.pdf" },
		});

		await deleteUser(user.id, admin.id);

		expect(await prisma.user.count({ where: { id: user.id } })).toBe(0);
		expect(deleteFile).toHaveBeenCalledWith("documents/g.pdf");
		expect(deleteFile).toHaveBeenCalledWith(
			`documents/uploaded/${document.id}.pdf`,
		);
	});
});

describe("deleting a submission", () => {
	it("is refused with the reason while it is in the programme", async () => {
		const [owner, admin] = [await createUser(), await createUser("ADMIN")];
		const { id } = await createSubmission(owner.id, { status: "WITHDRAWN" });
		const session = await createSession();
		await prisma.presentationSlot.create({
			data: {
				sessionId: session.id,
				submissionId: id,
				order: 0,
				durationMin: 9,
			},
		});

		const { blockers } = await checkSubmissionDeleteWarnings(id);
		expect(blockers).toEqual([expect.stringContaining(session.title)]);
		expect(await deleteSubmission(id, admin.id).catch(status)).toBe(409);
	});

	it("removes its files and keeps its history", async () => {
		const [owner, admin] = [await createUser(), await createUser("ADMIN")];
		const file = await prisma.file.create({
			data: {
				entityType: "SUBMISSION_VERSION",
				entityId: owner.id,
				type: "CAMERA_READY",
				storageKey: "camera-ready/1.pdf",
				fileName: "1.pdf",
				originalName: "1.pdf",
				mimeType: "application/pdf",
				size: 1,
			},
		});
		const { id, sequentialNumber } = await createSubmission(owner.id, {
			cameraReadyFileId: file.id,
		});
		await addCompletedReview(id, "REJECT");
		await prisma.activityLog.create({
			data: { type: "SUBMISSION_CREATED", submissionId: id },
		});

		await deleteSubmission(id, admin.id);

		expect(deleteFile).toHaveBeenCalledWith("camera-ready/1.pdf");
		expect(await prisma.file.count()).toBe(0);
		expect(
			await prisma.activityLog.findFirst({
				where: { type: "SUBMISSION_CREATED" },
			}),
		).toMatchObject({
			submissionId: null,
			detail: { deletedSubmission: `#${sequentialNumber} Dendrites` },
		});
	});
});

// A new table pointing here without a delete rule must be handled in
// checkUserDeletable/deleteUser or deleteSubmission, then listed.
it("no unknown foreign key can block a deletion", async () => {
	const blocking = await prisma.$queryRaw<{ name: string }[]>`
		SELECT conname::text AS name FROM pg_constraint
		WHERE contype = 'f' AND confdeltype IN ('a', 'r')
			AND confrelid IN ('users'::regclass, 'submissions'::regclass)
		ORDER BY 1`;
	expect(blocking.map((c) => c.name)).toEqual([
		"editor_decisions_editorId_fkey",
		"fees_userId_fkey",
		"invitations_createdById_fkey",
		"presentation_slots_submissionId_fkey",
		"review_assignments_reviewerId_fkey",
		"reviews_reviewerId_fkey",
		"submissions_userId_fkey",
	]);
});
