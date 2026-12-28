import { env } from "@/env";
import { logActivityTx } from "@/features/activity-log/server/activity-log";
import { activityDetail } from "@/features/activity-log/types";
import { assignReviewer } from "@/features/reviews/server/assignments";
import { getSetting } from "@/features/settings/server/settings";
import { SUBMISSION_TYPE_TO_KEY } from "@/features/settings/types";
import { replaceSubmissionAuthors } from "@/features/workflow/server/submission-authors";
import { getCaretakerEditor } from "@/features/workflow/server/workflow";
import type { Prisma } from "@/generated/prisma/client";
import type { SubmissionType } from "@/generated/prisma/enums";
import { logger } from "@/logger";
import { prisma } from "@/shared/server/db.server";
import { sendEmail } from "@/shared/server/email";
import type { Author } from "@/shared/types/author";
import {
	describeIssues,
	validateSubmissionInput,
} from "./submission-validation";
import { replaceSubmissionKeywords, writeVersionSnapshot } from "./submissions";
import {
	type CheckedUpload,
	checkUpload,
	linkVersionFile,
	maybeEnqueueDiffNormalize,
	withStoredUpload,
} from "./version-file";

export interface RevisionInput {
	title: string;
	content: string;
	comment?: string;
	authors: Author[];
	keywords: string[];
	file?: File | null;
}

export type RevisionResult = {
	success: boolean;
	versionNumber: number;
	error?: string;
};

/** REVISE_REQUIRED opens a new review round; a conditional acceptance does not. */
export type RevisableStatus = "REVISE_REQUIRED" | "CONDITIONALLY_ACCEPTED";

const failed = (error: string): RevisionResult => ({
	success: false,
	versionNumber: 0,
	error,
});

type RevisedSubmission = Prisma.SubmissionGetPayload<{
	include: { currentVersion: true };
}>;

/** Null when the submission left `from` in the meantime. MUST run inside a transaction. */
async function writeRevision(
	tx: Prisma.TransactionClient,
	submission: RevisedSubmission,
	from: RevisableStatus,
	data: RevisionInput,
): Promise<{ id: string; version: number } | null> {
	const submissionId = submission.id;
	// Row lock prevents concurrent revisions (TOCTOU)
	const [locked] = await tx.$queryRaw<{ status: string }[]>`
		SELECT "status" FROM "submissions" WHERE "id" = ${submissionId}::uuid FOR UPDATE`;
	if (locked?.status !== from) return null;

	const version = await tx.submissionVersion.create({
		data: {
			submissionId,
			version: (submission.currentVersion?.version ?? 0) + 1,
			title: data.title,
			content: data.content,
			comment: data.comment,
		},
	});
	const nextRound = submission.currentRound + 1;
	const newRound = from === "REVISE_REQUIRED";
	await tx.submission.update({
		where: { id: submissionId },
		data: {
			title: data.title,
			content: data.content,
			currentVersionId: version.id,
			...(newRound && { status: "RESUBMITTED", currentRound: nextRound }),
		},
	});

	await replaceSubmissionAuthors(tx, submissionId, data.authors);
	const keywordNames = await replaceSubmissionKeywords(
		tx,
		submissionId,
		data.keywords,
	);
	await writeVersionSnapshot(tx, version.id, data.authors, keywordNames);

	const entry = { submissionId, performedBy: submission.userId };
	await logActivityTx(
		tx,
		newRound
			? {
					...entry,
					type: "SUBMISSION_RESUBMITTED",
					detail: activityDetail("SUBMISSION_RESUBMITTED", {
						fromStatus: "REVISE_REQUIRED",
						toStatus: "RESUBMITTED",
						round: nextRound,
						event: "RESUBMIT",
						reason: data.comment || "Author resubmitted revised version",
					}),
				}
			: {
					...entry,
					type: "SUBMISSION_REVISION_UPLOADED",
					detail: activityDetail("SUBMISSION_REVISION_UPLOADED", {
						version: version.version,
					}),
				},
	);
	return version;
}

async function reassignReviewers(
	submissionId: string,
	previousRound: number,
): Promise<void> {
	const previous = await prisma.reviewAssignment.findMany({
		where: {
			submissionId,
			round: previousRound,
			status: { notIn: ["CANCELLED"] },
		},
		select: { reviewerId: true, assignedBy: true },
	});
	for (const { reviewerId, assignedBy } of previous) {
		await assignReviewer(submissionId, reviewerId, assignedBy);
	}
}

async function notifyRevisionReceived(
	submissionId: string,
	title: string,
	version: number,
): Promise<void> {
	const caretaker = await getCaretakerEditor(submissionId);
	if (!caretaker) return;
	const presenter = await prisma.submissionAuthor.findFirst({
		where: { submissionId, isPresenter: true },
	});
	void sendEmail("REVISION_RECEIVED", caretaker.email, {
		submissionTitle: title,
		authorName: presenter
			? `${presenter.firstName} ${presenter.lastName}`
			: "Author",
		versionNumber: String(version),
		submissionUrl: `${env.APP_BASE_URL}/admin/submissions/${submissionId}`,
	});
}

async function checkRevisionFile(
	type: SubmissionType,
	file: File | null | undefined,
): Promise<
	{ ok: true; upload: CheckedUpload | null } | { ok: false; error: string }
> {
	const config = await getSetting(SUBMISSION_TYPE_TO_KEY[type]);
	if (file) return checkUpload(file, config);
	return config.contentFormat === "FILE"
		? { ok: false, error: "A file is required." }
		: { ok: true, upload: null };
}

async function writeRevisionWithFile(
	submission: RevisedSubmission,
	from: RevisableStatus,
	data: RevisionInput,
	upload: CheckedUpload,
): Promise<{ version: number } | null> {
	const written = await withStoredUpload(
		submission.id,
		(submission.currentVersion?.version ?? 0) + 1,
		upload,
		(storageKey) =>
			prisma.$transaction(async (tx) => {
				const version = await writeRevision(tx, submission, from, data);
				if (!version) return null;
				const fileId = await linkVersionFile(tx, {
					versionId: version.id,
					upload,
					storageKey,
					authors: data.authors,
					userId: submission.userId,
				});
				return { version: version.version, fileId, storageKey };
			}),
	);
	if (!written) return null;
	await maybeEnqueueDiffNormalize(upload.ext, {
		submissionId: submission.id,
		currentVersionNumber: written.version,
		storageKey: written.storageKey,
		fileName: upload.fileName,
		fileId: written.fileId,
	});
	return written;
}

/**
 * The author's revised version. Everything that can fail, the file included, is
 * done before the status moves, so a failed attempt can simply be repeated.
 */
export async function submitRevision(
	submissionId: string,
	userId: string,
	from: RevisableStatus,
	data: RevisionInput,
): Promise<RevisionResult> {
	const submission = await prisma.submission.findFirst({
		where: { id: submissionId, userId },
		include: { currentVersion: true },
	});
	if (!submission) return failed("Submission not found");

	const invalid = await validateSubmissionInput({
		...data,
		type: submission.type,
	});
	if (invalid) return failed(describeIssues(invalid));

	const checked = await checkRevisionFile(submission.type, data.file);
	if (!checked.ok) return failed(checked.error);
	const { upload } = checked;

	const version = upload
		? await writeRevisionWithFile(submission, from, data, upload)
		: await prisma.$transaction((tx) =>
				writeRevision(tx, submission, from, data),
			);
	if (!version) return failed(`Submission is not in ${from} status`);

	if (from === "REVISE_REQUIRED") {
		await reassignReviewers(submissionId, submission.currentRound);
	}
	await notifyRevisionReceived(submissionId, data.title, version.version);

	logger.info(`[submission] revised ${submissionId} v${version.version}`);
	return { success: true, versionNumber: version.version };
}
