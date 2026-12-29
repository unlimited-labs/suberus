import { hashPassword } from "better-auth/crypto";
import { expect, it, vi } from "vitest";
import { auth } from "@/features/auth/server/auth.server";
import { prisma } from "@/shared/server/db.server";
import { createUser } from "./fixtures";

vi.mock("@/shared/server/rate-limit", async (original) => ({
	...(await original<typeof import("@/shared/server/rate-limit")>()),
	rateLimitsEnabled: true,
}));

const PASSWORD = "a-long-enough-secret";

async function signIn(email: string, address: string, password = PASSWORD) {
	const response = await auth.handler(
		new Request("http://localhost:3001/api/auth/sign-in/email", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin: "http://localhost:3001",
				"x-forwarded-for": `198.51.100.250, ${address}`,
			},
			body: JSON.stringify({ email, password }),
		}),
	);
	const { code } = await response.json();
	return { status: response.status, code };
}

async function guessFromManyAddresses(email: string) {
	for (let i = 1; i <= 5; i++) {
		expect((await signIn(email, `203.0.113.${i}`, "wrong")).status).toBe(401);
	}
}

const LOCKED = { status: 429, code: "ACCOUNT_LOCKED" };

it("locks the account, but not for an address its owner is signed in from", async () => {
	const user = await createUser("AUTHOR");
	await prisma.account.create({
		data: {
			accountId: user.id,
			providerId: "credential",
			userId: user.id,
			password: await hashPassword(PASSWORD),
		},
	});
	expect((await signIn(user.email, "192.0.2.1")).status).toBe(200);

	await guessFromManyAddresses(user.email);
	expect(await signIn(user.email, "192.0.2.2")).toEqual(LOCKED);
	expect((await signIn(user.email, "192.0.2.1")).status).toBe(200);
	expect((await signIn(user.email, "192.0.2.2")).status).toBe(200);
});

it("locks an e-mail without an account the same way", async () => {
	await guessFromManyAddresses("nobody@test.local");
	expect(await signIn("nobody@test.local", "192.0.2.2")).toEqual(LOCKED);
});
