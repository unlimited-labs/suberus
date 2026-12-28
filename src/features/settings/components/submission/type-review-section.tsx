import type { SubmissionTypeKey } from "@/features/settings/types";
import type { SubmissionTypeFormApi } from "./use-submission-type-config";

const REVIEW_MODES = [
	{ value: "OPEN", label: "Open" },
	{ value: "SINGLE_BLIND", label: "Single-blind" },
	{ value: "DOUBLE_BLIND", label: "Double-blind" },
];

interface TypeReviewSectionProps {
	typeKey: SubmissionTypeKey;
	form: SubmissionTypeFormApi;
}

export function TypeReviewSection({ typeKey, form }: TypeReviewSectionProps) {
	return (
		<>
			<form.AppField name="requiredReviewers">
				{(field) => (
					<field.InputField
						id={`${typeKey}-${field.name}`}
						label="Required reviewers"
						max={10}
						min={1}
						type="number"
					/>
				)}
			</form.AppField>

			<div className="grid gap-4 sm:grid-cols-2">
				<form.AppField name="reviewMode">
					{(field) => (
						<field.SelectField
							id={`${typeKey}-${field.name}`}
							label="Review mode"
							options={REVIEW_MODES}
						/>
					)}
				</form.AppField>
				<form.AppField name="reviewDeadlineDays">
					{(field) => (
						<field.InputField
							id={`${typeKey}-${field.name}`}
							label="Review deadline (days)"
							max={90}
							min={1}
							type="number"
						/>
					)}
				</form.AppField>
			</div>

			<form.AppField name="requiresEditorDecision">
				{(field) => (
					<field.SwitchField
						description="Editor makes the final accept/reject decision. When off, the reviewer's recommendation is applied automatically."
						id={`${typeKey}-${field.name}`}
						label="Requires editor decision"
						switchPosition="end"
					/>
				)}
			</form.AppField>
		</>
	);
}
