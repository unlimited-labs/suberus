import { describe, expect, it } from "vitest";
import {
	type PatchUserData,
	selectFeeType,
	summarizeUserChanges,
} from "./patch-user-helpers";

const base: PatchUserData = { id: "u1" };

describe("summarizeUserChanges", () => {
	it("is empty when nothing changed", () => {
		expect(summarizeUserChanges(base)).toBe("");
	});

	it("lists each changed field", () => {
		expect(
			summarizeUserChanges({
				...base,
				role: "ADMIN",
				isActive: false,
				allowLateSubmission: true,
				markFeePaid: true,
				unmarkFeePaid: true,
				verifyEmail: true,
			}),
		).toBe(
			"role=ADMIN, active=false, allowLateSubmission=true, feePaid, feeUnpaid, emailVerified",
		);
	});

	it("includes boolean false values for active/late flags", () => {
		expect(summarizeUserChanges({ ...base, isActive: false })).toBe(
			"active=false",
		);
		expect(summarizeUserChanges({ ...base, allowLateSubmission: false })).toBe(
			"allowLateSubmission=false",
		);
	});
});

describe("selectFeeType", () => {
	const full = { id: "full", name: "Full Conference Fee", amount: 250 };
	const student = { id: "student", name: "Student Fee", amount: 100 };

	it("takes the only configured type when none is named", () => {
		expect(selectFeeType([full])).toEqual({ type: full });
	});

	it("refuses to guess between several types", () => {
		const result = selectFeeType([full, student]);
		expect(result).toEqual({
			error:
				"Several fee types are configured, name one: Full Conference Fee, Student Fee",
		});
	});

	it("matches a named type", () => {
		expect(selectFeeType([full, student], "Student Fee")).toEqual({
			type: student,
		});
	});

	it("takes the id the screen sends, even when names repeat", () => {
		const twin = { ...full, id: "twin", amount: 1 };
		expect(selectFeeType([full, twin], "twin")).toEqual({ type: twin });
	});

	it("lists the valid names when the name is unknown", () => {
		expect(selectFeeType([full, student], "Retired")).toEqual({
			error:
				'Unknown fee type "Retired". Configured: Full Conference Fee, Student Fee',
		});
	});

	it("refuses to guess between two types of the same name", () => {
		expect(
			selectFeeType([full, { ...full, id: "other", amount: 1 }], full.name),
		).toEqual({
			error:
				'Several fee types are named "Full Conference Fee", rename one first',
		});
	});

	it("reports an unconfigured conference", () => {
		expect(selectFeeType([])).toEqual({ error: "No fee types are configured" });
	});
});
