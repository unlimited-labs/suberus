import { prisma } from "@/shared/server/db.server";

export function uploadedDocumentKey(documentId: string): string {
	return `documents/uploaded/${documentId}.pdf`;
}

/** Every stored object of a user's documents; the rows cascade, the objects don't. */
export async function userDocumentKeys(userId: string): Promise<string[]> {
	const docs = await prisma.generatedDocument.findMany({
		where: { userId },
		select: { id: true, storageKey: true },
	});
	return docs.flatMap((d) => [
		...(d.storageKey ? [d.storageKey] : []),
		uploadedDocumentKey(d.id),
	]);
}
