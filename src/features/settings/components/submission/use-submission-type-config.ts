import { useMemo } from "react";
import {
	submissionTypesConfigQueryOptions,
	updateSubmissionTypeConfigFn,
} from "@/features/settings/api/settings";
import { useSettingsSave } from "@/features/settings/components/use-settings-save";
import type {
	SubmissionTypeConfig,
	SubmissionTypeKey,
} from "@/features/settings/types";
import { SUBMISSION_TYPE_DISPLAY_NAMES } from "@/features/settings/types";
import {
	type SubmissionTypeFormValues,
	submissionTypeFormSchema,
} from "@/features/settings/validations";
import { useAppForm } from "@/shared/hooks/use-app-form";

interface UseSubmissionTypeConfigArgs {
	typeKey: SubmissionTypeKey;
	config: SubmissionTypeConfig;
}

function toFormValues(config: SubmissionTypeConfig): SubmissionTypeFormValues {
	return {
		...config,
		maxFileSizeMb: String(config.maxFileSizeMb),
		maxSubmissionsPerUser: String(config.maxSubmissionsPerUser),
		requiredReviewers: String(config.requiredReviewers),
		reviewDeadlineDays: String(config.reviewDeadlineDays),
	};
}

export function useSubmissionTypeConfig({
	typeKey,
	config,
}: UseSubmissionTypeConfigArgs) {
	const save = useSettingsSave([submissionTypesConfigQueryOptions().queryKey]);
	const displayName = SUBMISSION_TYPE_DISPLAY_NAMES[typeKey];
	const schema = useMemo(() => submissionTypeFormSchema(typeKey), [typeKey]);

	const form = useAppForm({
		defaultValues: toFormValues(config),
		validators: { onChange: schema, onSubmit: schema },
		onSubmit: async ({ value }) => {
			await save(
				() =>
					updateSubmissionTypeConfigFn({
						data: { type: typeKey, config: schema.parse(value) },
					}),
				`"${displayName}" settings saved`,
			);
		},
	});

	return { form, displayName };
}

export type SubmissionTypeFormApi = ReturnType<
	typeof useSubmissionTypeConfig
>["form"];
