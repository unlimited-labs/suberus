import type { SubmissionTypeKey } from "@/features/settings/types";
import { ScoringCriteriaSection } from "./scoring-criteria-section";
import type { SubmissionTypeFormApi } from "./use-submission-type-config";

interface TypeScoringSectionProps {
	typeKey: SubmissionTypeKey;
	form: SubmissionTypeFormApi;
}

export function TypeScoringSection({ typeKey, form }: TypeScoringSectionProps) {
	return (
		<div className="space-y-4">
			<form.AppField name="enableScoring">
				{(field) => (
					<field.SwitchField
						description="Reviewers score based on criteria"
						id={`${typeKey}-${field.name}`}
						label="Enable scoring"
						switchPosition="end"
					/>
				)}
			</form.AppField>
			<form.Subscribe selector={(s) => s.values.enableScoring}>
				{(enabled) => (enabled ? <ScoringCriteriaSection form={form} /> : null)}
			</form.Subscribe>
		</div>
	);
}
