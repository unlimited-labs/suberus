import { beforeEach, expect, it, vi } from "vitest";
import { createEmailToken } from "@/features/auth/server/registration-link";
import type { InstallRequest } from "@/features/install/validations";
import { prisma } from "@/shared/server/db.server";
import { createUser } from "./fixtures";

vi.mock("@/features/auth/server/password-policy", async (original) => ({
	...(await original<
		typeof import("@/features/auth/server/password-policy")
	>()),
	isLeakedPassword: async () => false,
}));

let performInstall: typeof import("@/features/install/server/install").performInstall;
let token: string;

beforeEach(async () => {
	// "Installed" is remembered for the life of the process.
	vi.resetModules();
	({ performInstall } = await import("@/features/install/server/install"));
	const { createInstallUrl } =
		await import("@/features/install/server/install-status");
	token = new URL(createInstallUrl()).searchParams.get("token") ?? "";
});

const request = (overrides: Partial<InstallRequest> = {}): InstallRequest => ({
	conferenceName: "Test Conference",
	email: "first@test.local",
	password: "Quite-long-secret-7",
	confirmPassword: "Quite-long-secret-7",
	firstName: "Ada",
	lastName: "Admin",
	affiliation: "AGH",
	timezone: "Europe/Warsaw",
	token,
	...overrides,
});

const countAdmins = () => prisma.user.count({ where: { role: "ADMIN" } });

it("refuses a missing token and one issued for another purpose", async () => {
	for (const wrong of ["", createEmailToken("first@test.local")]) {
		await expect(
			performInstall(request({ token: wrong })),
		).rejects.toMatchObject({ status: 403 });
	}
	expect(await prisma.user.count()).toBe(0);
	expect(await prisma.appSetting.count()).toBe(0);
});

it("creates one administrator from parallel requests", async () => {
	const results = await Promise.allSettled(
		[1, 2, 3, 4].map((n) =>
			performInstall(request({ email: `admin${n}@test.local` })),
		),
	);
	expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	expect(await prisma.user.count()).toBe(1);
	expect(await countAdmins()).toBe(1);
});

it("is not blocked by an account registered earlier, only by an administrator", async () => {
	await createUser("AUTHOR");
	await performInstall(request());
	expect(await countAdmins()).toBe(1);
	await expect(
		performInstall(request({ email: "second@test.local" })),
	).rejects.toMatchObject({ status: 409 });
});

it("can be repeated after the administrator account was refused", async () => {
	const { email } = await createUser("AUTHOR");
	await expect(performInstall(request({ email }))).rejects.toThrow();
	await performInstall(request());
	expect(await countAdmins()).toBe(1);
});
