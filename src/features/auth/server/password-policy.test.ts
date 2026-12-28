import { isPasswordCompromised } from "better-auth/plugins/haveibeenpwned";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	containsAccountData,
	isLeakedPassword,
} from "@/features/auth/server/password-policy";

vi.mock("@/logger.ts", () => ({ logger: { warn: vi.fn() } }));
vi.mock("better-auth/plugins/haveibeenpwned", () => ({
	isPasswordCompromised: vi.fn(),
}));

const compromised = vi.mocked(isPasswordCompromised);

describe("containsAccountData", () => {
	const account = { email: "Ada.L@example.com", lastName: "Lovelace" };

	it.each([
		["ada.l@example.com", true],
		["xx-ADA.L-2026", true],
		["myLOVELACE99", true],
		["quiet-otter-41", false],
	])("%s -> %s", (password, expected) => {
		expect(containsAccountData(password, account)).toBe(expected);
	});

	it("ignores fragments too short to be meaningful", () => {
		expect(
			containsAccountData("polite-otter-41", {
				email: "li@example.com",
				lastName: "Li",
			}),
		).toBe(false);
	});

	it("works without a last name", () => {
		expect(
			containsAccountData("quiet-otter-41", { email: "ada.l@example.com" }),
		).toBe(false);
	});
});

describe("isLeakedPassword", () => {
	beforeEach(() => compromised.mockReset());

	it("reports the breach database verdict", async () => {
		compromised.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
		expect(await isLeakedPassword("1234567890")).toBe(true);
		expect(await isLeakedPassword("quiet-otter-41")).toBe(false);
	});

	it("accepts the password when the service fails or hangs", async () => {
		compromised.mockRejectedValueOnce(new Error("offline"));
		expect(await isLeakedPassword("1234567890")).toBe(false);
		compromised.mockReturnValueOnce(new Promise(() => {}));
		expect(await isLeakedPassword("1234567890", 10)).toBe(false);
	});
});
