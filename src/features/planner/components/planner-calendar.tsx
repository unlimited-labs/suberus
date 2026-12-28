import {
	type CalendarEvent,
	type CalendarView,
	IlamyCalendar,
	type IlamyCalendarProps,
	type WeekDays,
} from "@ilamy/calendar";
import { dragToCreatePlugin } from "@ilamy/calendar/plugins/drag-to-create";
import { CreateEventDialog } from "./create-event-dialog";
import { PlannerCalendarHeader } from "./planner-calendar-header";
import { PlannerEventRenderer } from "./planner-event-renderer";

interface Resource {
	id: string;
	title: string;
}

interface Props {
	calendarKey: string | number;
	resources: Resource[];
	events: NonNullable<IlamyCalendarProps["events"]>;
	initialDate: Date | undefined;
	initialView: CalendarView;
	timezone: string | undefined;
	timeFormat: "12h" | "24h" | null | undefined;
	dayStart: string;
	dayEnd: string;
	hiddenDays: WeekDays[];
	onDateChange: (date: Date) => void;
	onViewChange: (view: CalendarView) => void;
	onEventUpdate: (event: CalendarEvent) => void;
	onEventClick: (event: CalendarEvent) => void;
}

const ALL_DAYS: WeekDays[] = [
	"sunday",
	"monday",
	"tuesday",
	"wednesday",
	"thursday",
	"friday",
	"saturday",
];

function parseHour(v: string, fallback: number) {
	const m = v?.match(/^(\d{1,2}):(\d{2})$/);
	if (!m) return fallback;
	return Number(m[1]) + Number(m[2]) / 60;
}

const hideCurrentTimeIndicator = () => null;

const renderEvent: NonNullable<IlamyCalendarProps["renderEvent"]> = (event) => (
	<PlannerEventRenderer event={event} />
);

const headerComponent = <PlannerCalendarHeader />;
const plugins = [dragToCreatePlugin()];

export function PlannerCalendar({
	calendarKey,
	resources,
	events,
	initialDate,
	initialView,
	timezone,
	timeFormat,
	dayStart,
	dayEnd,
	hiddenDays,
	onDateChange,
	onViewChange,
	onEventUpdate,
	onEventClick,
}: Props) {
	const businessHours = {
		daysOfWeek: ALL_DAYS,
		startTime: parseHour(dayStart, 9),
		endTime: parseHour(dayEnd, 18),
	};

	const handleDateChange: NonNullable<IlamyCalendarProps["onDateChange"]> = (
		date,
	) => onDateChange(date.toDate());

	const handleViewChange: NonNullable<IlamyCalendarProps["onViewChange"]> = (
		view,
	) => onViewChange(view);

	const renderEventForm: NonNullable<IlamyCalendarProps["renderEventForm"]> = (
		props,
	) =>
		props.open ? <CreateEventDialog {...props} timezone={timezone} /> : null;

	return (
		<div className="size-full">
			<IlamyCalendar
				businessHours={businessHours}
				events={events}
				headerComponent={headerComponent}
				hiddenDays={hiddenDays}
				hideNonBusinessHours
				initialDate={initialDate}
				initialView={initialView}
				key={calendarKey}
				onDateChange={handleDateChange}
				onEventClick={onEventClick}
				onEventUpdate={onEventUpdate}
				onViewChange={handleViewChange}
				orientation="vertical"
				plugins={plugins}
				renderCurrentTimeIndicator={hideCurrentTimeIndicator}
				renderEvent={renderEvent}
				renderEventForm={renderEventForm}
				resources={resources}
				snapDuration={15}
				timeFormat={timeFormat === "12h" ? "12-hour" : "24-hour"}
				timezone={timezone}
			/>
		</div>
	);
}
