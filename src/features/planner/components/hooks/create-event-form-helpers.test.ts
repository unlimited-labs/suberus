import type { EventFormProps } from "@ilamy/calendar";
import dayjs from "dayjs";
import { describe, expect, it } from "vitest";
import {
	buildEventFormDefaults,
	selectedLengthMin,
	sessionLengthMin,
} from "./create-event-form-helpers";

type SelectedEvent = EventFormProps["selectedEvent"];
const selected = (over: Record<string, unknown>): SelectedEvent =>
	over as unknown as SelectedEvent;

const defaultStartAt = new Date("2026-04-22T09:00:00Z");
const rooms = [{ id: "roomA" }, { id: "roomB" }];
const base = {
	timezone: "UTC",
	defaultStartAt,
	rooms,
	defaultPresentationMin: 20,
};

describe("buildEventFormDefaults", () => {
	it("falls back to the first room and a 30min break with no selection", () => {
		const v = buildEventFormDefaults({ ...base, selectedEvent: undefined });
		expect(v.roomId).toBe("roomA");
		expect(v.breakDurationMin).toBe(30);
		expect(v.type).toBe("session");
		expect(v.minutesPerPresentation).toBe(20);
	});

	it("uses the clicked resource and derives break from the dragged span", () => {
		const v = buildEventFormDefaults({
			...base,
			selectedEvent: selected({
				resourceId: "roomB",
				start: dayjs("2026-04-22T10:00:00Z"),
				end: dayjs("2026-04-22T10:45:00Z"),
			}),
		});
		expect(v.roomId).toBe("roomB");
		expect(v.breakDurationMin).toBe(45);
		expect(v.startInput).toBe("2026-04-22T10:00");
		expect(v.endInput).toBe("2026-04-22T10:45");
	});

	it("clamps the derived break duration to 5–180 minutes", () => {
		const long = buildEventFormDefaults({
			...base,
			selectedEvent: selected({
				resourceId: "roomB",
				start: dayjs("2026-04-22T10:00:00Z"),
				end: dayjs("2026-04-22T15:00:00Z"),
			}),
		});
		expect(long.breakDurationMin).toBe(180);
	});

	it("fits the slots into a range drawn on the grid and keeps its length", () => {
		const selectedEvent = selected({
			resourceId: "roomB",
			start: dayjs("2026-04-22T09:00:00Z"),
			end: dayjs("2026-04-22T10:30:00Z"),
		});
		const slots = buildEventFormDefaults({ ...base, selectedEvent });
		expect(slots.presentationCount).toBe(4);
		expect(slots.minutesPerPresentation).toBe(20);

		const drawn = { lengthMin: selectedLengthMin(selectedEvent), slots };
		expect(sessionLengthMin(slots, drawn)).toBe(90);
		expect(
			sessionLengthMin({ ...slots, minutesPerPresentation: 30 }, drawn),
		).toBe(120);
	});

	it.each([
		["+ New", {}],
		["the all-day row", { resourceId: "roomB", allDay: true }],
	])("suggests the start and slots itself for %s", (_name, from) => {
		const selectedEvent = selected({
			start: dayjs("2026-04-22T00:00:00Z"),
			end: dayjs("2026-04-23T00:00:00Z"),
			...from,
		});
		const slots = buildEventFormDefaults({ ...base, selectedEvent });
		expect(selectedLengthMin(selectedEvent)).toBeNull();
		expect(sessionLengthMin(slots, { lengthMin: null, slots })).toBe(80);
		expect(slots.startInput).toBe("2026-04-22T09:00");
	});

	it("keeps the day clicked in the all-day row", () => {
		const { startInput } = buildEventFormDefaults({
			...base,
			selectedEvent: selected({
				resourceId: "roomB",
				allDay: true,
				start: dayjs("2026-04-24T00:00:00Z"),
				end: dayjs("2026-04-25T00:00:00Z"),
			}),
		});
		expect(startInput).toBe("2026-04-24T09:00");
	});

	it("coerces a numeric resource id to a string", () => {
		const v = buildEventFormDefaults({
			...base,
			selectedEvent: selected({
				resourceId: 7,
				start: dayjs("2026-04-22T09:00:00Z"),
				end: dayjs("2026-04-22T10:00:00Z"),
			}),
		});
		expect(v.roomId).toBe("7");
	});
});
