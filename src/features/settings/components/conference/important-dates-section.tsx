import { IconCalendar } from "@tabler/icons-react";
import { useSelector } from "@tanstack/react-store";
import type { ConferenceSettings } from "@/features/settings/api/settings";
import { SettingsSaveButton } from "@/features/settings/components/settings-save-button";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { Form } from "@/shared/components/composable/form";
import { useConferenceDatesForm } from "./use-conference-settings";

interface ImportantDatesSectionProps {
	initialData: ConferenceSettings;
}

export function ImportantDatesSection({
	initialData,
}: ImportantDatesSectionProps) {
	const form = useConferenceDatesForm(initialData);
	const isSubmitting = useSelector(form.store, (s) => s.isSubmitting);

	return (
		<SettingsSection
			delay={100}
			description="Conference, submission and review deadlines"
			icon={IconCalendar}
			title="Important Dates"
		>
			<Form onSubmit={() => void form.handleSubmit()}>
				<div className="grid gap-4 sm:grid-cols-2">
					<form.AppField name="conferenceStartDate">
						{(field) => (
							<field.InputField
								description="First day of the conference"
								label="Conference Start"
								type="date"
							/>
						)}
					</form.AppField>
					<form.AppField name="conferenceEndDate">
						{(field) => (
							<field.InputField
								description="Last day of the conference"
								label="Conference End"
								type="date"
							/>
						)}
					</form.AppField>
					<form.AppField name="submissionDeadline">
						{(field) => (
							<field.InputField
								description="After this date the system automatically stops accepting new submissions. Leave empty for no limit."
								label="Submission Deadline"
								type="date"
							/>
						)}
					</form.AppField>
					<form.AppField name="registrationDeadline">
						{(field) => (
							<field.InputField
								description="After this date public registration is blocked. Invitation-based registration still works. Leave empty for no limit."
								label="Registration Deadline"
								type="date"
							/>
						)}
					</form.AppField>
					<form.AppField name="submissionsLocked">
						{(field) => (
							<field.SwitchField
								className="border-border/50 rounded-lg border p-3 sm:col-span-2"
								description="Immediately block all new submissions, regardless of the deadline"
								label="Close submissions"
								switchPosition="end"
							/>
						)}
					</form.AppField>
					<form.AppField name="registrationLocked">
						{(field) => (
							<field.SwitchField
								className="border-border/50 rounded-lg border p-3 sm:col-span-2"
								description="Immediately block public registration, regardless of the deadline. Invited users can still register."
								label="Close registration"
								switchPosition="end"
							/>
						)}
					</form.AppField>
				</div>
				<SettingsSaveButton
					isSaving={isSubmitting}
					testId="save-important-dates"
				/>
			</Form>
		</SettingsSection>
	);
}
