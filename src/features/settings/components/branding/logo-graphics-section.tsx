import { IconPhoto } from "@tabler/icons-react";
import { useSelector } from "@tanstack/react-store";
import type { BrandingSettings } from "@/features/settings/api/settings";
import { SettingsSaveButton } from "@/features/settings/components/settings-save-button";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { Form } from "@/shared/components/composable/form";
import { ImageUploadControl } from "./image-upload-control";
import {
	MAX_BG_SIZE_MB,
	useLogoGraphicsSection,
} from "./use-branding-settings";

interface LogoGraphicsSectionProps {
	initialData: BrandingSettings;
}

export function LogoGraphicsSection({ initialData }: LogoGraphicsSectionProps) {
	const { form, logoUploadUrl, faviconUploadUrl, logo, favicon } =
		useLogoGraphicsSection(initialData);
	const isSubmitting = useSelector(form.store, (s) => s.isSubmitting);
	const values = useSelector(form.store, (s) => s.values);

	const logoPreview = logoUploadUrl || values.logoUrl;
	const faviconPreview = faviconUploadUrl || values.faviconUrl;

	return (
		<SettingsSection
			description="Conference logo and favicon"
			icon={IconPhoto}
			title="Logo & Graphics"
		>
			<Form onSubmit={() => void form.handleSubmit()}>
				<div className="space-y-4">
					<div className="space-y-2">
						<form.AppField name="logoUrl">
							{(field) => (
								<field.InputField label="Logo URL" placeholder="https://" />
							)}
						</form.AppField>
						{logoPreview && (
							<div
								className="border-border/50 bg-muted/30 mt-2 rounded-lg border p-4"
								data-testid="logo-preview"
							>
								<img
									alt="Logo preview"
									className="max-h-16 object-contain"
									onError={(e) => {
										e.currentTarget.style.display = "none";
									}}
									src={logoPreview}
								/>
							</div>
						)}
						<ImageUploadControl
							ariaLabel="Upload logo"
							hasImage={Boolean(logoUploadUrl)}
							testIdPrefix="logo"
							upload={logo}
						/>
					</div>
					<div className="space-y-2">
						<form.AppField name="faviconUrl">
							{(field) => (
								<field.InputField label="Favicon URL" placeholder="https://" />
							)}
						</form.AppField>
						{faviconPreview && (
							<div
								className="border-border/50 bg-muted/30 mt-2 rounded-lg border p-4"
								data-testid="favicon-preview"
							>
								<img
									alt="Favicon preview"
									className="max-h-12 object-contain"
									onError={(e) => {
										e.currentTarget.style.display = "none";
									}}
									src={faviconPreview}
								/>
							</div>
						)}
						<ImageUploadControl
							ariaLabel="Upload favicon"
							hasImage={Boolean(faviconUploadUrl)}
							testIdPrefix="favicon"
							upload={favicon}
						/>
					</div>
					<p className="text-muted-foreground text-xs">
						Upload accepted formats: JPG, PNG, WebP. Max size: {MAX_BG_SIZE_MB}
						MB. An uploaded file takes precedence over the URL.
					</p>
					<form.AppField name="logoDarkInvert">
						{(field) => (
							<field.CheckboxField
								label="Invert logo in dark mode"
								labelClassName="cursor-pointer"
							/>
						)}
					</form.AppField>
				</div>
				<SettingsSaveButton
					isSaving={isSubmitting}
					testId="save-logo-graphics"
				/>
			</Form>
		</SettingsSection>
	);
}
