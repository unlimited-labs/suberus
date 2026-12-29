import { env } from "@/env";
import { getRegistrationStatus } from "@/features/settings/server/registration";
import { getSetting } from "@/features/settings/server/settings";
import { logger } from "@/logger.ts";
import {
	createCapabilityToken,
	REGISTRATION_LINK_TTL_MS,
	verifyCapabilityToken,
} from "@/shared/server/capability-token";
import { prisma } from "@/shared/server/db.server";
import { sendEmail } from "@/shared/server/email";

export function createEmailToken(email: string): string {
	return createCapabilityToken(
		"reg",
		Buffer.from(email.trim().toLowerCase()).toString("base64url"),
		env.AUTH_SECRET,
		REGISTRATION_LINK_TTL_MS,
	).token;
}

/** The address whose mailbox the token was sent to, or null. */
export function emailFromToken(token: string): string | null {
	const parsed = verifyCapabilityToken(token, "reg", env.AUTH_SECRET);
	return parsed.ok
		? Buffer.from(parsed.subjectId, "base64url").toString("utf8")
		: null;
}

async function mailRegistrationLink(email: string): Promise<void> {
	const [user, conferenceName] = await Promise.all([
		prisma.user.findUnique({ where: { email }, select: { firstName: true } }),
		getSetting("CONFERENCE_NAME"),
	]);
	if (user) {
		await sendEmail("REGISTRATION_EXISTING_ACCOUNT", email, {
			firstName: user.firstName || email,
			loginUrl: `${env.APP_BASE_URL}/login`,
			resetUrl: `${env.APP_BASE_URL}/forgot-password`,
			conferenceName,
		});
		return;
	}
	const query = new URLSearchParams({ emailToken: createEmailToken(email) });
	await sendEmail("REGISTRATION_LINK", email, {
		registrationUrl: `${env.APP_BASE_URL}/register?${query}`,
		conferenceName,
	});
}

/** Everything that depends on whether the account exists happens after the
 * answer, so neither its text nor its timing tells. */
export async function requestRegistrationLink(email: string): Promise<void> {
	if ((await getRegistrationStatus()).closed) {
		throw new Error("Registration is currently closed");
	}
	void mailRegistrationLink(email.trim().toLowerCase()).catch((error) =>
		logger.error("[auth] registration link not sent:", error),
	);
}
