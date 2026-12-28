import { z } from "zod";

export interface ReviewSchemaOptions {
	enableConfidenceLevel: boolean;
	scoringCriteria: { name: string }[];
}

export function createReviewSchema(options: ReviewSchemaOptions) {
	const scoresShape: Record<string, z.ZodNumber> = {};
	for (const c of options.scoringCriteria) {
		scoresShape[c.name] = z.number().min(1, "Score required").max(5);
	}

	return z.object({
		decision: z.enum(
			[
				"ACCEPT",
				"ACCEPT_WITH_MINOR_REVISIONS",
				"REVISE_AND_RESUBMIT",
				"REJECT",
			],
			"Decision is required",
		),
		scores: z.object(scoresShape),
		confidenceLevel: options.enableConfidenceLevel
			? z.number().min(1, "Confidence level is required").max(5)
			: z.number(),
		comments: z.string(),
		privateNotes: z.string(),
	});
}

export type ReviewFormData = z.infer<ReturnType<typeof createReviewSchema>>;

/** A stored review, where what was not asked for is null. */
export type SavedReview = {
	[K in keyof ReviewFormData]?: ReviewFormData[K] | null;
};

/** The form before validation: null decision and 0 scores mean "not chosen yet". */
export type ReviewFormValues = Omit<ReviewFormData, "decision"> & {
	decision: ReviewFormData["decision"] | null;
};
