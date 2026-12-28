import type { Prisma } from "@/generated/prisma/client";
import type { ActivityType } from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import type { ActivityDetail } from "../types";

export type LogActivityParams = {
	[K in ActivityType]: {
		type: K;
		userId?: string;
		submissionId?: string;
		performedBy?: string;
		detail?: Extract<ActivityDetail, { type: K }>;
		createdAt?: Date;
	};
}[ActivityType];

function toData(params: LogActivityParams) {
	return {
		type: params.type,
		userId: params.userId,
		submissionId: params.submissionId,
		performedBy: params.performedBy,
		createdAt: params.createdAt,
		// SAFETY: activityDetail() builds a plain JSON object.
		detail: (params.detail ?? undefined) as Prisma.InputJsonValue | undefined,
	};
}

/** Names the submission in its entries, which outlive it. Call right before deleting it. */
export async function detachSubmissionHistory(
	tx: Prisma.TransactionClient,
	submissionId: string,
	name: string,
): Promise<void> {
	await tx.$executeRaw`
		UPDATE "activity_log"
		SET "detail" = coalesce("detail", '{}'::jsonb) || jsonb_build_object('deletedSubmission', ${name}::text)
		WHERE "submissionId" = ${submissionId}::uuid`;
}

export async function logActivity(params: LogActivityParams): Promise<void> {
	await prisma.activityLog.create({ data: toData(params) });
}

export async function logActivityTx(
	tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
	params: LogActivityParams,
): Promise<void> {
	await tx.activityLog.create({ data: toData(params) });
}
