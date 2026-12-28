import type { Prisma } from "@/generated/prisma/client";

/** Signs assistants out; they have to be connected again. */
export async function revokeConnectedApps(
	tx: Prisma.TransactionClient,
	userId: string,
): Promise<void> {
	await tx.oauthAccessToken.deleteMany({ where: { userId } });
	await tx.oauthRefreshToken.deleteMany({ where: { userId } });
	await tx.oauthConsent.deleteMany({ where: { userId } });
}

/** Sessions are read from the database on every request, so this takes effect at once. */
export async function revokeUserAccess(
	tx: Prisma.TransactionClient,
	userId: string,
): Promise<void> {
	await revokeConnectedApps(tx, userId);
	await tx.session.deleteMany({ where: { userId } });
}
