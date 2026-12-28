import { describe, expect, it } from "vitest";
import {
	type AssignSession,
	assignClustersToSessions,
} from "./autoplan-assign";
import { overlaps } from "./schedule-issues";

const sess = (startISO: string, endISO: string): AssignSession => ({
	startAt: new Date(startISO),
	endAt: new Date(endISO),
});

function parallelConflicts(
	assign: number[],
	keys: Set<string>[],
	sessions: AssignSession[],
): number {
	let n = 0;
	for (let i = 0; i < assign.length; i++)
		for (let j = i + 1; j < assign.length; j++)
			if (
				[...keys[i]].some((k) => keys[j].has(k)) &&
				overlaps(sessions[assign[i]], sessions[assign[j]])
			)
				n++;
	return n;
}

/** Four rooms per hour; every author appears in several clusters. */
function crowdedProgram(count: number, authors: number) {
	const hour = (h: number) => new Date(Date.UTC(2026, 0, 1, h));
	return {
		sessions: Array.from({ length: count }, (_, i) => ({
			startAt: hour(Math.floor(i / 4)),
			endAt: hour(Math.floor(i / 4) + 1),
		})),
		keys: Array.from(
			{ length: count },
			(_, i) =>
				new Set([1, 2, 3].map((k) => `a${(i * i * k + 7 * k) % authors}`)),
		),
	};
}

describe("assignClustersToSessions", () => {
	// Expected values come from the original full-recount search.
	it("settles where a full recount after every swap would", () => {
		const small = crowdedProgram(12, 13);
		expect(assignClustersToSessions(small.keys, small.sessions)).toEqual([
			5, 3, 10, 6, 0, 1, 11, 9, 2, 4, 7, 8,
		]);
		const larger = crowdedProgram(20, 13);
		expect(assignClustersToSessions(larger.keys, larger.sessions)).toEqual([
			0, 10, 7, 3, 11, 16, 4, 13, 8, 19, 12, 15, 18, 2, 9, 6, 1, 17, 5, 14,
		]);
	});

	it("handles 100 sessions without holding up the server", () => {
		const { keys, sessions } = crowdedProgram(100, 13);
		const startedAt = performance.now();
		const assign = assignClustersToSessions(keys, sessions);
		expect(performance.now() - startedAt).toBeLessThan(5000);
		expect(new Set(assign).size).toBe(100);
	});

	it("keeps identity when nothing conflicts", () => {
		const sessions = [
			sess("2026-01-01T09:00Z", "2026-01-01T10:00Z"),
			sess("2026-01-01T09:00Z", "2026-01-01T10:00Z"),
		];
		expect(
			assignClustersToSessions([new Set(["a"]), new Set(["b"])], sessions),
		).toEqual([0, 1]);
	});

	it("swaps conflicting clusters out of parallel sessions when a feasible slot exists", () => {
		const sessions = [
			sess("2026-01-01T09:00Z", "2026-01-01T10:00Z"),
			sess("2026-01-01T09:00Z", "2026-01-01T10:00Z"),
			sess("2026-01-01T11:00Z", "2026-01-01T12:00Z"),
			sess("2026-01-01T11:00Z", "2026-01-01T12:00Z"),
		];
		const keys = [
			new Set(["x"]),
			new Set(["x"]),
			new Set(["y"]),
			new Set(["z"]),
		];
		expect(parallelConflicts([0, 1, 2, 3], keys, sessions)).toBe(1);
		const assign = assignClustersToSessions(keys, sessions);
		expect(parallelConflicts(assign, keys, sessions)).toBe(0);
		expect([...assign].sort()).toEqual([0, 1, 2, 3]);
	});

	it("is deterministic across runs (fixed seed)", () => {
		const sessions = [
			sess("2026-01-01T09:00Z", "2026-01-01T10:00Z"),
			sess("2026-01-01T09:00Z", "2026-01-01T10:00Z"),
			sess("2026-01-01T11:00Z", "2026-01-01T12:00Z"),
			sess("2026-01-01T11:00Z", "2026-01-01T12:00Z"),
		];
		const keys = [
			new Set(["x"]),
			new Set(["x"]),
			new Set(["x"]),
			new Set(["y"]),
		];
		const first = assignClustersToSessions(keys, sessions);
		expect(assignClustersToSessions(keys, sessions)).toEqual(first);
	});

	it("solves a 3-block mutual conflict via restarts", () => {
		const b0a = sess("2026-01-01T09:00Z", "2026-01-01T10:00Z");
		const b0b = sess("2026-01-01T09:00Z", "2026-01-01T10:00Z");
		const b1a = sess("2026-01-01T11:00Z", "2026-01-01T12:00Z");
		const b1b = sess("2026-01-01T11:00Z", "2026-01-01T12:00Z");
		const b2a = sess("2026-01-01T13:00Z", "2026-01-01T14:00Z");
		const b2b = sess("2026-01-01T13:00Z", "2026-01-01T14:00Z");
		const sessions = [b0a, b0b, b1a, b1b, b2a, b2b];
		const keys = [
			new Set(["x"]),
			new Set(["x"]),
			new Set(["x"]),
			new Set<string>(),
			new Set<string>(),
			new Set<string>(),
		];
		const assign = assignClustersToSessions(keys, sessions);
		expect(parallelConflicts(assign, keys, sessions)).toBe(0);
		expect([...assign].sort()).toEqual([0, 1, 2, 3, 4, 5]);
	});

	// The climb reorders its working array in place; that must not reach the
	// caller's clusters or sessions.
	it("leaves the caller's inputs untouched", () => {
		const sessions = [
			sess("2026-01-01T09:00Z", "2026-01-01T10:00Z"),
			sess("2026-01-01T09:00Z", "2026-01-01T10:00Z"),
			sess("2026-01-01T11:00Z", "2026-01-01T12:00Z"),
			sess("2026-01-01T11:00Z", "2026-01-01T12:00Z"),
		];
		const keys = [
			new Set(["x"]),
			new Set(["x"]),
			new Set(["y"]),
			new Set(["z"]),
		];
		const sessionsBefore = sessions.map((s) => [
			s.startAt.toISOString(),
			s.endAt.toISOString(),
		]);
		const keysBefore = keys.map((k) => [...k]);

		assignClustersToSessions(keys, sessions);

		expect(
			sessions.map((s) => [s.startAt.toISOString(), s.endAt.toISOString()]),
		).toEqual(sessionsBefore);
		expect(keys.map((k) => [...k])).toEqual(keysBefore);
	});

	it("returns a bijection and terminates when the conflict is infeasible", () => {
		const sessions = [
			sess("2026-01-01T09:00Z", "2026-01-01T10:00Z"),
			sess("2026-01-01T09:00Z", "2026-01-01T10:00Z"),
		];
		const keys = [new Set(["x"]), new Set(["x"])];
		const assign = assignClustersToSessions(keys, sessions);
		expect([...assign].sort()).toEqual([0, 1]);
		expect(parallelConflicts(assign, keys, sessions)).toBe(1);
	});
});
