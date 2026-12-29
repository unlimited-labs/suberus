import type { JobWithMetadata, PgBoss } from "pg-boss";
import {
	type ExtractionConfig,
	type ExtractionResult,
	extractFromDocx,
	extractFromPdf,
} from "@/features/extraction/server/extraction";
import { purgeOldExtractionJobs } from "@/features/extraction/server/extraction-queue";
import { logger } from "@/logger.ts";
import { clientSafeMessage } from "@/shared/errors/sanitize";
import {
	completeJob,
	failJob,
	setJobStage,
} from "@/shared/server/job-progress";
import { isLastAttempt } from "@/shared/server/queue";
import { deleteFile, getFileBuffer } from "@/shared/server/storage";

const PURGE_QUEUE = "extraction-purge";

export interface ExtractionJobData {
	jobId: string;
	storageKey: string;
	fileName: string;
	/** Extension detected by magic-number validation at enqueue time. */
	fileExt: string;
	heuristic: boolean;
	ai: boolean;
}

export async function handleExtraction(
	jobs: JobWithMetadata<ExtractionJobData>[],
): Promise<void> {
	for (const job of jobs) {
		await processExtractionJob(job);
	}
}

async function deleteStagedFile(storageKey: string): Promise<void> {
	await deleteFile(storageKey).catch((err) => {
		logger.error("[extraction-worker] failed to delete staged file:", err);
	});
}

async function processExtractionJob(
	job: JobWithMetadata<ExtractionJobData>,
): Promise<ExtractionResult> {
	const { jobId, storageKey, fileName, fileExt, heuristic, ai } = job.data;
	// Route on the validated content type, not the (forgeable) file name.
	// Fall back to the name for jobs enqueued before fileExt was added.
	const isDocx = fileExt
		? fileExt === "docx"
		: fileName.toLowerCase().endsWith(".docx");
	const config: ExtractionConfig = { heuristic, ai };
	const reportStage = (stage: string, total: number) =>
		setJobStage(jobId, stage, total);

	try {
		await setJobStage(jobId, "downloading", 1);
		const buffer = await getFileBuffer(storageKey);

		const result = isDocx
			? await extractFromDocx(buffer, config, fileName, reportStage)
			: await extractFromPdf(buffer, fileName, config, reportStage);

		// SAFETY: the extraction result is a plain JSON object.
		await completeJob(jobId, result as object);
		await deleteStagedFile(storageKey);
		return result;
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Unknown extraction error";
		logger.error(`[extraction-worker] ${jobId}: ${message}`);
		if (isLastAttempt(job)) {
			await deleteStagedFile(storageKey);
			await failJob(jobId, clientSafeMessage(error));
		}
		throw error;
	}
}

export async function registerExtractionWorker(boss: PgBoss): Promise<void> {
	await boss.work(
		"extraction",
		{ localConcurrency: 2, includeMetadata: true },
		handleExtraction,
	);
	await boss.work(PURGE_QUEUE, async () => {
		const count = await purgeOldExtractionJobs();
		logger.info(`[extraction-worker] purged ${count} old results`);
	});
	await boss.schedule(PURGE_QUEUE, "41 * * * *");
}
