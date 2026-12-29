import { beforeEach, expect, it, vi } from "vitest";

const sleep = vi.hoisted(() => vi.fn(async (_ms: number) => {}));
const findFirst = vi.hoisted(() =>
	vi.fn(async ({ where }: { where: { ipAddress: string } }) =>
		where.ipAddress === "home" ? { id: "session" } : null,
	),
);
vi.mock("node:timers/promises", () => ({ setTimeout: sleep }));
vi.mock("@/shared/server/rate-limit", () => ({ rateLimitsEnabled: true }));
vi.mock("@/shared/server/db.server", () => ({
	prisma: { session: { findFirst } },
}));

const { clearSignInAttempts, limitSignIn } =
	await import("@/features/auth/server/sign-in-attempts");

const EMAIL = "ada@test.local";
const LOCKED = { body: { code: "ACCOUNT_LOCKED" } };

async function attempt(times: number, address = "away") {
	for (let i = 0; i < times; i++) await limitSignIn(EMAIL, address);
}

beforeEach(() => {
	vi.clearAllMocks();
	clearSignInAttempts(EMAIL);
});

it("refuses the sixth attempt on, also when sent in parallel", async () => {
	const results = await Promise.allSettled(
		Array.from({ length: 8 }, () => limitSignIn(EMAIL, "away")),
	);
	expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
	expect(sleep).not.toHaveBeenCalled();
});

it("only slows down an address the owner is signed in from", async () => {
	await attempt(5);
	await attempt(5, "home");
	expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([
		1000, 2000, 4000, 5000, 5000,
	]);
	await expect(attempt(1)).rejects.toMatchObject(LOCKED);
});

it("counts one account whatever the letter case, and others separately", async () => {
	await attempt(5);
	await limitSignIn("grace@test.local", "away");
	await expect(limitSignIn("ADA@test.local", "away")).rejects.toMatchObject(
		LOCKED,
	);
});

it("unlocks after a successful sign-in", async () => {
	await attempt(5);
	clearSignInAttempts(EMAIL);
	await attempt(5);
});

it("unlocks 15 minutes after the fifth attempt, whatever was refused since", async () => {
	vi.useFakeTimers();
	try {
		await attempt(5);
		vi.advanceTimersByTime(14 * 60_000);
		await expect(attempt(1)).rejects.toMatchObject(LOCKED);
		await attempt(1, "home");
		vi.advanceTimersByTime(60_000);
		await attempt(5);
	} finally {
		vi.useRealTimers();
	}
});
