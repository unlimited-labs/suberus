import { describe, expect, it } from "vitest";
import {
	detectChairOverlap,
	detectRoomDoubleBooking,
	findItemsOutsideConference,
	findPairwiseOverlapIssues,
	type OverlapSession,
	overlaps,
} from "./schedule-issues";

const chair = (userId: string, name = userId) => ({
	userId,
	user: { firstName: name, lastName: "X", email: `${userId}@e.com` },
});

const presentation = (authors: { userId: string | null; email: string }[]) => ({
	submission: {
		authors: authors.map((a) => ({
			userId: a.userId,
			firstName: "A",
			lastName: "U",
			email: a.email,
		})),
	},
});

const session = (over: Partial<OverlapSession> = {}): OverlapSession => ({
	id: "s1",
	title: "S1",
	roomId: null,
	startAt: new Date("2026-01-01T10:00:00Z"),
	endAt: new Date("2026-01-01T11:00:00Z"),
	chairs: [],
	presentations: [],
	...over,
});

describe("overlaps", () => {
	it("is true for intersecting intervals, false otherwise", () => {
		const a = session();
		const later = {
			startAt: new Date("2026-01-01T10:30:00Z"),
			endAt: new Date("2026-01-01T11:30:00Z"),
		};
		const disjoint = {
			startAt: new Date("2026-01-01T11:00:00Z"),
			endAt: new Date("2026-01-01T12:00:00Z"),
		};
		expect(overlaps(a, later)).toBe(true);
		expect(overlaps(a, disjoint)).toBe(false); // half-open: touching ≠ overlap
	});
});

describe("findItemsOutsideConference", () => {
	const conference = {
		startDate: "2026-09-14",
		endDate: "2026-09-16",
		timezone: "Europe/Warsaw",
	};
	const item = (startAt: string, kind: "SESSION" | "EVENT" = "SESSION") => ({
		id: startAt,
		title: "Workshop",
		kind,
		startAt: new Date(startAt),
	});

	it("compares days in the conference timezone", () => {
		const issues = findItemsOutsideConference(
			[
				item("2026-09-13T21:59:00Z"),
				item("2026-09-13T22:00:00Z"),
				item("2026-09-16T21:59:00Z"),
				item("2026-09-16T22:00:00Z", "EVENT"),
			],
			conference,
		);
		expect(issues.map((i) => i.sessionIds)).toEqual([
			["2026-09-13T21:59:00Z"],
			[],
		]);
		expect(issues[1].message).toContain('Event "Workshop" on 2026-09-17');
	});

	it("stays silent until both dates are set", () => {
		expect(
			findItemsOutsideConference([item("2020-01-01T10:00:00Z")], {
				...conference,
				endDate: "",
			}),
		).toEqual([]);
	});
});

describe("detectRoomDoubleBooking", () => {
	it("flags two sessions in the same room", () => {
		const a = session({ id: "a", roomId: "r1" });
		const b = session({ id: "b", roomId: "r1" });
		expect(detectRoomDoubleBooking(a, b)?.kind).toBe("ROOM_DOUBLE_BOOKED");
	});

	it("returns null for different or absent rooms", () => {
		expect(
			detectRoomDoubleBooking(
				session({ roomId: "r1" }),
				session({ roomId: "r2" }),
			),
		).toBeNull();
		expect(
			detectRoomDoubleBooking(
				session({ roomId: null }),
				session({ roomId: null }),
			),
		).toBeNull();
	});
});

describe("detectChairOverlap", () => {
	it("flags a shared chair and dedupes", () => {
		const a = session({ id: "a" });
		const b = session({ id: "b", chairs: [chair("u1"), chair("u1")] });
		const issue = detectChairOverlap(a, b, new Set(["u1"]));
		expect(issue?.kind).toBe("CHAIR_OVERLAP");
		expect(issue?.sessionIds).toEqual(["a", "b"]);
	});

	it("returns null when no chair is shared", () => {
		expect(
			detectChairOverlap(
				session(),
				session({ chairs: [chair("u2")] }),
				new Set(["u1"]),
			),
		).toBeNull();
	});
});

describe("findPairwiseOverlapIssues", () => {
	it("reports chair and room conflicts for an overlapping pair", () => {
		const a = session({
			id: "a",
			roomId: "r1",
			chairs: [chair("c1")],
			presentations: [presentation([{ userId: "au1", email: "au1@e.com" }])],
		});
		const b = session({
			id: "b",
			roomId: "r1",
			startAt: new Date("2026-01-01T10:30:00Z"),
			endAt: new Date("2026-01-01T11:30:00Z"),
			chairs: [chair("c1")],
			presentations: [presentation([{ userId: "au1", email: "au1@e.com" }])],
		});
		const kinds = findPairwiseOverlapIssues([a, b]).map((i) => i.kind);
		expect(kinds).toEqual(["CHAIR_OVERLAP", "ROOM_DOUBLE_BOOKED"]);
	});

	it("reports nothing for non-overlapping sessions", () => {
		const a = session({ id: "a", roomId: "r1", chairs: [chair("c1")] });
		const b = session({
			id: "b",
			roomId: "r1",
			chairs: [chair("c1")],
			startAt: new Date("2026-01-01T11:00:00Z"),
			endAt: new Date("2026-01-01T12:00:00Z"),
		});
		expect(findPairwiseOverlapIssues([a, b])).toEqual([]);
	});
});
