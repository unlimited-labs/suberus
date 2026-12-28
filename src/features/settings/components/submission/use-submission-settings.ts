import { useState } from "react";
import {
	type ExtractionSettings,
	extractionAdminSettingsQueryOptions,
	updateExtractionSettingsFn,
} from "@/features/extraction/api/extraction";
import {
	reviewGuidelinesQueryOptions,
	type SubmissionValidationSettings,
	submissionGuidelinesQueryOptions,
	submissionValidationQueryOptions,
	updateReviewGuidelinesFn,
	updateSubmissionGuidelinesFn,
	updateSubmissionValidationSettingsFn,
} from "@/features/settings/api/settings";
import { useSettingsSave } from "@/features/settings/components/use-settings-save";
import {
	type SubmissionValidationFormValues,
	submissionValidationFormSchema,
} from "@/features/settings/validations";
import { useAppForm } from "@/shared/hooks/use-app-form";

interface UseSubmissionSettingsArgs {
	initialData: SubmissionValidationSettings;
	initialSubmissionGuidelines: string;
	initialReviewGuidelines: string;
	initialExtraction: ExtractionSettings;
}

function toFormValues(
	data: SubmissionValidationSettings,
): SubmissionValidationFormValues {
	return {
		minTitleLength: String(data.minTitleLength),
		maxTitleLength: String(data.maxTitleLength),
		minAbstractLength: String(data.minAbstractLength),
		maxAbstractLength: String(data.maxAbstractLength),
		minKeywords: String(data.minKeywords),
		maxKeywords: String(data.maxKeywords),
		enableKeywords: data.enableKeywords,
	};
}

export function useSubmissionSettings({
	initialData,
	initialSubmissionGuidelines,
	initialReviewGuidelines,
	initialExtraction,
}: UseSubmissionSettingsArgs) {
	const save = useSettingsSave([
		submissionValidationQueryOptions().queryKey,
		submissionGuidelinesQueryOptions().queryKey,
		reviewGuidelinesQueryOptions().queryKey,
		extractionAdminSettingsQueryOptions().queryKey,
	]);
	const [submissionGuidelines, setSubmissionGuidelines] = useState(
		initialSubmissionGuidelines,
	);
	const [reviewGuidelines, setReviewGuidelines] = useState(
		initialReviewGuidelines,
	);
	const [extractionEnabled, setExtractionEnabled] = useState(
		initialExtraction.enabled,
	);
	const [extractionHeuristic, setExtractionHeuristic] = useState(
		initialExtraction.heuristic,
	);
	const [extractionAi, setExtractionAi] = useState(initialExtraction.ai);

	const form = useAppForm({
		defaultValues: toFormValues(initialData),
		validators: {
			onChange: submissionValidationFormSchema,
			onSubmit: submissionValidationFormSchema,
		},
		onSubmit: async ({ value }) => {
			const validation = submissionValidationFormSchema.parse(value);
			await save(
				() =>
					Promise.all([
						updateSubmissionValidationSettingsFn({ data: validation }),
						updateSubmissionGuidelinesFn({
							data: { value: submissionGuidelines },
						}),
						updateReviewGuidelinesFn({
							data: { value: reviewGuidelines },
						}),
						updateExtractionSettingsFn({
							data: {
								enabled: extractionEnabled,
								heuristic: extractionHeuristic,
								ai: extractionAi,
							},
						}),
					]),
				"Submission settings saved",
			);
		},
	});

	return {
		form,
		submissionGuidelines,
		setSubmissionGuidelines,
		reviewGuidelines,
		setReviewGuidelines,
		extractionEnabled,
		setExtractionEnabled,
		extractionHeuristic,
		setExtractionHeuristic,
		extractionAi,
		setExtractionAi,
	};
}

export type SubmissionSettingsFormApi = ReturnType<
	typeof useSubmissionSettings
>["form"];
