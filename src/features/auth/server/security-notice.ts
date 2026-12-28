import { env } from "@/env";
import { getSetting } from "@/features/settings/server/settings";
import { logger } from "@/logger.ts";
import { sendEmail } from "@/shared/server/email";

/** Fire-and-forget: the change it reports has already happened. */
export function sendSecurityNotice(
	user: { email: string; firstName?: string | null },
	change: string,
): void {
	void (async () => {
		try {
			await sendEmail("ACCOUNT_SECURITY_NOTICE", user.email, {
				firstName: user.firstName ?? user.email,
				change,
				resetUrl: `${env.APP_BASE_URL}/forgot-password`,
				conferenceName: await getSetting("CONFERENCE_NAME"),
			});
		} catch (error) {
			logger.error("[auth] security notice failed:", error);
		}
	})();
}
