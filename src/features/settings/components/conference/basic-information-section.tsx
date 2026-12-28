import { IconBuilding, IconMail, IconWorld } from "@tabler/icons-react";
import { useSelector } from "@tanstack/react-store";
import type { ConferenceSettings } from "@/features/settings/api/settings";
import { SettingsSaveButton } from "@/features/settings/components/settings-save-button";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { Form } from "@/shared/components/composable/form";
import { useConferenceBasicForm } from "./use-conference-settings";

const CURRENCIES = ["EUR", "USD", "PLN"].map((c) => ({ value: c, label: c }));

interface BasicInformationSectionProps {
	initialData: ConferenceSettings;
}

export function BasicInformationSection({
	initialData,
}: BasicInformationSectionProps) {
	const form = useConferenceBasicForm(initialData);
	const isSubmitting = useSelector(form.store, (s) => s.isSubmitting);

	return (
		<SettingsSection
			description="Conference name, location and contact details"
			icon={IconBuilding}
			title="Basic Information"
		>
			<Form onSubmit={() => void form.handleSubmit()}>
				<div className="grid gap-4 sm:grid-cols-2">
					<div className="sm:col-span-2">
						<form.AppField name="name">
							{(field) => (
								<field.InputField
									label="Conference Name"
									placeholder="e.g. ICSE 2026"
								/>
							)}
						</form.AppField>
					</div>
					<div className="sm:col-span-2">
						<form.AppField name="subtitle">
							{(field) => (
								<field.InputField
									label="Conference Subtitle (optional)"
									placeholder="e.g. International Conference on Computer Methods in Materials Technology"
								/>
							)}
						</form.AppField>
					</div>
					<form.AppField name="location">
						{(field) => (
							<field.InputField
								label="Location"
								placeholder="e.g. Krakow, Poland"
							/>
						)}
					</form.AppField>
					<form.AppField name="website">
						{(field) => (
							<field.IconInputField
								icon={<IconWorld className="size-4" />}
								label="Website"
								placeholder="https://..."
								type="url"
							/>
						)}
					</form.AppField>
					<div className="sm:col-span-2">
						<form.AppField name="contactEmail">
							{(field) => (
								<field.IconInputField
									icon={<IconMail className="size-4" />}
									label="Contact Email"
									placeholder="contact@conference.com"
									type="email"
								/>
							)}
						</form.AppField>
					</div>
					<form.AppField name="currency">
						{(field) => (
							<field.SelectField label="Currency" options={CURRENCIES} />
						)}
					</form.AppField>
				</div>
				<SettingsSaveButton
					isSaving={isSubmitting}
					testId="save-basic-information"
				/>
			</Form>
		</SettingsSection>
	);
}
