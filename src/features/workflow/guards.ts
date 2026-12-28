import type {
	ReviewDecision,
	SubmissionStatus,
} from "@/generated/prisma/enums";

export function canAssignReviewer(currentStatus: SubmissionStatus): boolean {
	const validStatuses: SubmissionStatus[] = [
		"SUBMITTED",
		"UNDER_REVIEW",
		"RESUBMITTED",
	];
	return validStatuses.includes(currentStatus);
}

const BEFORE_DECISION: readonly SubmissionStatus[] = [
	"SUBMITTED",
	"RESUBMITTED",
	"UNDER_REVIEW",
	"REVIEWS_COMPLETE",
	"AWAITING_DECISION",
];

/** Submitted, and the current round has no decision yet. */
export function isBeforeDecision(status: SubmissionStatus): boolean {
	return BEFORE_DECISION.includes(status);
}

export function isActiveInRound(
	assignment: { round: number; status: string },
	round: number,
): boolean {
	return assignment.round === round && assignment.status !== "CANCELLED";
}

/** Late from the moment the deadline passes; the nightly task marks the status a day later. */
export function isAssignmentOverdue(
	{ status, deadline }: { status: string; deadline: Date | null },
	now = new Date(),
): boolean {
	return (
		status === "OVERDUE" ||
		(status === "PENDING" && deadline !== null && deadline < now)
	);
}

export function hasMinReviewers(assigned: number, required: number): boolean {
	return assigned >= required;
}

export function hasNoActiveReviewers(assigned: number): boolean {
	return assigned === 0;
}

export function allReviewsComplete(
	assigned: number,
	completed: number,
	required: number,
): boolean {
	return completed >= assigned && assigned >= required;
}

export function getAutoTransitionEvent(
	decision: ReviewDecision,
): "AUTO_ACCEPT" | "AUTO_CONDITIONAL" | "AUTO_REVISE" | "AUTO_REJECT" {
	switch (decision) {
		case "ACCEPT":
			return "AUTO_ACCEPT";
		case "ACCEPT_WITH_MINOR_REVISIONS":
			return "AUTO_CONDITIONAL";
		case "REVISE_AND_RESUBMIT":
			return "AUTO_REVISE";
		case "REJECT":
			return "AUTO_REJECT";
	}
}
