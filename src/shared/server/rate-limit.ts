import { getIP } from "@better-auth/core/utils/ip";
import { getRequest } from "@tanstack/react-start/server";
import { env } from "@/env";

// ponytail: per-process in-memory window. Fine for a single Node container;
// move to the DB or Redis if we ever run more than one replica.
const hits = new Map<string, number[]>();
const MAX_KEYS = 10_000;

export const rateLimitsEnabled = env.NODE_ENV === "production";

/**
 * Shared with better-auth. Naming any trusted proxy makes it take the last
 * X-Forwarded-For element, the one our reverse proxy appends; the rest is
 * client-supplied. Assumes exactly one proxy: behind a second one (Cloudflare →
 * nginx) every caller collapses into one bucket.
 */
export const clientIpOptions = { trustedProxies: ["127.0.0.1"] };

export function clientKey(request: Request = getRequest()): string {
	return (
		getIP(request, { advanced: { ipAddress: clientIpOptions } }) ?? "unknown"
	);
}

function sweep(windowMs: number, now: number): void {
	for (const [key, times] of hits) {
		if (times.every((t) => now - t >= windowMs)) hits.delete(key);
	}
}

/**
 * Reports whether a public server fn may run. Always true outside production,
 * for the same reason better-auth's limiter is: no trusted proxy IP to key on.
 */
export function allowRequest(
	name: string,
	max: number,
	windowMs: number,
): boolean {
	if (!rateLimitsEnabled) return true;
	return allowRequestFor(`${name}:${clientKey()}`, max, windowMs);
}

/** Like {@link allowRequest}, but one count for all callers together. */
export function allowRequestFor(
	key: string,
	max: number,
	windowMs: number,
): boolean {
	if (!rateLimitsEnabled) return true;
	const now = Date.now();
	if (hits.size > MAX_KEYS) sweep(windowMs, now);
	const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
	if (recent.length >= max) {
		hits.set(key, recent);
		return false;
	}
	recent.push(now);
	hits.set(key, recent);
	return true;
}
