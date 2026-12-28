import type { JobWithMetadata, PgBoss } from "pg-boss";
import { logActivity } from "@/features/activity-log/server/activity-log";
import { activityDetail } from "@/features/activity-log/types";
import { logger } from "@/logger.ts";
import {
	classifyMailFailure,
	describeMailFailure,
	EMAIL_QUEUE,
	type EmailJobData,
	sendRawEmail,
} from "@/shared/server/email";
import { isLastAttempt } from "@/shared/server/queue";

export async function handleEmail(
	jobs: JobWithMetadata<EmailJobData>[],
): Promise<void> {
	for (const job of jobs) {
		const { eventType, mail } = job.data;
		try {
			await sendRawEmail(mail);
			logger.info(`[email] sent ${eventType} to ${mail.to}`);
		} catch (error) {
			const message = describeMailFailure(error);
			logger.error(`[email] ${eventType} to ${mail.to}: ${message}`);
			const failure = classifyMailFailure(error);
			const repeatable = failure === "deferred" || failure === "unavailable";
			if (repeatable && !isLastAttempt(job)) throw error;
			await logActivity({
				type: "EMAIL_FAILED",
				detail: activityDetail("EMAIL_FAILED", {
					email: mail.to,
					subject: mail.subject,
					reason: message.slice(0, 500),
				}),
			});
		}
	}
}

export async function registerEmailWorker(boss: PgBoss): Promise<void> {
	await boss.work(
		EMAIL_QUEUE,
		{
			includeMetadata: true,
			localConcurrency: 2,
			pollingIntervalSeconds: 1,
			burstWhenBatchFull: true,
		},
		handleEmail,
	);
}
