import { SUPPORTED_FILE_EXTENSIONS } from "@/features/settings/file-types";
import { getSetting } from "@/features/settings/server/settings";
import { SUBMISSION_TYPE_TO_KEY } from "@/features/settings/types";
import { enqueueRevisionNormalize } from "@/features/submission-diff/server/enqueue-revision";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/server/db.server";
import { generateAuthorFileName } from "@/shared/server/file-names";
import { fileToBuffer } from "@/shared/server/form-upload";
import {
	deleteFile,
	generateSubmissionFileKey,
	uploadFile,
} from "@/shared/server/storage";
import {
	UploadValidationError,
	validateUpload,
} from "@/shared/server/validate-upload";
import type { SubmissionResult } from "./create-submission";

export interface CheckedUpload {
	fileName: string;
	buffer: Buffer;
	ext: string;
	mime: string;
}

/** Magic-number validation of an upload against its submission type's config. */
export async function checkUpload(
	file: File,
	config: { allowedExtensions: string[]; maxFileSizeMb?: number },
): Promise<{ ok: true; upload: CheckedUpload } | { ok: false; error: string }> {
	const buffer = await fileToBuffer(file);
	try {
		const { ext, mime } = await validateUpload(buffer, {
			allowedExtensions:
				config.allowedExtensions.length > 0
					? config.allowedExtensions
					: SUPPORTED_FILE_EXTENSIONS,
			maxBytes: (config.maxFileSizeMb ?? 10) * 1024 * 1024,
		});
		return { ok: true, upload: { fileName: file.name, buffer, ext, mime } };
	} catch (error) {
		if (error instanceof UploadValidationError) {
			return { ok: false, error: error.message };
		}
		throw error;
	}
}

/**
 * Stores the file, then runs `write` with its key. When `write` fails or declines
 * (returns null) the stored object is removed, so no record ever lacks its file.
 */
export async function withStoredUpload<T>(
	submissionId: string,
	versionNumber: number,
	upload: CheckedUpload,
	write: (storageKey: string) => Promise<T | null>,
): Promise<T | null> {
	const key = generateSubmissionFileKey(
		submissionId,
		versionNumber,
		upload.fileName,
	);
	await uploadFile(upload.buffer, key, upload.mime);
	let written: T | null = null;
	try {
		written = await write(key);
	} finally {
		if (written === null) await deleteFile(key).catch(() => {});
	}
	return written;
}

/** Points a version at a stored file. Caller MUST run this inside a transaction. */
export async function linkVersionFile(
	tx: Prisma.TransactionClient,
	params: {
		versionId: string;
		upload: CheckedUpload;
		storageKey: string;
		authors: { firstName: string; lastName: string }[];
		userId: string;
	},
): Promise<string> {
	const { versionId, upload, storageKey, authors, userId } = params;
	// Display name shown in the system reflects the authors, not the uploaded
	// file name. The S3 key and fileName keep the real uploaded name.
	const dotIndex = upload.fileName.lastIndexOf(".");
	const uploadedExt =
		dotIndex >= 0 ? upload.fileName.slice(dotIndex + 1) : upload.ext;
	const file = await tx.file.create({
		data: {
			entityType: "SUBMISSION_VERSION",
			entityId: versionId,
			type: "SUBMISSION_MAIN",
			storageKey,
			fileName: upload.fileName,
			originalName:
				authors.length > 0
					? generateAuthorFileName(authors, uploadedExt)
					: upload.fileName,
			mimeType: upload.mime,
			size: upload.buffer.length,
			uploadedById: userId,
		},
	});
	await tx.submissionVersion.update({
		where: { id: versionId },
		data: { fileId: file.id },
	});
	return file.id;
}

/**
 * Best-effort kick-off of version-diff normalization for a diffable revision
 * (DOCX or PDF, v2+). Normalizes the new version AND its predecessor so the lazy
 * redline has both sides; a v1 / single-version submission is never normalized
 * (no diff to make). Never throws (the worker is idempotent + content-addressed).
 */
export async function maybeEnqueueDiffNormalize(
	ext: string,
	input: {
		submissionId: string;
		currentVersionNumber: number;
		storageKey: string;
		fileName: string;
		fileId: string;
	},
): Promise<void> {
	if ((ext !== "docx" && ext !== "pdf") || input.currentVersionNumber <= 1) {
		return;
	}
	await enqueueRevisionNormalize({
		submissionId: input.submissionId,
		currentVersionNumber: input.currentVersionNumber,
		current: {
			storageKey: input.storageKey,
			fileName: input.fileName,
			fileId: input.fileId,
		},
	}).catch(() => {});
}

/** Adds or replaces the file of the current version. */
export async function attachFileToVersion(params: {
	submissionId: string;
	versionNumber: number;
	file: File;
	userId: string;
	/** Admins edit any submission; skip the owner check. */
	enforceOwnership?: boolean;
}): Promise<SubmissionResult> {
	const { submissionId, file, userId, enforceOwnership = true } = params;

	const submission = await prisma.submission.findFirst({
		where: { id: submissionId, userId: enforceOwnership ? userId : undefined },
		include: {
			currentVersion: { include: { file: true } },
			authors: {
				select: { firstName: true, lastName: true },
				orderBy: { orderIndex: "asc" },
			},
		},
	});
	const version = submission?.currentVersion;
	if (!submission || !version) {
		return { success: false, error: "Submission not found" };
	}

	const checked = await checkUpload(
		file,
		await getSetting(SUBMISSION_TYPE_TO_KEY[submission.type]),
	);
	if (!checked.ok) return { success: false, error: checked.error };
	const { upload } = checked;

	const stored = await withStoredUpload(
		submissionId,
		params.versionNumber,
		upload,
		async (storageKey) => {
			const id = await prisma.$transaction(async (tx) => {
				const fileId = await linkVersionFile(tx, {
					versionId: version.id,
					upload,
					storageKey,
					authors: submission.authors,
					userId,
				});
				if (version.file) {
					await tx.file.delete({ where: { id: version.file.id } });
				}
				return fileId;
			});
			return { id, storageKey };
		},
	);
	if (!stored) return { success: false, error: "The file was not saved" };

	if (version.file) await deleteFile(version.file.storageKey).catch(() => {});
	await maybeEnqueueDiffNormalize(upload.ext, {
		submissionId,
		currentVersionNumber: version.version,
		storageKey: stored.storageKey,
		fileName: upload.fileName,
		fileId: stored.id,
	});

	return { success: true, id: stored.id };
}
