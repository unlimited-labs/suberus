import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/features/auth/server/auth.server";
import { mayRegister } from "@/features/auth/server/registration-gate";
import { createEmailToken } from "@/features/auth/server/registration-link";
import { prisma } from "@/shared/server/db.server";
import { createUser } from "./fixtures";

vi.mock("@/features/auth/server/password-policy", async (original) => ({
	...(await original<
		typeof import("@/features/auth/server/password-policy")
	>()),
	isLeakedPassword: async () => false,
}));

const setSetting = (key: string, value: string | boolean) =>
	prisma.appSetting.create({ data: { key, value } });

async function invite(email: string, expiresAt = "2099-01-01") {
	const admin = await createUser("ADMIN");
	await prisma.invitation.create({
		data: {
			email,
			role: "REVIEWER",
			token: `token-${email}`,
			expiresAt: new Date(expiresAt),
			createdById: admin.id,
		},
	});
}

it("is open by default", async () => {
	expect(await mayRegister("anyone@test.local")).toBe(true);
});

it.each([
	["REGISTRATION_LOCKED", true],
	["REGISTRATION_DEADLINE", "2020-01-01"],
])("%s admits only the holder of a valid invitation", async (key, value) => {
	await setSetting(key, value);
	await invite("invited@test.local");
	await invite("late@test.local", "2020-01-01");

	const token = "token-invited@test.local";
	expect(await mayRegister("Invited@test.local", token)).toBe(true);
	expect(await mayRegister("invited@test.local")).toBe(false);
	expect(await mayRegister("anyone@test.local", token)).toBe(false);
	expect(await mayRegister("late@test.local", "token-late@test.local")).toBe(
		false,
	);
});

describe("a direct POST to the sign-up endpoint", () => {
	const email = "direct@test.local";
	let affiliationId: string;

	beforeEach(async () => {
		({ id: affiliationId } = await prisma.affiliation.create({
			data: { name: "AGH" },
		}));
	});

	async function signUp(overrides: Record<string, unknown> = {}) {
		const response = await auth.handler(
			new Request("http://localhost:3001/api/auth/sign-up/email", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "http://localhost:3001",
				},
				body: JSON.stringify({
					email,
					password: "a-long-enough-secret",
					name: "Lovelace",
					firstName: "Ada",
					affiliationId,
					country: "Poland",
					emailToken: createEmailToken(email),
					...overrides,
				}),
			}),
		);
		const { code } = await response.json();
		return { status: response.status, code };
	}

	const account = () =>
		prisma.user.findUnique({
			where: { email },
			include: { surveyAnswers: true },
		});

	const ask = (
		audience: "ALL" | "PARTICIPANTS" | "EXHIBITORS",
		isRequired = true,
	) =>
		prisma.surveyQuestion.create({
			data: {
				label: `For ${audience}`,
				type: "TEXT",
				orderIndex: 0,
				isRequired,
				audience,
			},
		});

	it.each(["name", "firstName", "affiliationId", "country"])(
		"needs %s",
		async (field) => {
			expect(await signUp({ [field]: "" })).toEqual({
				status: 400,
				code: "REGISTRATION_INCOMPLETE",
			});
			expect((await signUp({ [field]: undefined })).status).toBe(400);
			expect(await account()).toBeNull();
		},
	);

	it("needs the token mailed to that address", async () => {
		for (const emailToken of [
			undefined,
			createEmailToken("other@test.local"),
		]) {
			expect(await signUp({ emailToken })).toEqual({
				status: 400,
				code: "EMAIL_NOT_CONFIRMED",
			});
		}
		expect(await account()).toBeNull();
	});

	it("is refused while registration is closed, unless invited", async () => {
		await setSetting("REGISTRATION_LOCKED", true);
		await invite(email);

		expect(await signUp()).toEqual({
			status: 403,
			code: "REGISTRATION_CLOSED",
		});
		expect(await account()).toBeNull();
		expect(
			await signUp({
				emailToken: undefined,
				invitationToken: `token-${email}`,
			}),
		).toMatchObject({ status: 200 });
	});

	it("needs the terms accepted, and records when", async () => {
		await setSetting("TOS_CONTENT", "Terms");

		expect((await signUp()).code).toBe("TERMS_NOT_ACCEPTED");
		expect(await account()).toBeNull();
		expect((await signUp({ acceptTerms: true })).status).toBe(200);
		expect((await account())?.tosAcceptedAt).toBeInstanceOf(Date);
	});

	it("records no consent when there are no terms", async () => {
		expect((await signUp({ acceptTerms: true })).status).toBe(200);
		expect((await account())?.tosAcceptedAt).toBeNull();
	});

	it("needs the required answers, and saves only the questions asked", async () => {
		const asked = await ask("PARTICIPANTS");
		const notAsked = await ask("EXHIBITORS");

		expect((await signUp()).code).toBe("SURVEY_INCOMPLETE");
		expect(await account()).toBeNull();
		expect(
			await signUp({
				surveyAnswers: [
					{ questionId: asked.id, value: "yes" },
					{ questionId: notAsked.id, value: "stray" },
				],
			}),
		).toMatchObject({ status: 200 });
		expect((await account())?.surveyAnswers).toMatchObject([
			{ questionId: asked.id, value: "yes" },
		]);
	});

	it("does not bind our own server code", async () => {
		await setSetting("TOS_CONTENT", "Terms");
		await setSetting("REGISTRATION_LOCKED", true);
		await ask("ALL");

		await auth.api.signUpEmail({
			body: { email, password: "a-long-enough-secret", name: "Installer" },
		});
		expect(await account()).toMatchObject({ tosAcceptedAt: null });
	});
});
