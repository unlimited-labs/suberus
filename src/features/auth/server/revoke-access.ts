import type { Prisma } from "@/generated/prisma/client";

/** Sessions are read from the database on every request, so this takes effect at once. */
export async function revokeUserAccess(
	tx: Prisma.TransactionClient,
	userId: string,
): Promise<void> {
	await tx.oauthAccessToken.deleteMany({ where: { userId } });
	await tx.oauthRefreshToken.deleteMany({ where: { userId } });
	await tx.oauthConsent.deleteMany({ where: { userId } });
	await tx.session.deleteMany({ where: { userId } });
}
