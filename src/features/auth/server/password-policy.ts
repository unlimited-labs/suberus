import { setTimeout } from "node:timers/promises";
import { isPasswordCompromised } from "better-auth/plugins/haveibeenpwned";
import { logger } from "@/logger.ts";

const MIN_MATCHED_LENGTH = 4;

export function containsAccountData(
	password: string,
	account: { email: string; lastName?: string },
): boolean {
	const haystack = password.toLowerCase();
	return [account.email, account.email.split("@")[0], account.lastName ?? ""]
		.map((part) => part.trim().toLowerCase())
		.some(
			(part) => part.length >= MIN_MATCHED_LENGTH && haystack.includes(part),
		);
}

/** Fails open: an unreachable breach database must not block sign-up or reset. */
export async function isLeakedPassword(
	password: string,
	timeoutMs = 3_000,
): Promise<boolean> {
	try {
		const result = await Promise.race([
			isPasswordCompromised(password),
			setTimeout(timeoutMs, "timeout" as const, { ref: false }),
		]);
		if (result !== "timeout") return result;
		logger.warn("[auth] leaked-password check skipped: timed out");
	} catch (error) {
		logger.warn("[auth] leaked-password check skipped:", error);
	}
	return false;
}
