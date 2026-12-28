import { beforeEach, describe, expect, it, vi } from "vitest";

const deleteMany = () => ({ deleteMany: vi.fn() });
const prismaMock = {
	user: {
		count: vi.fn(),
		findUnique: vi.fn(),
		update: vi.fn(),
	},
	session: deleteMany(),
	oauthAccessToken: deleteMany(),
	oauthRefreshToken: deleteMany(),
	oauthConsent: deleteMany(),
	verification: { create: vi.fn() },
	fee: { update: vi.fn() },
	$transaction: (run: (tx: unknown) => unknown) => run(prismaMock),
};

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/shared/server/db.server", () => ({ prisma: prismaMock }));
vi.mock("@/features/activity-log/server/activity-log", () => ({
	logActivity: vi.fn(),
	logActivityTx: vi.fn(),
}));
vi.mock("@/features/auth/server/auth.server", () => ({ auth: {} }));
vi.mock("@/features/settings/server/settings", () => ({ getSetting: vi.fn() }));
vi.mock("@/features/settings/server/vat-id-check", () => ({
	checkVatIdInBackground: vi.fn(),
}));
vi.mock("@/shared/server/storage", () => ({ deleteFile: vi.fn() }));
vi.mock("@/shared/server/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/shared/server/affiliations", () => ({ upsertAffiliation: vi.fn() }));
vi.mock("@/shared/server/link-coauthors", () => ({
	linkCoAuthorsByEmail: vi.fn(),
}));
vi.mock("@/logger.ts", () => ({
	logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { patchUser } = await import("./users");
const { resendSetPasswordLink } = await import("./create-user");

const admin = { id: "admin-1", role: "ADMIN" } as const;
const editor = { id: "editor-1", role: "EDITOR" } as const;
const accessModels = [
	prismaMock.session,
	prismaMock.oauthAccessToken,
	prismaMock.oauthRefreshToken,
	prismaMock.oauthConsent,
];

beforeEach(() => {
	vi.clearAllMocks();
	prismaMock.user.count.mockResolvedValue(0);
	prismaMock.user.findUnique.mockResolvedValue(null);
});

describe("deactivation", () => {
	it("revokes sessions and MCP grants", async () => {
		await patchUser({ id: "u1", isActive: false }, admin);

		for (const model of accessModels) {
			expect(model.deleteMany).toHaveBeenCalledWith({
				where: { userId: "u1" },
			});
		}
	});

	it("revokes nothing on activation", async () => {
		await patchUser({ id: "u1", isActive: true }, admin);

		for (const model of accessModels) {
			expect(model.deleteMany).not.toHaveBeenCalled();
		}
	});

	it("is refused on one's own account", async () => {
		await expect(
			patchUser({ id: admin.id, isActive: false }, admin),
		).rejects.toMatchObject({ status: 403 });
		expect(prismaMock.user.update).not.toHaveBeenCalled();
	});
});

describe("an editor acting on an admin's account", () => {
	beforeEach(() => {
		prismaMock.user.count.mockResolvedValue(1);
	});

	it.each([
		{ isActive: false },
		{ isActive: true },
		{ verifyEmail: true },
		{ allowLateSubmission: true },
		{ role: "AUTHOR" as const },
	])("is refused %o", async (change) => {
		await expect(
			patchUser({ id: "admin-1", ...change }, editor),
		).rejects.toMatchObject({ status: 403 });
		expect(prismaMock.user.update).not.toHaveBeenCalled();
	});

	it("cannot issue a set-password link", async () => {
		await expect(
			resendSetPasswordLink("admin-1", editor),
		).rejects.toMatchObject({ status: 403 });
		expect(prismaMock.verification.create).not.toHaveBeenCalled();
	});

	it("may still correct the fee status", async () => {
		await patchUser({ id: "admin-1", unmarkFeePaid: true }, editor);
		expect(prismaMock.fee.update).toHaveBeenCalled();
	});
});
