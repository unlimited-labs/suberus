import type { SubmissionTypeKey } from "@/features/settings/types";
import type { SubmissionTypeFormApi } from "./use-submission-type-config";

interface TypeFeatureTogglesSectionProps {
	typeKey: SubmissionTypeKey;
	form: SubmissionTypeFormApi;
}

export function TypeFeatureTogglesSection({
	typeKey,
	form,
}: TypeFeatureTogglesSectionProps) {
	return (
		<>
			<form.AppField name="enableConfidenceLevel">
				{(field) => (
					<field.SwitchField
						description="Reviewers rate their confidence (1-5) when submitting a review"
						id={`${typeKey}-${field.name}`}
						label="Enable confidence level"
						switchPosition="end"
					/>
				)}
			</form.AppField>

			<form.AppField name="enableReviewAttachment">
				{(field) => (
					<field.SwitchField
						description="Reviewers can upload a PDF/DOCX file with their review"
						id={`${typeKey}-${field.name}`}
						label="Enable review attachment"
						switchPosition="end"
					/>
				)}
			</form.AppField>

			<form.AppField name="enableAcknowledgment">
				{(field) => (
					<field.SwitchField
						description="Authors get an optional acknowledgment field, auto-filled from an uploaded DOCX when a matching section is found"
						id={`${typeKey}-${field.name}`}
						label="Enable acknowledgment"
						switchPosition="end"
					/>
				)}
			</form.AppField>

			{typeKey === "SUBMISSION_TYPE_ORAL_PRESENTATION" && (
				<form.AppField name="enableTrackSelection">
					{(field) => (
						<field.SwitchField
							description="Authors can select preferred track when submitting"
							id={`${typeKey}-${field.name}`}
							label="Enable track selection"
							switchPosition="end"
						/>
					)}
				</form.AppField>
			)}
		</>
	);
}
