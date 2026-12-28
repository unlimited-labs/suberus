import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
	assignmentForReviewQueryOptions,
	submitReviewFn,
	uploadReviewAttachmentFn,
} from "@/features/reviews/api";
import { myAssignmentsQueryOptions } from "@/features/reviews/api/assignments";
import type { ReviewFormData } from "@/features/reviews/validations";
import { getErrorMessage } from "@/shared/lib/error-message";

async function uploadAttachment(reviewId: string, file: File) {
	const data = new FormData();
	data.append("file", file);
	data.append("reviewId", reviewId);
	const result = await uploadReviewAttachmentFn({ data });
	if (!result.success) throw new Error(result.error ?? "Upload failed");
}

export function useSubmitReview({
	assignmentId,
	enableConfidenceLevel,
	onSubmitted,
}: {
	assignmentId: string;
	enableConfidenceLevel: boolean;
	onSubmitted: (result: { fileMissing: boolean }) => Promise<void>;
}) {
	const queryClient = useQueryClient();
	const invalidateAssignment = () =>
		queryClient.invalidateQueries({
			queryKey: assignmentForReviewQueryOptions(assignmentId).queryKey,
		});

	const send = async (data: ReviewFormData) => {
		try {
			const result = await submitReviewFn({
				data: {
					assignmentId,
					decision: data.decision,
					comments: data.comments,
					privateNotes: data.privateNotes || undefined,
					scores: data.scores,
					confidenceLevel: enableConfidenceLevel
						? data.confidenceLevel
						: undefined,
				},
			});
			if (result.success) return result.reviewId;
			toast.error(result.error ?? "Failed to submit review");
		} catch (error) {
			toast.error("Failed to submit review. Your text is still here.", {
				description: getErrorMessage(error),
			});
		}
	};

	const submit = async (data: ReviewFormData, file: File | null) => {
		const reviewId = await send(data);
		if (!reviewId) {
			// It may have been saved before the answer was lost; not awaited, offline it waits for the network.
			void invalidateAssignment();
			return;
		}

		let fileMissing = false;
		if (file) {
			try {
				await uploadAttachment(reviewId, file);
			} catch (error) {
				fileMissing = true;
				toast.error(
					"Review submitted, but the file was not uploaded. You can add it again in the Attachment section.",
					{ description: getErrorMessage(error) },
				);
			}
		}

		await Promise.all([
			queryClient.invalidateQueries({
				queryKey: myAssignmentsQueryOptions().queryKey,
			}),
			invalidateAssignment(),
		]);
		await onSubmitted({ fileMissing });
	};

	const addAttachment = useMutation({
		mutationFn: ({ reviewId, file }: { reviewId: string; file: File }) =>
			uploadAttachment(reviewId, file),
		onSuccess: async () => {
			await invalidateAssignment();
			toast.success("Attachment added");
		},
		onError: (error) => {
			toast.error("Failed to upload the file", {
				description: getErrorMessage(error),
			});
		},
	});

	return { submit, addAttachment };
}
