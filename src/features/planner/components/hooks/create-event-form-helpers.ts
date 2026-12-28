import type { EventFormProps } from "@ilamy/calendar";
import { addMinutes, differenceInMinutes, isAfter, isValid } from "date-fns";
import { z } from "zod";
import type { EventFormValues } from "@/features/planner/validations";
import { utcToWallClock } from "@/shared/lib/zoned";

export const MAX_PRESENTATIONS = 20;

const dateBearerSchema = z.object({
	toDate: z.custom<() => Date>((fn) => fn instanceof Function),
});
const primitiveDateSchema = z.union([z.string(), z.number()]);

export type IlamyDateInput =
	| Date
	| { toDate?: unknown }
	| string
	| number
	| null
	| undefined;

export function toDate(raw: IlamyDateInput): Date | null {
	if (raw == null) return null;
	if (raw instanceof Date) return raw;
	const bearer = dateBearerSchema.safeParse(raw);
	if (bearer.success) {
		const d = bearer.data.toDate();
		return isValid(d) ? d : null;
	}
	const primitive = primitiveDateSchema.safeParse(raw);
	if (!primitive.success) return null;
	const d = new Date(primitive.data);
	return isValid(d) ? d : null;
}

function resolveResourceId(
	rawResourceId: string | number | null | undefined,
): string | undefined {
	const id = primitiveDateSchema.safeParse(rawResourceId);
	return id.success ? String(id.data) : undefined;
}

/** Length picked on the grid. "+ New" opens the form with no room and picks none. */
export function selectedLengthMin(
	selectedEvent: EventFormProps["selectedEvent"],
): number | null {
	if (selectedEvent?.resourceId == null) return null;
	const start = toDate(selectedEvent.start);
	const end = toDate(selectedEvent.end);
	return start && end && isAfter(end, start)
		? differenceInMinutes(end, start)
		: null;
}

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
	selectedEvent: EventFormProps["selectedEvent"];
	timezone?: string;
	defaultStartAt: Date;
	rooms: { id: string }[];
	defaultPresentationMin: number;
}

export function buildEventFormDefaults(
	input: EventFormDefaultsInput,
): EventFormValues {
	const resourceId = resolveResourceId(input.selectedEvent?.resourceId);
	const initialStart =
		toDate(input.selectedEvent?.start) ?? input.defaultStartAt;
	const clickedEnd = toDate(input.selectedEvent?.end);
	const clickedDurationMin =
		clickedEnd && isAfter(clickedEnd, initialStart)
			? differenceInMinutes(clickedEnd, initialStart)
			: null;
	const initialEnd =
		clickedEnd && isAfter(clickedEnd, initialStart)
			? clickedEnd
			: addMinutes(initialStart, 60);

	return {
		type: "session",
		title: "",
		startInput: utcToWallClock(initialStart, input.timezone),
		endInput: utcToWallClock(initialEnd, input.timezone),
		description: "",
		location: "",
		locationUrl: "",
		roomId: resourceId ?? input.rooms[0]?.id ?? null,
		trackId: null,
		untimedSlots: false,
		...initialSlots(
			selectedLengthMin(input.selectedEvent),
			input.defaultPresentationMin,
		),
		breakDurationMin:
			clickedDurationMin != null
				? Math.min(180, Math.max(5, clickedDurationMin))
				: 30,
	};
}
