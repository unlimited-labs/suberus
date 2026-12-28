import type { SubmissionTypeKey } from "@/features/settings/types";
import type { SubmissionTypeFormApi } from "./use-submission-type-config";

interface TypeGeneralSectionProps {
	typeKey: SubmissionTypeKey;
	form: SubmissionTypeFormApi;
}

export function TypeGeneralSection({ typeKey, form }: TypeGeneralSectionProps) {
	return (
		<>
			<form.AppField name="isActive">
				{(field) => (
					<field.SwitchField
						description="Type available for selection when submitting"
						id={`${typeKey}-${field.name}`}
						label="Active"
						switchPosition="end"
					/>
				)}
			</form.AppField>

			<form.AppField name="includeInPlanner">
				{(field) => (
					<field.SwitchField
						description="Accepted submissions of this type appear in the program planner"
						id={`${typeKey}-${field.name}`}
						label="Include in program planner"
						switchPosition="end"
						testId="settings-include-in-planner"
					/>
				)}
			</form.AppField>

			{typeKey !== "SUBMISSION_TYPE_EXHIBITOR" && (
				<form.AppField name="maxSubmissionsPerUser">
					{(field) => (
						<field.InputField
							description="0 = unlimited. Counts only submissions a user owns (co-authorship doesn't count); drafts, withdrawn and rejected don't count."
							id={`${typeKey}-${field.name}`}
							label="Max submissions per user"
							max={1000}
							min={0}
							testId="settings-max-submissions-per-user"
							type="number"
						/>
					)}
				</form.AppField>
			)}
		</>
	);
}
