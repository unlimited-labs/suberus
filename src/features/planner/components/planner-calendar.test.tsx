// @vitest-environment jsdom
import type { EventFormProps } from "@ilamy/calendar";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { selectedLengthMin } from "./hooks/create-event-form-helpers";
import { PlannerCalendar } from "./planner-calendar";

const drawn = vi.fn();

vi.mock("./create-event-dialog", () => ({
	CreateEventDialog: ({ selectedEvent }: EventFormProps) => {
		drawn(selectedLengthMin(selectedEvent));
		return null;
	},
}));
vi.mock("./planner-event-renderer", () => ({
	PlannerEventRenderer: () => null,
}));
vi.mock("./planner-calendar-header", () => ({
	PlannerCalendarHeader: () => null,
}));

afterEach(cleanup);

it("draws a session of 90 minutes over one and a half hour rows", () => {
	const view = render(
		<PlannerCalendar
			calendarKey={0}
			dayEnd="18:00"
			dayStart="09:00"
			events={[]}
			hiddenDays={[]}
			initialDate={new Date("2027-06-01T00:00:00Z")}
			initialView="day"
			onDateChange={() => {}}
			onEventClick={() => {}}
			onEventUpdate={() => {}}
			onViewChange={() => {}}
			resources={[{ id: "aula", title: "Aula Magna" }]}
			timeFormat="24h"
			timezone="UTC"
		/>,
	);
	const hourRow = (hour: string, top: number) => {
		const row = view.getByTestId(
			`vertical-cell-2027-06-01-${hour}-00-resource-aula`,
		);
		row.getBoundingClientRect = () => new DOMRect(0, top, 100, 60);
		return row;
	};
	const nine = hourRow("09", 0);
	const ten = hourRow("10", 60);
	document.elementsFromPoint = (_x, y) => [y < 60 ? nine : ten];
	const pointer = { pointerId: 1, isPrimary: true, clientX: 50 };

	fireEvent.pointerDown(nine, { ...pointer, clientY: 2 });
	fireEvent.pointerMove(ten, { ...pointer, clientY: 88 });
	fireEvent.pointerUp(ten, { ...pointer, clientY: 88 });

	expect(drawn).toHaveBeenLastCalledWith(90);
});
