import { setTimeout as sleep } from "node:timers/promises";
import { APIError } from "better-auth/api";
import { prisma } from "@/shared/server/db.server";
import { rateLimitsEnabled } from "@/shared/server/rate-limit";

const FREE_ATTEMPTS = 5;
const MAX_DELAY_MS = 5000;
const WINDOW_MS = 15 * 60_000;
const MAX_ACCOUNTS = 10_000;

// shortcut: per-process memory, move with rate-limit.ts when there is a second replica (#207).
const attempts = new Map<string, { count: number; last: number }>();

function sweep(now: number): void {
	for (const [email, { last }] of attempts) {
		if (now - last >= WINDOW_MS) attempts.delete(email);
	}
}

async function hasSessionFrom(
	email: string,
	address: string,
): Promise<boolean> {
	const session = await prisma.session.findFirst({
		where: {
			ipAddress: address,
			expiresAt: { gt: new Date() },
			user: { email },
		},
		select: { id: true },
	});
	return session !== null;
}

/**
 * Stops guessing one account's password from many addresses. After five attempts
 * the account refuses passwords for 15 minutes, except from an address its owner
 * is signed in from, which is only slowed down: otherwise anyone who knows the
 * e-mail could keep the owner out. Unknown e-mails are refused the same way, so
 * the lock does not reveal which accounts exist.
 */
export async function limitSignIn(
	email: string,
	address: string,
): Promise<void> {
	if (!rateLimitsEnabled) return;
	const key = email.toLowerCase();
	const now = Date.now();
	if (attempts.size > MAX_ACCOUNTS) sweep(now);
	const previous = attempts.get(key);
	const count =
		previous && now - previous.last < WINDOW_MS ? previous.count + 1 : 1;
	if (count <= FREE_ATTEMPTS) {
		// Counted before the password is checked, so parallel guesses count too.
		attempts.set(key, { count, last: now });
		return;
	}
	// Refused attempts are not counted: they must not prolong the lock.
	if (!(await hasSessionFrom(key, address))) {
		throw new APIError("TOO_MANY_REQUESTS", {
			code: "ACCOUNT_LOCKED",
			message:
				"Too many sign-in attempts. Try again in 15 minutes, use a passkey, or reset your password.",
		});
	}
	const locked = attempts.get(key);
	if (!locked) return;
	const delay = 1000 * 2 ** (locked.count - FREE_ATTEMPTS);
	locked.count += 1;
	await sleep(Math.min(delay, MAX_DELAY_MS));
}

export function clearSignInAttempts(email: string): void {
	attempts.delete(email.toLowerCase());
}
