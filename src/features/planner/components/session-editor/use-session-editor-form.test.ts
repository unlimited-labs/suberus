import { expect, it } from "vitest";
import type { PlannerSession } from "../types";
import { sessionFormDefaults } from "./use-session-editor-form";

it("counts only the talks that fit into the session", () => {
	// SAFETY: the defaults read only these fields.
	const session = {
		title: "Session",
		startAt: "2027-06-01T09:00:00Z",
		endAt: "2027-06-01T11:00:00Z",
		slotMin: 25,
		untimedSlots: false,
		presentations: [],
	} as unknown as PlannerSession;

	expect(sessionFormDefaults(session, "UTC", 15).slotCount).toBe(4);
});
