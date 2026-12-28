import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = {
	user: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
	$transaction: (run: (tx: unknown) => unknown) => run(prismaMock),
};

vi.mock("@/shared/server/db.server", () => ({ prisma: prismaMock }));
vi.mock("@/features/activity-log/server/activity-log", () => ({
	logActivity: vi.fn(),
	logActivityTx: vi.fn(),
}));
vi.mock("@/features/settings/server/settings", () => ({ getSetting: vi.fn() }));
vi.mock("@/shared/server/storage", () => ({ deleteFile: vi.fn() }));
vi.mock("@/shared/server/link-coauthors", () => ({
	linkCoAuthorsByEmail: vi.fn(),
}));
vi.mock("@/shared/server/affiliations", () => ({
	upsertAffiliation: vi.fn().mockResolvedValue({ id: "aff-1" }),
}));
vi.mock("@/features/settings/server/vat-id-check", () => ({
	checkVatIdInBackground: vi.fn(),
}));
vi.mock("@/features/auth/server/security-notice", () => ({
	sendSecurityNotice: vi.fn(),
}));
vi.mock("@/logger.ts", () => ({
	logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { updateUserProfile } = await import("./users");
const { checkVatIdInBackground } =
	await import("@/features/settings/server/vat-id-check");
const { sendSecurityNotice } =
	await import("@/features/auth/server/security-notice");

function savedData() {
	return prismaMock.user.update.mock.calls[0][0].data;
}

beforeEach(() => {
	vi.clearAllMocks();
	prismaMock.user.findUnique.mockResolvedValue({ email: "old@x.com" });
	prismaMock.user.findUniqueOrThrow.mockResolvedValue({ fee: null });
	prismaMock.user.update.mockResolvedValue({ vatId: null });
});

describe("updateUserProfile (PATCH)", () => {
	it("leaves every omitted field untouched", async () => {
		await updateUserProfile("u1", { billingText: "ACME" }, "admin");

		expect(savedData()).toEqual({ billingText: "ACME" });
		expect(sendSecurityNotice).not.toHaveBeenCalled();
	});

	it("clears a field sent as an empty string", async () => {
		await updateUserProfile(
			"u1",
			{
				billingText: "",
				title: "",
				affiliation: "",
			},
			"admin",
		);

		expect(savedData()).toEqual({
			billingText: null,
			title: null,
			affiliation: { disconnect: true },
		});
	});

	it("changes the email only when one is sent", async () => {
		prismaMock.user.findUnique
			.mockResolvedValueOnce({ email: "old@x.com" })
			.mockResolvedValueOnce(null);

		await updateUserProfile("u1", { email: "new@x.com" }, "admin");

		expect(savedData()).toEqual({
			email: "new@x.com",
			emailVerified: false,
		});
		expect(sendSecurityNotice).toHaveBeenCalledWith(
			expect.objectContaining({ email: "old@x.com" }),
			expect.any(String),
		);
	});

	it("prefixes a stored bare VAT ID from a country-only change", async () => {
		prismaMock.user.findUnique.mockResolvedValue({
			email: "old@x.com",
			country: null,
			vatId: "6750002236",
		});

		await updateUserProfile("u1", { country: "Poland" }, "admin");

		expect(savedData()).toEqual({ country: "Poland", vatId: "PL6750002236" });
	});

	it("rejects a country change that makes the stored VAT ID invalid", async () => {
		prismaMock.user.findUnique.mockResolvedValue({
			email: "old@x.com",
			country: null,
			vatId: "1234567890",
		});

		await expect(
			updateUserProfile("u1", { country: "Poland" }, "admin"),
		).rejects.toMatchObject({ status: 400 });
	});

	it("stores the e-mail lowercased, as sign-in looks it up", async () => {
		prismaMock.user.findUnique
			.mockResolvedValueOnce({ email: "old@x.com" })
			.mockResolvedValueOnce(null);
		await updateUserProfile("u1", { email: " New@X.com " }, "admin");

		expect(prismaMock.user.findUnique).toHaveBeenLastCalledWith({
			where: { email: "new@x.com" },
		});
		expect(savedData()).toEqual({ email: "new@x.com", emailVerified: false });
		expect(sendSecurityNotice).toHaveBeenCalled();
	});

	it("repairs a stored mixed-case address without treating it as a change", async () => {
		prismaMock.user.findUnique.mockResolvedValue({ email: "Old@x.com" });
		await updateUserProfile("u1", { email: "Old@x.com" }, "admin");

		expect(savedData()).toEqual({ email: "old@x.com" });
		expect(sendSecurityNotice).not.toHaveBeenCalled();
	});

	it("re-checks the VAT ID only when it changed", async () => {
		prismaMock.user.findUniqueOrThrow.mockResolvedValue({
			fee: null,
			vatId: "PL6750002236",
		});
		prismaMock.user.update.mockResolvedValue({ vatId: "PL6750002236" });
		await updateUserProfile("u1", { firstName: "Ann" }, "admin");
		expect(checkVatIdInBackground).not.toHaveBeenCalled();

		prismaMock.user.update.mockResolvedValue({ vatId: "DE136695976" });
		await updateUserProfile("u1", { vatId: "DE136695976" }, "admin");
		expect(checkVatIdInBackground).toHaveBeenCalledWith("DE136695976");
	});
});
