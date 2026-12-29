import { IconInfoCircle, IconMail } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { requestRegistrationLinkFn } from "@/features/auth/api/auth";
import { AuthCard } from "@/features/auth/components/auth-card";
import { MailSentCard } from "@/features/auth/components/mail-sent-card";
import { registerEmailSchema } from "@/features/auth/register-validations";
import { Form } from "@/shared/components/composable/form";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { Alert, AlertDescription } from "@/shared/ui/alert";

const INTRO =
	"To register, enter your e-mail. We'll send you a link to the form.";

export function RequestLinkForm({ linkInvalid }: { linkInvalid: boolean }) {
	const [sentTo, setSentTo] = useState("");

	const form = useAppForm({
		defaultValues: { email: "" },
		validators: { onSubmit: registerEmailSchema },
		onSubmit: async ({ value }) => {
			try {
				await requestRegistrationLinkFn({ data: value });
				setSentTo(value.email);
			} catch (error) {
				toast.error(
					error instanceof Error ? error.message : "Could not send the e-mail",
				);
			}
		},
	});

	if (sentTo) {
		return (
			<MailSentCard onRetry={() => setSentTo("")}>
				We've sent a message to
				<span className="text-foreground block font-medium wrap-break-word">
					{sentTo}
				</span>
				Open the link in it to continue.
			</MailSentCard>
		);
	}

	return (
		<AuthCard
			mobileHeaderExtra={
				<p className="text-muted-foreground text-sm">{INTRO}</p>
			}
			subtitle={INTRO}
			title="Registration"
		>
			<Form
				className="flex flex-1 flex-col"
				onSubmit={() => {
					void form.handleSubmit();
				}}
			>
				<div className="flex-1 space-y-3">
					{linkInvalid && (
						<Alert data-testid="registration-link-invalid">
							<IconInfoCircle className="size-4" />
							<AlertDescription>
								This registration link is invalid or has expired. Enter your
								e-mail to get a new one.
							</AlertDescription>
						</Alert>
					)}
					<form.AppField name="email">
						{(field) => (
							<field.IconInputField
								autoComplete="email"
								icon={<IconMail className="size-4" />}
								label="E-mail *"
								required
								type="email"
							/>
						)}
					</form.AppField>
				</div>

				<div className="mt-4">
					<form.AppForm>
						<form.SubmitButton
							className="h-9 w-full"
							label="Send registration link"
							submittingLabel="Sending..."
						/>
					</form.AppForm>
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
		</AuthCard>
	);
}
