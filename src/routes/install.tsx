import {
	IconBuilding,
	IconMail,
	IconSettings,
	IconUser,
} from "@tabler/icons-react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AuthLayout } from "@/features/auth/components/auth-layout";
import {
	checkInstallLinkFn,
	checkInstallStatusFn,
	performInstallFn,
} from "@/features/install/api/install";
import { installSchema } from "@/features/install/validations";
import { Form } from "@/shared/components/composable/form";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { getErrorMessage } from "@/shared/lib/error-message";

export const Route = createFileRoute("/install")({
	staticData: { title: "Install" },
	validateSearch: z.object({ token: z.string().optional() }),
	beforeLoad: async ({ search: { token } }) => {
		const { installed } = await checkInstallStatusFn();
		if (installed) {
			throw redirect({ to: "/login" });
		}
		if (!token) return { installToken: null };
		const { valid } = await checkInstallLinkFn({ data: { token } });
		return { installToken: valid ? token : null };
	},
	component: InstallPage,
});

function InstallPage() {
	const { installToken } = Route.useRouteContext();
	return installToken ? (
		<InstallForm token={installToken} />
	) : (
		<InstallCard description="This page opens only from the setup link">
			<p className="text-sm">
				The link is in the application log, in the line starting with{" "}
				<code>[install]</code>. It is valid for 24 hours; restart the
				application to get a new one.
			</p>
		</InstallCard>
	);
}

function InstallCard({
	description,
	children,
}: {
	description: string;
	children: ReactNode;
}) {
	return (
		<AuthLayout logoDarkInvert logoUrl="">
			<div className="bg-card mx-auto flex w-full max-w-lg overflow-hidden rounded-2xl shadow-2xl">
				<div className="bg-card text-foreground flex flex-1 flex-col p-5 sm:p-6 lg:p-8">
					<div className="mb-5">
						<div className="mb-1 flex items-center gap-2">
							<IconSettings className="text-primary-ink size-5" />
							<h1 className="text-xl font-semibold tracking-tight">
								Setup Suberus
							</h1>
						</div>
						<p className="text-muted-foreground text-sm">{description}</p>
					</div>
					{children}
				</div>
			</div>
		</AuthLayout>
	);
}

function InstallForm({ token }: { token: string }) {
	const navigate = useNavigate();

	const form = useAppForm({
		defaultValues: {
			conferenceName: "",
			email: "",
			password: "",
			confirmPassword: "",
			firstName: "",
			lastName: "",
			affiliation: "",
			timezone: "",
		},
		validators: {
			onChange: installSchema,
			onSubmit: installSchema,
		},
		onSubmit: async ({ value }) => {
			const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
			try {
				await performInstallFn({ data: { ...value, timezone, token } });
			} catch (error) {
				toast.error(getErrorMessage(error, "Setup failed"));
				return;
			}
			toast.success("Setup complete! You can now sign in.");
			navigate({ to: "/login" });
		},
	});

	return (
		<InstallCard description="Configure your conference management system">
			<Form
				className="flex flex-1 flex-col"
				onSubmit={() => {
					void form.handleSubmit();
				}}
			>
				<div className="flex-1 space-y-3">
					<form.AppField name="conferenceName">
						{(field) => (
							<field.IconInputField
								icon={<IconBuilding className="size-4" />}
								label="Conference Name"
							/>
						)}
					</form.AppField>

					<div className="relative py-1">
						<div className="absolute inset-0 flex items-center">
							<span className="w-full border-t" />
						</div>
						<div className="relative flex justify-center text-xs uppercase">
							<span className="bg-card text-muted-foreground px-2">
								Admin Account
							</span>
						</div>
					</div>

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

					<form.AppField name="password">
						{(field) => (
							<field.PasswordField
								autoComplete="new-password"
								label="Password"
							/>
						)}
					</form.AppField>

					<form.AppField name="confirmPassword">
						{(field) => (
							<field.PasswordField
								autoComplete="new-password"
								label="Confirm Password"
							/>
						)}
					</form.AppField>

					<form.AppField name="firstName">
						{(field) => (
							<field.IconInputField
								autoComplete="given-name"
								icon={<IconUser className="size-4" />}
								label="First Name"
							/>
						)}
					</form.AppField>

					<form.AppField name="lastName">
						{(field) => (
							<field.IconInputField
								autoComplete="family-name"
								icon={<IconUser className="size-4" />}
								label="Last Name"
							/>
						)}
					</form.AppField>

					<form.AppField name="affiliation">
						{(field) => (
							<field.IconInputField
								autoComplete="organization"
								icon={<IconBuilding className="size-4" />}
								label="Affiliation"
							/>
						)}
					</form.AppField>
				</div>

				<div className="mt-5">
					<form.AppForm>
						<form.SubmitButton
							className="h-9 w-full"
							label="Complete Setup"
							submittingLabel="Setting up..."
						/>
					</form.AppForm>
				</div>
			</Form>
		</InstallCard>
	);
}
