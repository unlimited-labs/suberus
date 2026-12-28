import type {
	ReviewFormData,
	ReviewFormValues,
} from "@/features/reviews/validations";

export function buildReviewDefaults(
	initialData: Partial<ReviewFormData> | undefined,
	scoringCriteria: { name: string }[],
): ReviewFormValues {
	const scores: Record<string, number> = {};
	for (const c of scoringCriteria) {
		scores[c.name] = initialData?.scores?.[c.name] ?? 0;
	}

	return {
		decision: initialData?.decision ?? null,
		scores,
		confidenceLevel: initialData?.confidenceLevel ?? 0,
		comments: initialData?.comments || "",
		privateNotes: initialData?.privateNotes || "",
	};
}

export interface ReviewProgress {
	hasDecision: boolean;
	hasScores: boolean;
	hasConfidence: boolean;
	hasComments: boolean;
	allComplete: boolean;
}

export function computeReviewProgress(
	values: ReviewFormValues,
	scoringCriteria: { name: string }[],
	enableConfidenceLevel: boolean,
): ReviewProgress {
	const hasDecision = !!values.decision;
	const hasScores =
		scoringCriteria.length === 0 ||
		scoringCriteria.every((c) => (values.scores[c.name] ?? 0) > 0);
	const hasConfidence = !enableConfidenceLevel || values.confidenceLevel > 0;
	const hasComments = true;
	const allComplete = hasDecision && hasScores && hasConfidence && hasComments;

	return { hasDecision, hasScores, hasConfidence, hasComments, allComplete };
}
