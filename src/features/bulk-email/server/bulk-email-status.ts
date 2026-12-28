import type { EmailCampaignStatus } from "@/generated/prisma/enums";

export const RESUMABLE_CAMPAIGN_STATUSES: EmailCampaignStatus[] = [
	"SCHEDULED",
	"QUEUED",
	"SENDING",
];

const JOB_BACKED_STATUSES: EmailCampaignStatus[] = [
	"QUEUED",
	"SENDING",
	"SENT",
	"FAILED",
];

export function hasLiveJob(status: EmailCampaignStatus): boolean {
	return JOB_BACKED_STATUSES.includes(status);
}

export function finalCampaignStatus(
	sentCount: number,
	failedCount: number,
): EmailCampaignStatus {
	return sentCount === 0 && failedCount > 0 ? "FAILED" : "SENT";
}
