import { setTimeout as sleep } from "node:timers/promises";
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

/**
 * Slows down guessing one account's password from many addresses. Never refuses:
 * a lock would let anyone who knows the e-mail keep its owner out. Counts unknown
 * addresses too, so the delay does not reveal which accounts exist.
 */
export async function delaySignIn(email: string): Promise<void> {
	if (!rateLimitsEnabled) return;
	const key = email.toLowerCase();
	const now = Date.now();
	if (attempts.size > MAX_ACCOUNTS) sweep(now);
	const previous = attempts.get(key);
	const count =
		previous && now - previous.last < WINDOW_MS ? previous.count + 1 : 1;
	// Counted before the password is checked, so parallel guesses are delayed too.
	attempts.set(key, { count, last: now });
	if (count > FREE_ATTEMPTS) {
		await sleep(
			Math.min(1000 * 2 ** (count - FREE_ATTEMPTS - 1), MAX_DELAY_MS),
		);
	}
}

export function clearSignInAttempts(email: string): void {
	attempts.delete(email.toLowerCase());
}
