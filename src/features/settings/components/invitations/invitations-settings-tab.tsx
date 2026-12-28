import { IconClock } from "@tabler/icons-react";
import {
	adminSettingQueryOptions,
	setSettingFn,
} from "@/features/settings/api/settings";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { useSettingsSave } from "@/features/settings/components/use-settings-save";
import {
	type InvitationSettingsFormValues,
	invitationSettingsFormSchema,
} from "@/features/settings/validations";
import { Form } from "@/shared/components/composable/form";
import { useAppForm } from "@/shared/hooks/use-app-form";

interface InvitationsSettingsTabProps {
	initialValidityHours: number;
}

export function InvitationsSettingsTab({
	initialValidityHours,
}: InvitationsSettingsTabProps) {
	const save = useSettingsSave([
		adminSettingQueryOptions("INVITATION_VALIDITY_HOURS").queryKey,
	]);

	const defaultValues: InvitationSettingsFormValues = {
		validityHours: String(initialValidityHours),
	};

	const form = useAppForm({
		defaultValues,
		validators: {
			onChange: invitationSettingsFormSchema,
			onSubmit: invitationSettingsFormSchema,
		},
		onSubmit: async ({ value }) => {
			const parsed = invitationSettingsFormSchema.parse(value);
			await save(
				() =>
					setSettingFn({
						data: {
							key: "INVITATION_VALIDITY_HOURS",
							value: parsed.validityHours,
						},
					}),
				"Invitation settings saved",
			);
		},
	});

	return (
		<SettingsSection
			description="Configure invitation expiration"
			icon={IconClock}
			title="Invitation Settings"
		>
			<Form
				className="space-y-3"
				onSubmit={() => {
					void form.handleSubmit();
				}}
			>
				<div className="max-w-[200px]">
					<form.AppField name="validityHours">
						{(field) => (
							<field.InputField
								description="How long invitation links remain valid after being sent."
								label="Invitation validity (hours)"
								type="number"
							/>
						)}
					</form.AppField>
				</div>
				<div className="flex justify-end">
					<form.AppForm>
						<form.SubmitButton label="Save" />
					</form.AppForm>
				</div>
			</Form>
		</SettingsSection>
	);
}
