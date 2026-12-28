import { getSetting, getSettings } from "@/features/settings/server/settings";
import { SUBMISSION_TYPE_TO_KEY } from "@/features/settings/types";
import {
	createDynamicSubmissionSchema,
	DEFAULT_VALIDATION_LIMITS,
	type SubmissionCreateInput,
	type ValidationLimits,
} from "@/features/submissions/validations";
import type { SubmissionType } from "@/generated/prisma/enums";
import { logger } from "@/logger";

export interface SubmissionFailure {
	success: false;
	error: string;
	issues?: Array<{ path: string[]; message: string }>;
}

type SubmissionContent = Pick<
	SubmissionCreateInput,
	"title" | "content" | "acknowledgment" | "authors" | "keywords" | "trackId"
> & { type: SubmissionType };

export async function getValidationLimits(): Promise<ValidationLimits> {
	try {
		const settings = await getSettings([
			"MIN_TITLE_LENGTH",
			"MAX_TITLE_LENGTH",
			"MIN_ABSTRACT_LENGTH",
			"MAX_ABSTRACT_LENGTH",
			"MIN_KEYWORDS",
			"MAX_KEYWORDS",
			"ENABLE_KEYWORDS",
		]);
		return {
			minTitleLength: settings.MIN_TITLE_LENGTH,
			maxTitleLength: settings.MAX_TITLE_LENGTH,
			minAbstractLength: settings.MIN_ABSTRACT_LENGTH,
			maxAbstractLength: settings.MAX_ABSTRACT_LENGTH,
			minKeywords: settings.MIN_KEYWORDS,
			maxKeywords: settings.MAX_KEYWORDS,
			enableKeywords: settings.ENABLE_KEYWORDS,
		};
	} catch (err) {
		// submissions_requirements reports these to an agent as conference policy,
		// so a silent fallback would look authoritative.
		logger.error("[getValidationLimits] settings unreadable, using defaults", {
			err,
		});
		return DEFAULT_VALIDATION_LIMITS;
	}
}

/** The organizer's limits; the format comes from the type's settings, never the caller. */
export async function validateSubmissionInput(
	data: SubmissionContent,
): Promise<SubmissionFailure | null> {
	const [limits, { contentFormat }] = await Promise.all([
		getValidationLimits(),
		getSetting(SUBMISSION_TYPE_TO_KEY[data.type]),
	]);
	const result = createDynamicSubmissionSchema(limits).safeParse({
		...data,
		contentFormat,
	});
	if (result.success) return null;
	return {
		success: false,
		error: "Validation failed",
		issues: result.error.issues.map((issue) => ({
			path: issue.path.map(String),
			message: issue.message,
		})),
	};
}

export function describeIssues(failure: SubmissionFailure): string {
	return (failure.issues ?? []).map((issue) => issue.message).join("; ");
}
