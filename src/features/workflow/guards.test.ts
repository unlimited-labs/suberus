import { expect, it } from "vitest";
import { isActiveInRound, isAssignmentOverdue } from "./guards";

const deadline = new Date("2030-03-10T22:59:59.999Z");
const after = new Date("2030-03-10T23:00:00Z");

it.each([
	["PENDING", deadline, deadline, false],
	["PENDING", deadline, after, true],
	["PENDING", null, after, false],
	["COMPLETED", deadline, after, false],
	["CANCELLED", deadline, after, false],
	["OVERDUE", null, after, true],
])("%s, due %s, at %s → overdue: %s", (status, due, now, overdue) => {
	expect(isAssignmentOverdue({ status, deadline: due }, now)).toBe(overdue);
});

it("counts an assignment that is not cancelled, in its own round", () => {
	expect(isActiveInRound({ round: 1, status: "COMPLETED" }, 1)).toBe(true);
	expect(isActiveInRound({ round: 1, status: "CANCELLED" }, 1)).toBe(false);
	expect(isActiveInRound({ round: 1, status: "PENDING" }, 2)).toBe(false);
});
