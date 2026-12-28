import { useSelector } from "@tanstack/react-store";
import {
	buildReviewDefaults,
	computeReviewProgress,
} from "@/features/reviews/components/form/review-form-helpers";
import {
	createReviewSchema,
	type ReviewFormData,
	type SavedReview,
} from "@/features/reviews/validations";
import { useAppForm } from "@/shared/hooks/use-app-form";

interface UseReviewFormArgs {
	onSubmit: (data: ReviewFormData) => Promise<void>;
	initialData?: SavedReview;
	scoringCriteria: { name: string; description: string }[];
	enableConfidenceLevel: boolean;
}

export function useReviewForm({
	onSubmit,
	initialData,
	scoringCriteria,
	enableConfidenceLevel,
}: UseReviewFormArgs) {
	const reviewSchema = createReviewSchema({
		enableConfidenceLevel,
		scoringCriteria,
	});

	const form = useAppForm({
		defaultValues: buildReviewDefaults(initialData, scoringCriteria),
		validators: {
			onChange: reviewSchema,
			onSubmit: reviewSchema,
		},
		onSubmit: async ({ value }) => {
			await onSubmit(reviewSchema.parse(value));
		},
	});

	const values = useSelector(form.store, (state) => state.values);

	const { allComplete, ...progress } = computeReviewProgress(
		values,
		scoringCriteria,
		enableConfidenceLevel,
	);

	return { form, progress, allComplete };
}

export type ReviewFormApi = ReturnType<typeof useReviewForm>["form"];
