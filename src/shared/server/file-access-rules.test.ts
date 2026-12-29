import { describe, expect, it } from "vitest";
import type { AssignmentStatus } from "@/generated/prisma/enums";
import {
	canReadAsReviewer,
	type FileAuthzSubmission,
	isReviewFileAuthorized,
	isSubmissionFileAuthorized,
} from "./file-access-rules";

const submission = (
	overrides: Partial<FileAuthzSubmission> = {},
): FileAuthzSubmission => ({
	userId: "owner",
	authors: [{ userId: "owner" }, { userId: "coauthor" }],
	reviewAssignments: [{ reviewerId: "reviewer", round: 1, status: "PENDING" }],
	...overrides,
});

describe("canReadAsReviewer", () => {
	type Rounds = [number, AssignmentStatus][];
	const mine = (rounds: Rounds) =>
		rounds.map(([round, status]) => ({ reviewerId: "r", round, status }));

	it.each<[string, Rounds, boolean]>([
		["waiting", [[1, "PENDING"]], true],
		["late", [[1, "OVERDUE"]], true],
		["done", [[1, "COMPLETED"]], true],
		[
			"cancelled in round 1, back in 2",
			[
				[1, "CANCELLED"],
				[2, "PENDING"],
			],
			true,
		],
		["cancelled", [[1, "CANCELLED"]], false],
		[
			"done, cancelled in round 2",
			[
				[1, "COMPLETED"],
				[2, "CANCELLED"],
			],
			false,
		],
		[
			"the same, rows in reverse",
			[
				[2, "CANCELLED"],
				[1, "COMPLETED"],
			],
			false,
		],
		["never assigned", [], false],
	])("%s", (_, rounds, expected) => {
		expect(canReadAsReviewer(mine(rounds), "r")).toBe(expected);
	});

	it("is not affected by other reviewers", () => {
		const other = { reviewerId: "other", round: 2 };
		expect(
			canReadAsReviewer(
				[...mine([[1, "PENDING"]]), { ...other, status: "CANCELLED" }],
				"r",
			),
		).toBe(true);
		expect(
			canReadAsReviewer(
				[...mine([[1, "CANCELLED"]]), { ...other, status: "PENDING" }],
				"r",
			),
		).toBe(false);
	});
});

describe("isSubmissionFileAuthorized", () => {
	it("grants the owner", () => {
		expect(isSubmissionFileAuthorized(submission(), "owner")).toBe(true);
	});

	it("grants a co-author", () => {
		expect(isSubmissionFileAuthorized(submission(), "coauthor")).toBe(true);
	});

	it("grants an assigned reviewer", () => {
		expect(isSubmissionFileAuthorized(submission(), "reviewer")).toBe(true);
	});

	it("denies an unrelated user", () => {
		expect(isSubmissionFileAuthorized(submission(), "stranger")).toBe(false);
	});

	it("ignores authors with a null userId", () => {
		expect(
			isSubmissionFileAuthorized(
				submission({ authors: [{ userId: null }], reviewAssignments: [] }),
				"owner-x",
			),
		).toBe(false);
	});
});

describe("isReviewFileAuthorized", () => {
	const review = (reviewerId: string, sub = submission()) => ({
		reviewerId,
		submission: sub,
	});

	it("grants the reviewer who uploaded it", () => {
		expect(
			isReviewFileAuthorized(review("author-of-review"), "author-of-review"),
		).toBe(true);
	});

	it("grants the submission owner", () => {
		expect(isReviewFileAuthorized(review("someone"), "owner")).toBe(true);
	});

	it("grants a co-author and an assigned reviewer of the submission", () => {
		expect(isReviewFileAuthorized(review("someone"), "coauthor")).toBe(true);
		expect(isReviewFileAuthorized(review("someone"), "reviewer")).toBe(true);
	});

	it("denies an unrelated user", () => {
		expect(isReviewFileAuthorized(review("someone"), "stranger")).toBe(false);
	});
});
