import { beforeEach, expect, it, vi } from "vitest";

const sleep = vi.hoisted(() => vi.fn(async (_ms: number) => {}));
vi.mock("node:timers/promises", () => ({ setTimeout: sleep }));
vi.mock("@/shared/server/rate-limit", () => ({ rateLimitsEnabled: true }));

const { clearSignInAttempts, delaySignIn } =
	await import("@/features/auth/server/sign-in-delay");

const delays = () => sleep.mock.calls.map(([ms]) => ms);

beforeEach(() => {
	sleep.mockClear();
	clearSignInAttempts("ada@test.local");
});

it("delays the sixth attempt on, up to 5 s, also when sent in parallel", async () => {
	await Promise.all(
		Array.from({ length: 10 }, () => delaySignIn("ada@test.local")),
	);
	expect(delays()).toEqual([1000, 2000, 4000, 5000, 5000]);
});

it("counts one account whatever the letter case, and others separately", async () => {
	for (let i = 0; i < 5; i++) await delaySignIn("ADA@test.local");
	await delaySignIn("grace@test.local");
	expect(delays()).toEqual([]);
	await delaySignIn("ada@test.local");
	expect(delays()).toEqual([1000]);
});

it("starts over after a successful sign-in and after 15 quiet minutes", async () => {
	vi.useFakeTimers();
	try {
		for (let i = 0; i < 5; i++) await delaySignIn("ada@test.local");
		clearSignInAttempts("ada@test.local");
		for (let i = 0; i < 5; i++) await delaySignIn("ada@test.local");
		vi.advanceTimersByTime(15 * 60_000);
		await delaySignIn("ada@test.local");
		expect(delays()).toEqual([]);
	} finally {
		vi.useRealTimers();
	}
});
