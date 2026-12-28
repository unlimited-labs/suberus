import { prisma } from "@/shared/server/db.server";
import { MAIL_OUTAGE_RETRY } from "@/shared/server/email";
import { createJobProgress, failJob } from "@/shared/server/job-progress";
import { ensureQueueAndSend } from "@/shared/server/queue";

const QUEUE = "bulk-email";

// Longer than any campaign: the heartbeat, not this limit, frees a job whose process died.
const EXPIRE_IN_SECONDS = 14 * 24 * 60 * 60;

export async function enqueueCampaign(
	id: string,
	scheduledAt?: string,
): Promise<void> {
	await ensureQueueAndSend(
		QUEUE,
		{ campaignId: id, scheduledAt: scheduledAt ?? null },
		{
			...MAIL_OUTAGE_RETRY,
			expireInSeconds: EXPIRE_IN_SECONDS,
			startAfter: scheduledAt ? new Date(scheduledAt) : undefined,
		},
	);
}

/** Ends a campaign whose job will not run again; the undelivered rows wait for {@link retryFailedRecipients}. */
export async function stopCampaign(id: string): Promise<void> {
	const { count } = await prisma.emailCampaign.updateMany({
		where: { id, status: { in: ["QUEUED", "SENDING"] } },
		data: { status: "FAILED" },
	});
	if (count === 0) return;
	const { jobProgressId } = await prisma.emailCampaign.findUniqueOrThrow({
		where: { id },
		select: { jobProgressId: true },
	});
	if (jobProgressId) {
		await failJob(
			jobProgressId,
			"Sending stopped after repeated errors of the mail server or the file storage. Use Retry failed to send to the remaining recipients.",
		);
	}
}

export async function retryFailedRecipients(
	id: string,
	actorId: string,
): Promise<{ jobProgressId: string }> {
	const campaign = await prisma.emailCampaign.findUnique({
		where: { id },
		select: { id: true },
	});
	if (!campaign) throw new Response("Campaign not found", { status: 404 });

	const jobProgressId = await createJobProgress("bulk-email", actorId);
	await prisma.$transaction(async (tx) => {
		const claimed = await tx.emailCampaign.updateMany({
			where: {
				id,
				status: { in: ["SENT", "FAILED"] },
				renderedHtml: { not: null },
				recipients: { some: { status: { not: "SENT" } } },
			},
			data: {
				status: "QUEUED",
				scheduledAt: null,
				failedCount: 0,
				jobProgressId,
			},
		});
		if (claimed.count === 0) {
			throw new Response("There are no failed recipients to retry", {
				status: 409,
			});
		}
		await tx.emailCampaignRecipient.updateMany({
			where: { campaignId: id, status: "FAILED" },
			data: { status: "PENDING", error: null },
		});
	});

	try {
		await enqueueCampaign(id);
	} catch (error) {
		await stopCampaign(id);
		throw error;
	}
	return { jobProgressId };
}
