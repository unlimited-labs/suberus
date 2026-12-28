import { describe, expect, it } from "vitest";
import type { SessionEditValues } from "@/features/planner/validations";
import { buildSessionPatch } from "./session-patch";

const session = {
	startAt: "2027-06-01T10:00:00.000Z",
	endAt: "2027-06-01T11:15:00.000Z",
};
const values: SessionEditValues = {
	title: "Keynotes",
	startLocal: "2027-06-01T10:00",
	endLocal: "2027-06-01T11:15",
	untimedSlots: false,
	slotCount: 3,
	slotMin: 30,
	roomId: null,
	trackId: null,
};
const patch = (
	changes: Partial<SessionEditValues>,
	base: SessionEditValues = values,
) =>
	buildSessionPatch(
		{ ...base, ...changes },
		session,
		"UTC",
		(field) => field in changes,
	);

describe("buildSessionPatch", () => {
	it("leaves the end alone when only the title changes", () => {
		expect(patch({ title: "Opening" })).toEqual({ title: "Opening" });
	});

	it("keeps the length when only the start moves", () => {
		expect(patch({ startLocal: "2027-06-01T12:00" })).toEqual({
			startAt: "2027-06-01T12:00:00.000Z",
			endAt: "2027-06-01T13:15:00.000Z",
		});
	});

	it("recomputes the end from edited slots", () => {
		expect(patch({ slotCount: 4 })).toEqual({
			startAt: session.startAt,
			endAt: "2027-06-01T12:00:00.000Z",
		});
	});

	it("remembers an edited slot length", () => {
		expect(patch({ slotMin: 25 })).toEqual({
			slotMin: 25,
			startAt: session.startAt,
			endAt: "2027-06-01T11:15:00.000Z",
		});
	});

	it("takes the entered end of an untimed session", () => {
		const untimed = { ...values, untimedSlots: true };
		expect(patch({ endLocal: "2027-06-01T12:30" }, untimed)).toEqual({
			startAt: session.startAt,
			endAt: "2027-06-01T12:30:00.000Z",
		});
	});

	it("keeps the entered end when an untimed session's start moves too", () => {
		const untimed = { ...values, untimedSlots: true };
		expect(
			patch(
				{ startLocal: "2027-06-01T10:30", endLocal: "2027-06-01T12:00" },
				untimed,
			),
		).toEqual({
			startAt: "2027-06-01T10:30:00.000Z",
			endAt: "2027-06-01T12:00:00.000Z",
		});
	});
});
