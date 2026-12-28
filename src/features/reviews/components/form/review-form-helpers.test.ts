import { describe, expect, it } from "vitest";
import {
	createReviewSchema,
	type ReviewFormValues,
} from "@/features/reviews/validations";
import {
	buildReviewDefaults,
	computeReviewProgress,
} from "./review-form-helpers";

const criteria = [{ name: "novelty" }, { name: "clarity" }];

describe("buildReviewDefaults", () => {
	it("starts a new review with nothing chosen, so it cannot be submitted", () => {
		const d = buildReviewDefaults(undefined, criteria);
		expect(d).toEqual({
			decision: null,
			scores: { novelty: 0, clarity: 0 },
			confidenceLevel: 0,
			comments: "",
			privateNotes: "",
		});
		expect(computeReviewProgress(d, criteria, true)).toMatchObject({
			hasDecision: false,
			hasScores: false,
			hasConfidence: false,
			allComplete: false,
		});
		expect(
			createReviewSchema({
				enableConfidenceLevel: false,
				scoringCriteria: [],
			}).safeParse(d).success,
		).toBe(false);
	});

	it("keeps provided scores and leaves missing ones unset", () => {
		const d = buildReviewDefaults({ scores: { novelty: 5 } }, criteria);
		expect(d.scores).toEqual({ novelty: 5, clarity: 0 });
	});

	it("carries provided scalar fields", () => {
		const d = buildReviewDefaults(
			{
				decision: "REJECT",
				confidenceLevel: 4,
				comments: "good",
				privateNotes: "note",
			},
			criteria,
		);
		expect(d).toMatchObject({
			decision: "REJECT",
			confidenceLevel: 4,
			comments: "good",
			privateNotes: "note",
		});
	});

	it("leaves what an older review was not asked for unset", () => {
		const d = buildReviewDefaults(
			{ decision: "REJECT", scores: null, confidenceLevel: null },
			criteria,
		);
		expect(d).toMatchObject({
			decision: "REJECT",
			scores: { novelty: 0, clarity: 0 },
			confidenceLevel: 0,
		});
	});

	it("produces an empty scores map for zero criteria", () => {
		expect(buildReviewDefaults(undefined, []).scores).toEqual({});
	});
});

const values = (over: Partial<ReviewFormValues> = {}): ReviewFormValues => ({
	decision: "ACCEPT",
	scores: { novelty: 3, clarity: 3 },
	confidenceLevel: 3,
	comments: "",
	privateNotes: "",
	...over,
});

describe("computeReviewProgress", () => {
	it("is complete when all sections filled", () => {
		const p = computeReviewProgress(values(), criteria, true);
		expect(p.allComplete).toBe(true);
	});

	it("flags missing scores", () => {
		const p = computeReviewProgress(
			values({ scores: { novelty: 3, clarity: 0 } }),
			criteria,
			true,
		);
		expect(p.hasScores).toBe(false);
		expect(p.allComplete).toBe(false);
	});

	it("treats zero criteria as scored", () => {
		expect(computeReviewProgress(values(), [], true).hasScores).toBe(true);
	});

	it("ignores confidence when disabled", () => {
		const p = computeReviewProgress(
			values({ confidenceLevel: 0 }),
			criteria,
			false,
		);
		expect(p.hasConfidence).toBe(true);
		expect(p.allComplete).toBe(true);
	});

	it("requires confidence > 0 when enabled", () => {
		const p = computeReviewProgress(
			values({ confidenceLevel: 0 }),
			criteria,
			true,
		);
		expect(p.hasConfidence).toBe(false);
	});
});
