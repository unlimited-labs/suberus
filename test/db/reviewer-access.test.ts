import { describe, expect, it, vi } from "vitest";
import {
	cancelAssignment,
	getReviewerAssignments,
} from "@/features/reviews/server/assignments";
import { getAssignmentForReview } from "@/features/reviews/server/reviews";
import { getVersionRedline } from "@/features/submission-diff/server/redline";
import type { AssignmentStatus } from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import { checkFileAccess } from "@/shared/server/files";
import { createSubmission, createUser } from "./fixtures";

// Past the access check the redline needs the docx-api sidecar; here "ready" only
// has to differ from the refusal.
vi.mock("@/features/submission-diff/server/diff-version", () => ({
	resolveHtmlKeyForVersion: async (id: string) => ({
		htmlKey: `${id}.html`,
		cssKey: null,
		kind: "PDF",
		toolchain: "t",
	}),
	diffVersionArtifacts: async () => ({
		redlineKey: "r.html",
		insertions: 1,
		deletions: 1,
	}),
}));
vi.mock("@/shared/server/storage", () => ({
	getFileBuffer: async () => Buffer.from("<p>secret v2</p>"),
	getFileBufferIfExists: async () => null,
	deleteFile: vi.fn(),
}));

async function reviewed(...rounds: AssignmentStatus[]) {
	const [author, reviewer] = [await createUser(), await createUser("REVIEWER")];
	const { id: submissionId } = await createSubmission(author.id, {
		status: "UNDER_REVIEW",
		currentRound: rounds.length,
	});
	const file = await prisma.file.create({
		data: {
			entityType: "SUBMISSION_VERSION",
			entityId: submissionId,
			type: "SUBMISSION_MAIN",
			storageKey: "v2.pdf",
			fileName: "v2.pdf",
			originalName: "v2.pdf",
			mimeType: "application/pdf",
			size: 1,
		},
	});
	const version = await prisma.submissionVersion.create({
		data: {
			submissionId,
			version: 2,
			title: "Dendrites",
			content: "secret v2",
			fileId: file.id,
		},
	});
	const assignmentIds: string[] = [];
	for (const [i, status] of rounds.entries()) {
		const { id } = await prisma.reviewAssignment.create({
			data: {
				submissionId,
				reviewerId: reviewer.id,
				round: i + 1,
				status,
				orderIndex: 0,
			},
		});
		assignmentIds.push(id);
	}

	const opened = async () => {
		const views = await Promise.all(
			assignmentIds.map((id) => getAssignmentForReview(id, reviewer.id)),
		);
		const redline = await getVersionRedline(
			{ newVersionId: version.id },
			reviewer.id,
			"REVIEWER",
		);
		const { authorized } = await checkFileAccess(
			file.id,
			reviewer.id,
			"REVIEWER",
		);
		const { assignments } = await getReviewerAssignments(reviewer.id);
		return {
			views: views.map((v) => v !== null),
			redline: redline.status,
			file: authorized,
			links: assignments.map((a) => a.canOpen),
		};
	};
	return { assignmentIds, author, opened };
}

const access = (open: boolean, ...rows: boolean[]) => ({
	views: rows,
	redline: open ? "ready" : "unavailable",
	file: open,
	links: expect.toSatisfy(
		(links: boolean[]) => links.toSorted().join() === rows.toSorted().join(),
	),
});

describe("what a reviewer can open", () => {
	it("everything until the editor cancels the assignment, then nothing", async () => {
		const { assignmentIds, author, opened } = await reviewed("PENDING");
		expect(await opened()).toEqual(access(true, true));

		expect(await cancelAssignment(assignmentIds[0], author.id)).toMatchObject({
			success: true,
		});
		expect(await opened()).toEqual(access(false, false));
	});

	it("nothing after a cancellation in round 2, the round 1 review included", async () => {
		const { assignmentIds, author, opened } = await reviewed(
			"COMPLETED",
			"PENDING",
		);
		expect(await opened()).toEqual(access(true, true, true));

		await cancelAssignment(assignmentIds[1], author.id);
		expect(await opened()).toEqual(access(false, false, false));
	});

	it("the submission again once assigned in a later round, but not the cancelled row", async () => {
		const { opened } = await reviewed("CANCELLED", "PENDING");
		expect(await opened()).toEqual(access(true, false, true));
	});

	it("still everything when done and not assigned in the next round", async () => {
		const { opened } = await reviewed("COMPLETED");
		expect(await opened()).toEqual(access(true, true));
	});
});
