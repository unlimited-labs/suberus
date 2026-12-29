import { env } from "@/env.ts";
import type { ExtractionResult } from "@/features/extraction/server/extraction";
import { SUPPORTED_FILE_EXTENSIONS } from "@/features/settings/file-types";
import { getSetting } from "@/features/settings/server/settings";
import type { UserRole } from "@/generated/prisma/enums";
import { isStaff } from "@/shared/lib/roles";
import { prisma } from "@/shared/server/db.server";
import { createJobProgress } from "@/shared/server/job-progress";
import { ensureQueueAndSend } from "@/shared/server/queue";
import { allowRequestFor } from "@/shared/server/rate-limit";
import { generateExtractionFileKey, uploadFile } from "@/shared/server/storage";
import { validateUpload } from "@/shared/server/validate-upload";

const EXTRACTION_QUEUE = "extraction";
const UPLOADS_PER_HOUR = 20;
const HOUR_MS = 60 * 60 * 1000;
const RESULT_KEPT_MS = 24 * HOUR_MS;

export interface ExtractionRequester {
	id: string;
	role?: UserRole | null;
	emailVerified: boolean;
}

async function requireExtractionAllowed(
	user: ExtractionRequester,
): Promise<void> {
	if (!(await getSetting("EXTRACTION_ENABLED"))) {
		throw new Response("Automatic extraction is switched off", { status: 403 });
	}
	if (!user.emailVerified) {
		throw new Response("You need to verify your email address first", {
			status: 403,
		});
	}
	// Staff register submissions for others, many in a row.
	if (
		!isStaff(user.role) &&
		!allowRequestFor(`extraction:${user.id}`, UPLOADS_PER_HOUR, HOUR_MS)
	) {
		throw new Response(
			"Too many files read in the last hour. Fill in the form by hand or try again later.",
			{ status: 429 },
		);
	}
}

/**
 * Settings are snapshotted at enqueue time so settings changes mid-extraction
 * don't affect in-flight jobs. Throws if the file exceeds the configured max
 * size.
 */
export async function enqueueExtractionJob(
	buffer: Buffer,
	fileName: string,
	user: ExtractionRequester,
): Promise<{ jobId: string }> {
	await requireExtractionAllowed(user);
	// validateUpload stays first: a rejected upload must not leave a job row behind
	const detected = await validateUpload(buffer, {
		allowedExtensions: SUPPORTED_FILE_EXTENSIONS,
		maxBytes: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024,
	});

	const [heuristic, ai, jobId] = await Promise.all([
		getSetting("EXTRACTION_HEURISTIC"),
		getSetting("EXTRACTION_AI"),
		createJobProgress(EXTRACTION_QUEUE, user.id),
	]);
	const storageKey = generateExtractionFileKey(jobId, fileName);
	await uploadFile(buffer, storageKey, detected.mime);

	await ensureQueueAndSend(EXTRACTION_QUEUE, {
		jobId,
		storageKey,
		fileName,
		fileExt: detected.ext,
		heuristic,
		ai,
	});

	return { jobId };
}

export async function getExtractionJob(jobId: string, userId: string) {
	const job = await prisma.jobProgress.findFirst({
		where: { id: jobId, queue: EXTRACTION_QUEUE, createdById: userId },
	});
	if (!job) return { notFound: true as const };

	return {
		notFound: false as const,
		status: job.status,
		error: job.error,
		// SAFETY: this job's worker writes an ExtractionResult.
		result: (job.result as ExtractionResult | null) ?? null,
	};
}

/** Results hold authors' names and addresses; the form reads them within seconds. */
export async function purgeOldExtractionJobs(
	now = Date.now(),
): Promise<number> {
	const { count } = await prisma.jobProgress.deleteMany({
		where: {
			queue: EXTRACTION_QUEUE,
			updatedAt: { lt: new Date(now - RESULT_KEPT_MS) },
		},
	});
	return count;
}
