import { useQueryClient } from "@tanstack/react-query";
import {
	createInvitedTalkFn,
	invitedTalkQueryOptions,
	updateInvitedTalkFn,
} from "@/features/planner/api/presentations";
import type { InvitedTalkDetail } from "@/features/planner/server/invited";
import { invitedTalkFormSchema } from "@/features/planner/validations";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { useInvalidatePlannerQueries } from "../hooks/use-invalidate-planner-queries";
import { useMutationRun } from "../hooks/use-mutation-run";

interface UseInvitedTalkFormArgs {
	sessionId: string;
	talk: InvitedTalkDetail | null;
	defaultDurationMin: number;
	onClose: () => void;
}

export function useInvitedTalkForm({
	sessionId,
	talk,
	defaultDurationMin,
	onClose,
}: UseInvitedTalkFormArgs) {
	const invalidate = useInvalidatePlannerQueries();
	const queryClient = useQueryClient();
	const run = useMutationRun(() => {
		invalidate();
		if (talk) {
			queryClient.invalidateQueries({
				queryKey: invitedTalkQueryOptions(talk.slotId).queryKey,
			});
		}
	});

	const form = useAppForm({
		defaultValues: {
			title: talk?.title ?? "",
			abstract: talk?.abstract ?? "",
			speakers: talk?.speakers ?? [],
			durationMin: talk?.durationMin ?? defaultDurationMin,
		},
		validators: {
			onChange: invitedTalkFormSchema,
			onSubmit: invitedTalkFormSchema,
		},
		onSubmit: async ({ value }) => {
			const { durationMin, ...fields } = value;
			const saved = await run(
				async () =>
					talk
						? updateInvitedTalkFn({
								data: { id: talk.slotId, durationMin, ...fields },
							})
						: createInvitedTalkFn({
								data: { sessionId, durationMin, ...fields },
							}),
				"Failed to save invited talk",
				talk ? "Invited talk updated" : "Invited talk added",
			);
			if (saved !== null) onClose();
		},
	});

	return { form, isEdit: talk !== null };
}
