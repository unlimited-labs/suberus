import { IconArrowLeft, IconMail } from "@tabler/icons-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AuthCard } from "@/features/auth/components/auth-card";
import { MailSentCard } from "@/features/auth/components/mail-sent-card";
import { forgotPasswordSchema } from "@/features/auth/validations";
import { Form } from "@/shared/components/composable/form";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { forgetPassword } from "@/shared/lib/auth-client";

export const Route = createFileRoute("/_auth/forgot-password")({
	staticData: { title: "Forgot password" },
	component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
	const [isSubmitted, setIsSubmitted] = useState(false);
	const [submittedEmail, setSubmittedEmail] = useState("");

	const form = useAppForm({
		defaultValues: {
			email: "",
		},
		validators: {
			onChange: forgotPasswordSchema,
			onSubmit: forgotPasswordSchema,
		},
		onSubmit: async ({ value }) => {
			const result = await forgetPassword({
				email: value.email,
				redirectTo: "/reset-password",
			});

			if (result.error) {
				toast.error(result.error.message ?? "Failed to send reset email");
				return;
			}

			setSubmittedEmail(value.email);
			setIsSubmitted(true);
		},
	});

	if (isSubmitted) {
		return (
			<MailSentCard onRetry={() => setIsSubmitted(false)}>
				If an account exists for{" "}
				<span className="text-foreground inline-block max-w-full font-medium wrap-break-word">
					{submittedEmail}
				</span>
				, we've sent a password reset link to it.
			</MailSentCard>
		);
	}

	return (
		<AuthCard
			subtitle="Enter your email and we'll send you a reset link"
			title="Forgot password?"
		>
			<Form
				className="flex flex-1 flex-col"
				onSubmit={() => {
					void form.handleSubmit();
				}}
			>
				<div className="flex-1 space-y-3">
					<form.AppField name="email">
						{(field) => (
							<field.IconInputField
								autoComplete="email"
								icon={<IconMail className="size-4" />}
								label="E-mail"
								type="email"
							/>
						)}
					</form.AppField>
				</div>

				<div className="mt-4">
					<form.AppForm>
						<form.SubmitButton
							className="h-9 w-full"
							label="Send reset link"
							submittingLabel="Sending..."
						/>
					</form.AppForm>
				</div>
			</Form>

			<p className="mt-3 text-center">
				<Link
					className="text-muted-foreground hover:text-foreground inline-flex items-center gap-2 text-sm"
					to="/login"
				>
					<IconArrowLeft className="size-4" />
					Back to login
				</Link>
			</p>
		</AuthCard>
	);
}
