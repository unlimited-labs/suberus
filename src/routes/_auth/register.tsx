import { IconArrowLeft, IconArrowRight, IconLock } from "@tabler/icons-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { getConfirmedEmailFn } from "@/features/auth/api/auth";
import { AuthCard } from "@/features/auth/components/auth-card";
import { RegisterStep1 } from "@/features/auth/components/register/register-step-1";
import { RegisterStep2 } from "@/features/auth/components/register/register-step-2";
import { RegisterStep3 } from "@/features/auth/components/register/register-step-3";
import { RequestLinkForm } from "@/features/auth/components/register/request-link-form";
import { TosModal } from "@/features/auth/components/tos-modal";
import { useRegisterForm } from "@/features/auth/hooks/use-register-form";
import {
	becomeExhibitorFn,
	exhibitorSignupAvailableFn,
} from "@/features/exhibitors/api/exhibitors";
import {
	consumeInvitationFn,
	validateInvitationTokenFn,
} from "@/features/invitations/api/invitations";
import {
	getBillingDetailsConfigFn,
	getRegistrationStatusFn,
} from "@/features/settings/api/settings";
import {
	getSurveyQuestionsForRegistrationFn,
	getTosContentForRegistrationFn,
} from "@/features/survey/api/survey";
import { Form } from "@/shared/components/composable/form";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

const searchSchema = z.object({
	token: z.string().optional(),
	emailToken: z.string().optional(),
});

export const Route = createFileRoute("/_auth/register")({
	staticData: { title: "Registration" },
	validateSearch: searchSchema,
	loaderDeps: ({ search }) => ({
		token: search.token,
		emailToken: search.emailToken,
	}),
	loader: async ({ deps }) => {
		const [
			surveyQuestions,
			tosContent,
			registrationStatus,
			exhibitorSignupAvailable,
			billingConfig,
		] = await Promise.all([
			getSurveyQuestionsForRegistrationFn(),
			getTosContentForRegistrationFn(),
			getRegistrationStatusFn(),
			exhibitorSignupAvailableFn(),
			getBillingDetailsConfigFn(),
		]);

		let invitation: { email: string; role: string } | null = null;
		if (deps.token) {
			invitation = await validateInvitationTokenFn({
				data: { token: deps.token },
			});
		}

		const email =
			invitation?.email ??
			(deps.emailToken
				? await getConfirmedEmailFn({ data: { emailToken: deps.emailToken } })
				: null);

		const registrationClosed = registrationStatus.closed && !invitation;

		return {
			surveyQuestions,
			tosContent,
			invitation,
			email,
			token: deps.token,
			emailToken: deps.emailToken,
			registrationClosed,
			exhibitorSignupAvailable,
			contactConsentEnabled: registrationStatus.contactConsentEnabled,
			billingConfig,
		};
	},
	component: RegisterPage,
});

const STEPS = [
	{ id: 1, title: "Author Information" },
	{ id: 2, title: "Invoice Information" },
	{ id: 3, title: "Survey" },
] as const;

function RegistrationClosedPage() {
	return (
		<AuthCard title="Registration Closed">
			<div className="space-y-4 py-4 text-center">
				<IconLock className="text-muted-foreground/50 mx-auto size-12" />
				<p className="text-muted-foreground">
					Registration is currently closed.
				</p>
				<p className="text-muted-foreground text-sm">
					If you already have an account, you can{" "}
					<Link
						className="text-primary-ink font-medium hover:underline"
						to="/login"
					>
						sign in
					</Link>
					.
				</p>
			</div>
		</AuthCard>
	);
}

function RegisterPage() {
	const { registrationClosed, email, emailToken, token } =
		Route.useLoaderData();

	if (registrationClosed) {
		return <RegistrationClosedPage />;
	}

	if (!email) {
		return <RequestLinkForm linkInvalid={Boolean(emailToken || token)} />;
	}

	return <RegisterForm email={email} />;
}

function RegisterForm({ email }: { email: string }) {
	const {
		surveyQuestions,
		tosContent,
		invitation,
		token,
		emailToken,
		exhibitorSignupAvailable,
		contactConsentEnabled,
		billingConfig,
	} = Route.useLoaderData();
	const {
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
	} = useRegisterForm({
		surveyQuestions,
		tosContent,
		email,
		invitationToken: token,
		emailToken,
		billingConfig,
		effects: {
			consumeInvitation: (t) => consumeInvitationFn({ data: { token: t } }),
			becomeExhibitor: () => becomeExhibitorFn(),
		},
	});

	return (
		<AuthCard
			currentStep={currentStep}
			mobileHeaderExtra={
				<p className="text-muted-foreground text-sm">
					Step {currentStep} of 3: {STEPS[currentStep - 1].title}
				</p>
			}
			steps={STEPS}
			title="Registration"
			wide
		>
			<div className="mb-4 flex gap-2 lg:hidden">
				{STEPS.map((step) => (
					<div
						className={cn(
							"h-1.5 flex-1 rounded-full transition-colors",
							step.id <= currentStep ? "bg-primary" : "bg-muted",
						)}
						key={step.id}
					/>
				))}
			</div>

			<Form
				className="flex flex-1 flex-col"
				onSubmit={() => {
					void (isLast ? handleSubmit() : next());
				}}
			>
				<div className="flex-1 space-y-3">
					{currentStep === 1 && (
						<RegisterStep1
							accountType={accountType}
							exhibitorSignupAvailable={exhibitorSignupAvailable}
							form={form}
							invitation={invitation}
							onAccountTypeChange={setAccountType}
						/>
					)}

					{currentStep === 2 && (
						<RegisterStep2 billingConfig={billingConfig} form={form} />
					)}

					{currentStep === 3 && (
						<RegisterStep3
							contactConsentEnabled={contactConsentEnabled}
							form={form}
							onOpenTos={() => setTosOpen(true)}
							surveyQuestions={visibleQuestions}
							tosContent={tosContent}
						/>
					)}
				</div>

				<div className="mt-4 flex gap-2">
					{!isFirst && (
						<Button
							className="h-9 flex-1"
							onClick={prev}
							type="button"
							variant="outline"
						>
							<IconArrowLeft className="mr-2 size-4" />
							Back
						</Button>
					)}

					{!isLast ? (
						<Button className="h-9 flex-1" type="submit">
							Continue
							<IconArrowRight className="ml-2 size-4" />
						</Button>
					) : (
						<form.Subscribe selector={(s) => s.isSubmitting}>
							{(isSubmitting) => (
								<Button
									className="h-9 flex-1"
									disabled={isSubmitting}
									type="submit"
								>
									{isSubmitting ? "Creating account..." : "Create account"}
								</Button>
							)}
						</form.Subscribe>
					)}
				</div>
			</Form>

			<p className="text-muted-foreground mt-3 text-center text-sm">
				Already have an account?{" "}
				<Link
					className="text-primary-ink font-medium hover:underline"
					to="/login"
				>
					Sign in
				</Link>
			</p>

			{tosContent && (
				<TosModal
					content={tosContent}
					onOpenChange={setTosOpen}
					open={tosOpen}
				/>
			)}
		</AuthCard>
	);
}
