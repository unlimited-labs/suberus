import { addMinutes, formatDurationMin } from "@/features/planner/tz-datetime";
import type { SessionEditValues } from "@/features/planner/validations";
import { wallClockToUtc } from "@/shared/lib/zoned";

export interface SessionPatch {
	title?: string;
	startAt?: string;
	endAt?: string;
	roomId?: string | null;
	trackId?: string | null;
	untimedSlots?: boolean;
	slotMin?: number;
}

type Session = { startAt: Date | string; endAt: Date | string };
type IsChanged = (field: keyof SessionEditValues) => boolean;

const slotLengthChosen = (value: SessionEditValues, isChanged: IsChanged) =>
	!value.untimedSlots && (isChanged("slotMin") || isChanged("untimedSlots"));

function newLengthMin(
	value: SessionEditValues,
	startAt: Date,
	tz: string | undefined,
	isChanged: IsChanged,
): number | null {
	if (value.untimedSlots) {
		return isChanged("endLocal") || isChanged("untimedSlots")
			? formatDurationMin(startAt, wallClockToUtc(value.endLocal, tz))
			: null;
	}
	return isChanged("slotCount") || slotLengthChosen(value, isChanged)
		? Math.max(1, value.slotCount * value.slotMin)
		: null;
}

function timesPatch(
	value: SessionEditValues,
	session: Session,
	tz: string | undefined,
	isChanged: IsChanged,
): Pick<SessionPatch, "startAt" | "endAt"> {
	const oldStart = new Date(session.startAt);
	const startAt = isChanged("startLocal")
		? wallClockToUtc(value.startLocal, tz)
		: oldStart;
	const lengthMin = newLengthMin(value, startAt, tz, isChanged);
	if (startAt === oldStart && lengthMin === null) return {};
	const oldLengthMin = formatDurationMin(oldStart, new Date(session.endAt));
	return {
		startAt: startAt.toISOString(),
		endAt: addMinutes(startAt, lengthMin ?? oldLengthMin).toISOString(),
	};
}

/**
 * Only what the organizer touched: slotCount × slotMin is a guess about an existing
 * session, so an untouched one must not rewrite its end, nor undo a colleague's edit.
 */
export function buildSessionPatch(
	value: SessionEditValues,
	session: Session,
	tz: string | undefined,
	isChanged: IsChanged,
): SessionPatch {
	return {
		...(isChanged("title") && { title: value.title }),
		...(isChanged("roomId") && { roomId: value.roomId }),
		...(isChanged("trackId") && { trackId: value.trackId }),
		...(isChanged("untimedSlots") && { untimedSlots: value.untimedSlots }),
		...(slotLengthChosen(value, isChanged) && { slotMin: value.slotMin }),
		...timesPatch(value, session, tz, isChanged),
	};
}
