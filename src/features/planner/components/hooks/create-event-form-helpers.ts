import type { EventFormProps } from "@ilamy/calendar";
import { addMinutes, differenceInMinutes } from "date-fns";
import type { EventFormValues } from "@/features/planner/validations";
import { utcToWallClock, wallClockToUtc } from "@/shared/lib/zoned";

export const MAX_PRESENTATIONS = 20;

type SelectedEvent = EventFormProps["selectedEvent"];

/** "+ New" opens the form with the calendar's own time and no room; that is not a choice. */
function pickedRange(selectedEvent: SelectedEvent) {
	if (selectedEvent?.resourceId == null || selectedEvent.allDay) return null;
	const start = selectedEvent.start.toDate();
	const end = selectedEvent.end.toDate();
	return { start, end, lengthMin: differenceInMinutes(end, start) };
}

/** Length picked on the grid. */
export const selectedLengthMin = (
	selectedEvent: SelectedEvent,
): number | null => pickedRange(selectedEvent)?.lengthMin ?? null;

type SlotValues = Pick<
	EventFormValues,
	"presentationCount" | "minutesPerPresentation"
>;

function initialSlots(
	lengthMin: number | null,
	defaultPresentationMin: number,
): SlotValues {
	if (lengthMin === null) {
		return {
			presentationCount: 4,
			minutesPerPresentation: defaultPresentationMin,
		};
	}
	const minutesPerPresentation = Math.min(defaultPresentationMin, lengthMin);
	const fitting = Math.floor(lengthMin / minutesPerPresentation);
	return {
		presentationCount: Math.min(MAX_PRESENTATIONS, fitting),
		minutesPerPresentation,
	};
}

/** The drawn length stands until the organizer changes the slots. */
export function sessionLengthMin(
	slots: SlotValues,
	drawn: { lengthMin: number | null; slots: SlotValues },
): number {
	const untouched =
		slots.presentationCount === drawn.slots.presentationCount &&
		slots.minutesPerPresentation === drawn.slots.minutesPerPresentation;
	return untouched && drawn.lengthMin !== null
		? drawn.lengthMin
		: slots.presentationCount * slots.minutesPerPresentation;
}

interface EventFormDefaultsInput {
	selectedEvent: SelectedEvent;
	timezone?: string;
	defaultStartAt: Date;
	rooms: { id: string }[];
	defaultPresentationMin: number;
}

/** The all-day row says which day, not when. */
function suggestedStart({
	selectedEvent,
	defaultStartAt,
	timezone,
}: EventFormDefaultsInput): Date {
	if (selectedEvent?.resourceId == null || !selectedEvent.allDay) {
		return defaultStartAt;
	}
	const day = utcToWallClock(selectedEvent.start.toDate(), timezone);
	const time = utcToWallClock(defaultStartAt, timezone);
	return wallClockToUtc(`${day.slice(0, 10)}${time.slice(10)}`, timezone);
}

export function buildEventFormDefaults(
	input: EventFormDefaultsInput,
): EventFormValues {
	const picked = pickedRange(input.selectedEvent);
	const start = picked?.start ?? suggestedStart(input);
	const resourceId = input.selectedEvent?.resourceId;

	return {
		type: "session",
		title: "",
		startInput: utcToWallClock(start, input.timezone),
		endInput: utcToWallClock(
			picked?.end ?? addMinutes(start, 60),
			input.timezone,
		),
		description: "",
		location: "",
		locationUrl: "",
		roomId:
			resourceId == null ? (input.rooms[0]?.id ?? null) : String(resourceId),
		trackId: null,
		untimedSlots: false,
		...initialSlots(picked?.lengthMin ?? null, input.defaultPresentationMin),
		breakDurationMin: picked
			? Math.min(180, Math.max(5, picked.lengthMin))
			: 30,
	};
}
