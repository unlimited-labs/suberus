import { useSuspenseQuery } from "@tanstack/react-query";
import { addMinutes } from "date-fns";
import { allRoomsQueryOptions } from "@/features/planner/api/rooms";
import { createSessionWithPresentationsFn } from "@/features/planner/api/sessions";
import {
	type SessionFormValues,
	sessionFormSchema,
} from "@/features/planner/validations";
import { conferenceSettingsQueryOptions } from "@/features/settings/api/settings";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { useMutationRun } from "./use-mutation-run";

interface UseCreateSessionFormArgs {
	submissionIds: string[];
	defaultStartAt: Date;
	onClose: () => void;
	onCreated: () => void;
}

export function useCreateSessionForm({
	submissionIds,
	defaultStartAt,
	onClose,
	onCreated,
}: UseCreateSessionFormArgs) {
	const run = useMutationRun(onCreated);
	const { data: rooms } = useSuspenseQuery(allRoomsQueryOptions());
	const { data: settings } = useSuspenseQuery(conferenceSettingsQueryOptions());

	const defaultValues: SessionFormValues = {
		title: "",
		roomId: rooms[0]?.id ?? null,
		trackId: null,
		slotMin: settings.defaultPresentationMin,
		untimedSlots: false,
		sessionMin: 120,
	};

	const form = useAppForm({
		defaultValues,
		validators: {
			onChange: sessionFormSchema,
			onSubmit: sessionFormSchema,
		},
		onSubmit: async ({ value }) => {
			const durationMin = value.untimedSlots
				? value.sessionMin
				: submissionIds.length * value.slotMin;
			const endAt = addMinutes(defaultStartAt, durationMin);
			const created = await run(
				() =>
					createSessionWithPresentationsFn({
						data: {
							title: value.title.trim(),
							roomId: value.roomId,
							trackId: value.trackId,
							startAt: defaultStartAt.toISOString(),
							endAt: endAt.toISOString(),
							slotDurationMin: value.slotMin,
							submissionIds,
							untimedSlots: value.untimedSlots,
						},
					}),
				"Failed to create session",
			);
			if (created !== null) handleClose();
		},
	});

	const handleClose = () => {
		form.reset();
		onClose();
	};

	return { form, handleClose };
}
