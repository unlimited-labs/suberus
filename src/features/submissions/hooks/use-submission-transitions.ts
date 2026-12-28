import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
	adminSubmissionsQueryOptions,
	editorSubmissionQueryOptions,
} from "@/features/submissions/api/admin-submissions";
import {
	confirmConditionsMetFn,
	editorOverrideFn,
	transitionToAwaitingDecisionFn,
} from "@/features/workflow/api/workflow";
import type { TransitionResult } from "@/features/workflow/types";
import { orThrow } from "@/shared/lib/error-message";

interface TransitionRequest {
	run: () => Promise<TransitionResult>;
	message: string;
	onSuccess?: () => void;
}

export function useSubmissionTransitions(submissionId: string) {
	const queryClient = useQueryClient();

	const invalidateSubmission = () =>
		Promise.all([
			queryClient.invalidateQueries({
				queryKey: editorSubmissionQueryOptions(submissionId).queryKey,
			}),
			queryClient.invalidateQueries({
				queryKey: adminSubmissionsQueryOptions().queryKey,
			}),
		]);

	const transition = useMutation({
		mutationFn: ({ run }: TransitionRequest) => orThrow(run()),
		onSuccess: async (_, { message, onSuccess }) => {
			toast.success(message);
			onSuccess?.();
			await invalidateSubmission();
		},
	});

	const handleTransitionToAwaitingDecision = () =>
		transition.mutate({
			run: () => transitionToAwaitingDecisionFn({ data: { submissionId } }),
			message: "Transitioned to Awaiting Decision",
		});

	const handleEditorOverride = (reasoning: string, onSuccess?: () => void) =>
		transition.mutate({
			run: () => editorOverrideFn({ data: { submissionId, reasoning } }),
			message: "Decision overridden — now in Awaiting Decision",
			onSuccess,
		});

	const handleConfirmConditionsMet = (
		reasoning: string,
		onSuccess?: () => void,
	) =>
		transition.mutate({
			run: () => confirmConditionsMetFn({ data: { submissionId, reasoning } }),
			message: "Conditions confirmed — submission accepted",
			onSuccess,
		});

	return {
		isTransitioning: transition.isPending,
		invalidateSubmission,
		handleTransitionToAwaitingDecision,
		handleEditorOverride,
		handleConfirmConditionsMet,
	};
}
