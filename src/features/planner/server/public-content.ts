import { isFileContentFormat } from "@/features/settings/server/settings";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/server/db.server";
import { isScheduleVisible } from "./schedule";

/** A cancelled or no longer accepted talk keeps its title and authors on the programme, not its content. */
export const PUBLIC_CONTENT = {
	cancelled: false,
	submission: { status: { in: ["ACCEPTED", "CONDITIONALLY_ACCEPTED"] } },
} satisfies Prisma.PresentationSlotWhereInput;

export async function findPublicCameraReadyFile(
	where: Prisma.PresentationSlotWhereInput,
): Promise<{ storageKey: string; originalName: string } | null> {
	if (!(await isScheduleVisible())) return null;
	const slot = await prisma.presentationSlot.findFirst({
		where: { AND: [where, PUBLIC_CONTENT] },
		select: {
			submission: {
				select: {
					type: true,
					cameraReadyFile: { select: { storageKey: true, originalName: true } },
				},
			},
		},
	});
	if (!slot || !(await isFileContentFormat(slot.submission.type))) return null;
	return slot.submission.cameraReadyFile;
}
