import { differenceInMinutes } from "date-fns";
import { env } from "@/env.ts";
import { SUPPORTED_FILE_EXTENSIONS } from "@/features/settings/file-types";
import { isBeforeDecision } from "@/features/workflow/guards";
import type { SubmissionStatus } from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import { fileToBuffer } from "@/shared/server/form-upload";
import { generateReviewFileKey, uploadFile } from "@/shared/server/storage";
import {
	UploadValidationError,
	validateUpload,
} from "@/shared/server/validate-upload";

export function findAttachment(reviewId: string) {
	return prisma.file.findFirst({
		where: {
			entityType: "REVIEW",
			entityId: reviewId,
			type: "REVIEW_ATTACHMENT",
		},
		select: { id: true, fileName: true, originalName: true, size: true },
	});
}

/** A type without an editor decision closes with its last review, so a lost file always gets an hour. */
export function isAttachmentWindowOpen(
	review: { round: number; createdAt: Date },
	submission: { status: SubmissionStatus; currentRound: number },
): boolean {
	return (
		(review.round === submission.currentRound &&
			isBeforeDecision(submission.status)) ||
		differenceInMinutes(new Date(), review.createdAt) < 60
	);
}

export async function uploadReviewAttachment(
	reviewId: string,
	userId: string,
	upload: File,
): Promise<{ success: boolean; fileId?: string; error?: string }> {
	const review = await prisma.review.findUnique({
		where: { id: reviewId },
		select: {
			reviewerId: true,
			round: true,
			createdAt: true,
			submission: { select: { status: true, currentRound: true } },
		},
	});

	if (!review) {
		return { success: false, error: "Review not found" };
	}
	if (review.reviewerId !== userId) {
		return { success: false, error: "Not authorized" };
	}
	if (await findAttachment(reviewId)) {
		return { success: false, error: "This review already has an attachment" };
	}
	if (!isAttachmentWindowOpen(review, review.submission)) {
		return {
			success: false,
			error: "A file can no longer be added to this review",
		};
	}

	const fileName = upload.name;
	const buffer = await fileToBuffer(upload);

	const maxBytes = env.MAX_UPLOAD_SIZE_MB * 1024 * 1024;
	let detected: { ext: string; mime: string };
	try {
		detected = await validateUpload(buffer, {
			allowedExtensions: SUPPORTED_FILE_EXTENSIONS,
			maxBytes,
		});
	} catch (error) {
		if (error instanceof UploadValidationError) {
			return { success: false, error: error.message };
		}
		throw error;
	}

	const storageKey = generateReviewFileKey(reviewId, fileName);

	await uploadFile(buffer, storageKey, detected.mime);

	const file = await prisma.file.create({
		data: {
			entityType: "REVIEW",
			entityId: reviewId,
			type: "REVIEW_ATTACHMENT",
			storageKey,
			fileName,
			originalName: fileName,
			mimeType: detected.mime,
			size: buffer.length,
			uploadedById: userId,
		},
	});

	return { success: true, fileId: file.id };
}
