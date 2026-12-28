import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/server/db.server";
import { deleteFile } from "@/shared/server/storage";

/** An INVITED placeholder exists only to back its slot, so it dies with it, file included. */
export async function deleteSlots(
	slots: Prisma.PresentationSlotWhereInput,
	remove: (tx: Prisma.TransactionClient) => Promise<void>,
): Promise<void> {
	const files = await prisma.$transaction(async (tx) => {
		const invited = await tx.submission.findMany({
			where: { type: "INVITED", presentationSlot: { is: slots } },
			select: {
				id: true,
				cameraReadyFile: { select: { id: true, storageKey: true } },
			},
		});
		await remove(tx);
		await tx.submission.deleteMany({
			where: { id: { in: invited.map((s) => s.id) } },
		});
		const orphaned = invited.flatMap((s) => s.cameraReadyFile ?? []);
		await tx.file.deleteMany({
			where: { id: { in: orphaned.map((f) => f.id) } },
		});
		return orphaned;
	});
	await Promise.allSettled(files.map((f) => deleteFile(f.storageKey)));
}
