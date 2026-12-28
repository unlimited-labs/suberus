import { expect, it } from "vitest";
import { mayRegister } from "@/features/auth/server/registration-gate";
import { prisma } from "@/shared/server/db.server";
import { createUser } from "./fixtures";

it("is open by default", async () => {
	expect(await mayRegister("anyone@test.local")).toBe(true);
});

it.each([
	["REGISTRATION_LOCKED", true],
	["REGISTRATION_DEADLINE", "2020-01-01"],
])("%s admits only the holder of a valid invitation", async (key, value) => {
	await prisma.appSetting.create({ data: { key, value } });
	const admin = await createUser("ADMIN");
	const invite = (email: string, expiresAt: string) =>
		prisma.invitation.create({
			data: {
				email,
				role: "REVIEWER",
				token: email,
				expiresAt: new Date(expiresAt),
				createdById: admin.id,
			},
		});
	await invite("invited@test.local", "2099-01-01");
	await invite("late@test.local", "2020-01-01");

	expect(await mayRegister("Invited@test.local")).toBe(true);
	expect(await mayRegister("late@test.local")).toBe(false);
	expect(await mayRegister("anyone@test.local")).toBe(false);
});
