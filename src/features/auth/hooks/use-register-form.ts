import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { detectCountry } from "@/features/auth/detect-country";
import { useMultiStep } from "@/features/auth/hooks/use-multi-step";
import { registerSchema } from "@/features/auth/register-validations";
import type { RegistrationExtras } from "@/features/auth/server/registration-gate";
import {
	applyBillingConfig,
	EMPTY_BILLING_FIELDS,
	fillEmptyActiveFields,
	invoiceNeeded,
	submittedBillingValues,
} from "@/features/settings/billing-details-rules";
import type { BillingDetailsSettings } from "@/features/settings/billing-details-schema";
import type { SurveyAudience } from "@/generated/prisma/enums";
import type { SurveyQuestionData } from "@/shared/components/survey-question-field";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { signUp } from "@/shared/lib/auth-client";
import { lookup } from "@/shared/lib/lookup";
import { COUNTRIES } from "@/shared/ui/country-combobox";

export type RegisterSurveyQuestions = (SurveyQuestionData & {
	audience: SurveyAudience;
})[];
export type RegisterTosContent = string;

export interface RegisterEffects {
	consumeInvitation: (token: string) => Promise<{ success: boolean }>;
	becomeExhibitor: () => Promise<void>;
}

interface UseRegisterFormArgs {
	surveyQuestions: RegisterSurveyQuestions;
	tosContent: RegisterTosContent;
	email: string;
	invitationToken: string | undefined;
	emailToken: string | undefined;
	billingConfig: BillingDetailsSettings;
	effects: RegisterEffects;
}

type RegisterField =
	| "email"
	| "password"
	| "confirmPassword"
	| "firstName"
	| "lastName"
	| "affiliationId"
	| "billingText"
	| "billingOrganization"
	| "billingStreet"
	| "billingPostalCode"
	| "billingCity"
	| "vatId"
	| "country"
	| "acceptTerms";

const STEP_FIELDS = {
	1: [
		"email",
		"password",
		"confirmPassword",
		"firstName",
		"lastName",
		"affiliationId",
	],
	2: [
		"billingText",
		"billingOrganization",
		"billingStreet",
		"billingPostalCode",
		"billingCity",
		"vatId",
		"country",
	],
	3: ["acceptTerms"],
} satisfies Record<number, RegisterField[]>;

type RegisterNavigate = (opts: { to: "/" }) => void;

async function redeemInvitation(
	effects: RegisterEffects,
	token: string,
): Promise<boolean> {
	const applied = await effects
		.consumeInvitation(token)
		.then((result) => result.success)
		.catch(() => false);

	if (!applied) {
		toast.error(
			"Your account was created, but the invitation could not be applied — please contact the organizers",
		);
	}
	return applied;
}

async function finishRegistration(
	accountType: "participant" | "exhibitor",
	effects: RegisterEffects,
	navigate: RegisterNavigate,
	roleGranted: boolean,
): Promise<void> {
	if (accountType === "exhibitor") {
		try {
			await effects.becomeExhibitor();
			// Full page load so the client session picks up the new role.
			window.location.assign("/exhibitor");
			return;
		} catch {
			toast.error(
				"Could not register as exhibitor — your account was created as a regular participant",
			);
			navigate({ to: "/" });
			return;
		}
	}

	toast.success("Account created!");
	// An invited role was just written to the user row; the client session still
	// carries the default one until a full page load.
	if (roleGranted) {
		window.location.assign("/");
		return;
	}
	navigate({ to: "/" });
}

export function useRegisterForm({
	surveyQuestions,
	tosContent,
	email,
	invitationToken,
	emailToken,
	billingConfig,
	effects,
}: UseRegisterFormArgs) {
	const navigate = useNavigate();
	const [accountType, setAccountType] = useState<"participant" | "exhibitor">(
		"participant",
	);
	const [detectedCountry] = useState(() => {
		const name = detectCountry();
		return name && COUNTRIES.includes(name) ? name : "";
	});
	const [tosOpen, setTosOpen] = useState(false);
	const passwordRejected = useRef(false);

	const visibleQuestions = surveyQuestions.filter(
		(q) =>
			q.audience === "ALL" ||
			q.audience ===
				(accountType === "exhibitor" ? "EXHIBITORS" : "PARTICIPANTS"),
	);

	const defaultSurveyAnswers: Record<string, string> = {};
	for (const q of surveyQuestions) {
		defaultSurveyAnswers[q.id] = q.type === "CHECKBOX" ? "false" : "";
	}

	const form = useAppForm({
		defaultValues: {
			email,
			password: "",
			confirmPassword: "",
			title: "",
			firstName: "",
			lastName: "",
			affiliationId: "",
			affiliationName: "",
			...EMPTY_BILLING_FIELDS,
			needInvoice: billingConfig.invoiceRequired,
			country: detectedCountry,
			surveyAnswers: defaultSurveyAnswers,
			contactConsent: false,
			acceptTerms: !tosContent,
		},
		validators: {
			onSubmit: applyBillingConfig(registerSchema, billingConfig),
		},
		onSubmit: async ({ value }) => {
			const registration: RegistrationExtras = {
				acceptTerms: value.acceptTerms,
				accountType,
				invitationToken,
				emailToken,
				surveyAnswers: visibleQuestions.map((q) => ({
					questionId: q.id,
					value: value.surveyAnswers[q.id] ?? "",
				})),
			};
			// SAFETY: every key below except email/password/name is a better-auth
			// additionalField or read by registration-gate.ts.
			const result = await signUp.email({
				email: value.email,
				password: value.password,
				name: value.lastName,
				firstName: value.firstName,
				title: value.title || undefined,
				affiliationId: value.affiliationId || undefined,
				needInvoice: invoiceNeeded(value.needInvoice, billingConfig),
				contactConsent: value.contactConsent,
				...submittedBillingValues(value, billingConfig),
				country: value.country || undefined,
				...registration,
			} as Parameters<typeof signUp.email>[0]);

			if (result.error) {
				passwordRejected.current =
					result.error.code?.startsWith("PASSWORD_") ?? false;
				toast.error(result.error.message ?? "Registration failed");
				return;
			}

			const roleGranted = invitationToken
				? await redeemInvitation(effects, invitationToken)
				: false;
			await finishRegistration(accountType, effects, navigate, roleGranted);
		},
	});

	const organizationPrefilled = useRef(false);
	const prefillOrganizationOnce = () => {
		if (organizationPrefilled.current) return;
		organizationPrefilled.current = true;
		const { billingOrganization } = fillEmptyActiveFields(
			{ billingOrganization: form.getFieldValue("billingOrganization") },
			billingConfig,
			{ billingOrganization: form.getFieldValue("affiliationName") },
		);
		if (billingOrganization) {
			form.setFieldValue("billingOrganization", billingOrganization);
		}
	};
	const validateStep = async (step: number): Promise<boolean> => {
		// SAFETY: the template literals already have that form; TS widens them to string.
		const surveyFields =
			step === 3
				? visibleQuestions.flatMap((q) =>
						q.isRequired
							? [`surveyAnswers.${q.id}` as `surveyAnswers.${string}`]
							: [],
					)
				: [];
		const fields = [...(lookup(STEP_FIELDS, step) ?? []), ...surveyFields];
		const results = await Promise.all(
			fields.map((field) => form.validateField(field, "change")),
		);
		const ok = results.every((errors) => errors.length === 0);
		if (ok && step === 1) prefillOrganizationOnce();
		if (!ok) {
			for (const field of fields) {
				form.setFieldMeta(field, (prev) => ({ ...prev, isBlurred: true }));
			}
		}
		return ok;
	};

	const { currentStep, next, prev, goTo, isFirst, isLast } = useMultiStep({
		totalSteps: 3,
		validateStep,
	});

	const handleSubmit = async () => {
		const isValid = await validateStep(3);
		if (isValid) {
			passwordRejected.current = false;
			await form.handleSubmit();
			if (passwordRejected.current) goTo(1);
		}
	};

	return {
		form,
		visibleQuestions,
		accountType,
		setAccountType,
		tosOpen,
		setTosOpen,
		currentStep,
		next,
		prev,
		isFirst,
		isLast,
		handleSubmit,
	};
}

export type RegisterFormApi = ReturnType<typeof useRegisterForm>["form"];
