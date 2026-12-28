import { expect, it } from "vitest";
import { getDeadlineDisplay } from "./review-deadline";

const deadline = new Date(2030, 2, 10, 12);
const at = (day: number, hour: number) => new Date(2030, 2, day, hour);

it.each([
	["PENDING", at(1, 9), "normal", "9d left"],
	["PENDING", at(7, 9), "urgent", "3d left"],
	["PENDING", at(10, 11), "urgent", "0d left"],
	["PENDING", at(10, 13), "overdue", "0d overdue"],
	["PENDING", at(13, 9), "overdue", "3d overdue"],
	["OVERDUE", at(13, 9), "overdue", "3d overdue"],
	["COMPLETED", at(13, 9), "completed", null],
	["CANCELLED", at(13, 9), "normal", null],
])("%s at %s is %s: %s", (status, now, variant, remaining) => {
	expect(getDeadlineDisplay(status, deadline, now)).toEqual({
		variant,
		remaining,
	});
});
