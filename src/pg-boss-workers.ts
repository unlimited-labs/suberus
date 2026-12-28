import type { PgBoss } from "pg-boss";
import { registerAnnouncementPublishWorker } from "@/features/announcements/server/workers/publish";
import { registerBulkEmailWorker } from "@/features/bulk-email/server/workers/bulk-email";
import { registerDocumentGenerateWorker } from "@/features/documents/server/workers/generate";
import { registerEmailWorker } from "@/features/email-templates/server/workers/email";
import { registerExtractionWorker } from "@/features/extraction/server/workers/extraction";
import { registerAutoplanWorker } from "@/features/planner/server/workers/autoplan";
import { registerVatIdWorkers } from "@/features/settings/server/workers/vat-id";
import { registerSubmissionDiffWorker } from "@/features/submission-diff/server/workers/normalize";

export async function registerAllWorkers(boss: PgBoss): Promise<void> {
	await registerExtractionWorker(boss);
	await registerAutoplanWorker(boss);
	await registerBulkEmailWorker(boss);
	await registerEmailWorker(boss);
	await registerAnnouncementPublishWorker(boss);
	await registerSubmissionDiffWorker(boss);
	await registerDocumentGenerateWorker(boss);
	await registerVatIdWorkers(boss);
}
