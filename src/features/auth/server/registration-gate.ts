import { APIError } from "better-auth/api";
import { z } from "zod";
import { registerBase } from "@/features/auth/register-validations";
import { emailFromToken } from "@/features/auth/server/registration-link";
import { getRegistrationStatus } from "@/features/settings/server/registration";
import {
	getSetting,
	getSubmissionTypeConfigs,
} from "@/features/settings/server/settings";
import {
	surveyAnswerRequiredError,
	surveyAnswersSchema,
} from "@/shared/lib/validations/survey";
import { prisma } from "@/shared/server/db.server";

/** The body of a sign-up request; `name` holds the last name. */
export const registrationSchema = registerBase
	.pick({ email: true, firstName: true, affiliationId: true, country: true })
	.extend({
		name: registerBase.shape.lastName,
		acceptTerms: z.boolean().default(false),
		accountType: z.enum(["participant", "exhibitor"]).default("participant"),
		surveyAnswers: surveyAnswersSchema.default([]),
		invitationToken: z.string().optional(),
		emailToken: z.string().optional(),
	});

type Registration = z.infer<typeof registrationSchema>;

export type RegistrationExtras = Pick<
	z.input<typeof registrationSchema>,
	| "acceptTerms"
	| "accountType"
	| "surveyAnswers"
	| "invitationToken"
	| "emailToken"
>;

/** Public sign-up, except for the holder of a valid invitation to that address. */
export async function mayRegister(
	email: string,
	invitationToken?: string,
): Promise<boolean> {
	if (!(await getRegistrationStatus()).closed) return true;
	if (!invitationToken) return false;
	const invitations = await prisma.invitation.count({
		where: {
			token: invitationToken,
			email: email.trim().toLowerCase(),
			status: "PENDING",
			expiresAt: { gt: new Date() },
		},
	});
	return invitations > 0;
}

/** The token came by e-mail, so its holder reads that mailbox. An invitation
 * proves this whatever its status; its role is a separate matter. */
async function holdsMailbox({
	email,
	emailToken,
	invitationToken,
}: Registration): Promise<boolean> {
	const address = email.trim().toLowerCase();
	if (emailToken && emailFromToken(emailToken) === address) return true;
	if (!invitationToken) return false;
	const invitations = await prisma.invitation.count({
		where: {
			token: invitationToken,
			email: { equals: address, mode: "insensitive" },
		},
	});
	return invitations > 0;
}

async function questionsFor({ accountType }: Registration) {
	const asExhibitor =
		accountType === "exhibitor" &&
		(await getSubmissionTypeConfigs()).EXHIBITOR.isActive;
	return prisma.surveyQuestion.findMany({
		where: {
			isActive: true,
			audience: { in: ["ALL", asExhibitor ? "EXHIBITORS" : "PARTICIPANTS"] },
		},
		orderBy: { orderIndex: "asc" },
	});
}

function refuse(code: string, message: string): never {
	throw new APIError("BAD_REQUEST", { code, message });
}

/** What the form schema alone cannot tell: the organizers' settings and questions. */
export async function requireValidRegistration(
	registration: Registration,
): Promise<void> {
	if (!(await mayRegister(registration.email, registration.invitationToken))) {
		throw new APIError("FORBIDDEN", {
			code: "REGISTRATION_CLOSED",
			message: "Registration is currently closed",
		});
	}
	// Must come before anything that depends on whether the account exists.
	if (!(await holdsMailbox(registration))) {
		refuse(
			"EMAIL_NOT_CONFIRMED",
			"Open the registration link we sent to this e-mail address",
		);
	}
	if (!registration.acceptTerms && (await getSetting("TOS_CONTENT"))) {
		refuse("TERMS_NOT_ACCEPTED", "You must accept the Terms of Service");
	}

	const answers = new Map(
		registration.surveyAnswers.map((a) => [a.questionId, a.value]),
	);
	for (const question of await questionsFor(registration)) {
		const error = surveyAnswerRequiredError(
			question,
			answers.get(question.id) ?? "",
		);
		if (error) refuse("SURVEY_INCOMPLETE", `${question.label}: ${error}`);
	}
}

export async function termsAcceptedAt(
	registration: Registration,
): Promise<Date | null> {
	return registration.acceptTerms && (await getSetting("TOS_CONTENT"))
		? new Date()
		: null;
}

export async function saveRegistrationAnswers(
	userId: string,
	registration: Registration,
): Promise<void> {
	const asked = new Set((await questionsFor(registration)).map((q) => q.id));
	await prisma.surveyAnswer.createMany({
		data: registration.surveyAnswers
			.filter((a) => asked.has(a.questionId))
			.map((a) => ({ ...a, userId })),
		skipDuplicates: true,
	});
}
