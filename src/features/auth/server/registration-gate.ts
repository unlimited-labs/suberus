import { getRegistrationStatus } from "@/features/settings/server/registration";
import { prisma } from "@/shared/server/db.server";

/** Public sign-up, except for an address holding a valid invitation. */
export async function mayRegister(email: string): Promise<boolean> {
	if (!(await getRegistrationStatus()).closed) return true;
	const invitations = await prisma.invitation.count({
		where: {
			email: email.trim().toLowerCase(),
			status: "PENDING",
			expiresAt: { gt: new Date() },
		},
	});
	return invitations > 0;
}
