import type { EventFormProps } from "@ilamy/calendar";
import { useSuspenseQuery } from "@tanstack/react-query";
import { addMinutes } from "date-fns";
import { createBreakFn } from "@/features/planner/api/breaks";
import { allRoomsQueryOptions } from "@/features/planner/api/rooms";
import { createSessionFn } from "@/features/planner/api/sessions";
import {
	type EventFormValues,
	eventFormSchema,
} from "@/features/planner/validations";
import { conferenceSettingsQueryOptions } from "@/features/settings/api/settings";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { wallClockToUtc } from "@/shared/lib/zoned";
import { usePlannerTools } from "../planner-tools-context";
import {
	buildEventFormDefaults,
	selectedLengthMin,
	sessionLengthMin,
} from "./create-event-form-helpers";
import { useMutationRun } from "./use-mutation-run";

interface UseCreateEventFormArgs {
	selectedEvent: EventFormProps["selectedEvent"];
	timezone?: string;
	onClose: () => void;
}

export function useCreateEventForm({
	selectedEvent,
	timezone,
	onClose,
}: UseCreateEventFormArgs) {
	const { defaultStartAt, onCreated } = usePlannerTools();
	const run = useMutationRun(onCreated);
	const { data: rooms } = useSuspenseQuery(allRoomsQueryOptions());
	const { data: settings } = useSuspenseQuery(conferenceSettingsQueryOptions());

	const defaultValues = buildEventFormDefaults({
		selectedEvent,
		timezone,
		defaultStartAt,
		rooms,
		defaultPresentationMin: settings.defaultPresentationMin,
	});

	const drawn = {
		lengthMin: selectedLengthMin(selectedEvent),
		slots: defaultValues,
	};

	const sessionSlots = (value: EventFormValues, startDate: Date) => {
		const endAt = value.untimedSlots
			? wallClockToUtc(value.endInput, timezone)
			: addMinutes(startDate, sessionLengthMin(value, drawn));
		return {
			endAt: endAt.toISOString(),
			untimedSlots: value.untimedSlots,
			slotMin: value.untimedSlots ? null : value.minutesPerPresentation,
		};
	};

	const create = async (value: EventFormValues) => {
		const startDate = wallClockToUtc(value.startInput, timezone);
		const startAt = startDate.toISOString();
		const title = value.title.trim();
		if (value.type === "session") {
			return createSessionFn({
				data: {
					title: title || undefined,
					roomId: value.roomId,
					trackId: value.trackId,
					startAt,
					...sessionSlots(value, startDate),
				},
			});
		}
		if (value.type === "event") {
			return createBreakFn({
				data: {
					kind: "EVENT",
					title,
					description: value.description.trim() || null,
					location: value.location.trim() || null,
					locationUrl: value.locationUrl.trim() || null,
					roomId: null,
					startAt,
					endAt: wallClockToUtc(value.endInput, timezone).toISOString(),
				},
			});
		}
		return createBreakFn({
			data: {
				title,
				roomId: value.roomId,
				startAt,
				endAt: addMinutes(startDate, value.breakDurationMin).toISOString(),
			},
		});
	};

	const form = useAppForm({
		defaultValues,
		validators: {
			onChange: eventFormSchema,
			onSubmit: eventFormSchema,
		},
		onSubmit: async ({ value }) => {
			const created = await run(() => create(value), "Failed to create");
			if (created !== null) handleClose();
		},
	});

	const handleClose = () => {
		form.reset();
		onClose();
	};

	return { form, handleClose, drawn };
}
