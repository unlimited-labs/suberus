import type { SubmissionLimits } from "@/features/settings/types";
import type { SubmissionFormData } from "./submission-form-types";

export interface SubmissionProgress {
	hasType: boolean;
	hasContent: boolean;
	hasAuthors: boolean;
	hasKeywords: boolean;
}

export function computeSubmissionProgress(
	values: SubmissionFormData,
	settings: SubmissionLimits,
	isFileFormat: boolean,
): SubmissionProgress {
	const hasType = !!values.type;
	const hasContent = isFileFormat
		? values.file !== null
		: values.title.length >= settings.minTitleLength &&
			values.content.length >= settings.minAbstractLength;
	const hasAuthors =
		values.authors.length > 0 &&
		values.authors.every(
			(a) => !!a.firstName && !!a.lastName && !!a.email && !!a.affiliationName,
		);
	const hasKeywords =
		!settings.enableKeywords || values.keywords.length >= settings.minKeywords;
	return { hasType, hasContent, hasAuthors, hasKeywords };
}
