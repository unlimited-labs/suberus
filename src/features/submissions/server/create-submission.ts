import { getSetting } from "@/features/settings/server/settings";
import { SUBMISSION_TYPE_TO_KEY } from "@/features/settings/types";
import {
	createNewSubmission,
	submitDraft,
} from "@/features/submissions/server/submissions";
import type { SubmissionCreateInput } from "@/features/submissions/validations";
import { isDeadlinePassed } from "@/shared/lib/deadline";
import { prisma } from "@/shared/server/db.server";
import type { SubmissionFailure } from "./submission-validation";
import { attachFileToVersion, checkUpload } from "./version-file";

export function isPrismaKnownError(cause: unknown): cause is { code: string } {
	return (
		typeof cause === "object" &&
		cause !== null &&
		"code" in cause &&
		// SAFETY: probing for a Prisma error code on a value that may not have one.
		typeof (cause as { code: unknown }).code === "string"
	);
}

export type SubmissionResult =
	| { success: true; id: string }
	| SubmissionFailure;

export function toSubmissionError(
	cause: unknown,
	verb: string,
): SubmissionFailure {
	if (isPrismaKnownError(cause) && cause.code === "P2002") {
		return {
			success: false,
			error:
				"A conflicting record exists. Please contact support if this persists.",
		};
	}
	return {
		success: false,
		error: `Server error while ${verb}. Please try again.`,
	};
}

/**
 * Submission-window gate: returns an error message when submitting is blocked
 * (admin lock, or deadline passed), or null when allowed. Users flagged for late
 * submission bypass both checks. Drafts still go through the caller's own path.
 */
export async function checkSubmissionWindow(
	userId: string,
): Promise<string | null> {
	const [submissionDeadline, submissionsLocked, timezone, lateAllowed] =
		await Promise.all([
			getSetting("SUBMISSION_DEADLINE"),
			getSetting("SUBMISSIONS_LOCKED"),
			getSetting("CONFERENCE_TIMEZONE"),
			prisma.user
				.findUnique({
					where: { id: userId },
					select: { allowLateSubmission: true },
				})
				.then((u) => u?.allowLateSubmission ?? false),
		]);
	if (lateAllowed) return null;
	if (submissionsLocked) {
		return "Submissions are currently closed by the administrator";
	}
	if (
		submissionDeadline &&
		isDeadlinePassed(submissionDeadline, timezone, new Date())
	) {
		return "The submission deadline has passed";
	}
	return null;
}

/** Server-side twin of SubmissionEmailGate, which only guards the create view. */
export async function checkEmailVerified(
	userId: string,
): Promise<string | null> {
	const user = await prisma.user.findUnique({
		where: { id: userId },
		select: { emailVerified: true },
	});
	if (user?.emailVerified) return null;
	return "You need to verify your email address before working on submissions";
}

/**
 * Create a FILE-format submission. FILE submissions must carry a file before
 * they can be submitted, so we create as a draft, attach the file, then submit —
 * a FILE submission is never SUBMITTED without a file (drafts stay file-less).
 */
export async function createFileSubmission(
	data: SubmissionCreateInput,
	userId: string,
	performedById: string = userId,
): Promise<SubmissionResult> {
	if (!data.isDraft && !data.file) {
		return {
			success: false,
			error: "A file is required.",
			issues: [{ path: ["file"], message: "A file is required." }],
		};
	}
	// Validate the file upfront so an invalid upload never creates a record.
	if (data.file) {
		const config = await getSetting(SUBMISSION_TYPE_TO_KEY[data.type]);
		const valid = await checkUpload(data.file, config);
		if (!valid.ok) return { success: false, error: valid.error };
	}
	const submission = await createNewSubmission(
		data,
		userId,
		true,
		performedById,
	);
	if (data.file) {
		const attached = await attachFileToVersion({
			submissionId: submission.id,
			versionNumber: 1,
			file: data.file,
			userId,
		});
		if (!attached.success) {
			return { success: false, error: attached.error };
		}
	}
	if (!data.isDraft) {
		const submitted = await submitDraft(submission.id, userId, {
			// An organizer adding the entry is not held to the author's limit.
			enforceLimit: performedById === userId,
			performedById,
		});
		if (!submitted.success) {
			return {
				success: false,
				error: submitted.error ?? "Failed to submit submission.",
			};
		}
	}
	return { success: true, id: submission.id };
}

export async function createSubmissionOfFormat(
	data: SubmissionCreateInput,
	ownerId: string,
	performedById: string = ownerId,
): Promise<SubmissionResult> {
	const { contentFormat } = await getSetting(SUBMISSION_TYPE_TO_KEY[data.type]);
	if (contentFormat === "FILE") {
		return createFileSubmission(data, ownerId, performedById);
	}
	const submission = await createNewSubmission(
		data,
		ownerId,
		data.isDraft,
		performedById,
	);
	return { success: true, id: submission.id };
}
