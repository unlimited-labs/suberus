import type { AssignmentStatus } from "@/generated/prisma/enums";

export interface ReviewerAccessAssignment {
	reviewerId: string;
	round: number;
	status: AssignmentStatus;
}

export const reviewerAccessSelect = {
	reviewerId: true,
	round: true,
	status: true,
} as const;

export interface FileAuthzSubmission {
	userId: string;
	authors: { userId: string | null }[];
	reviewAssignments: ReviewerAccessAssignment[];
}

/**
 * The latest round decides: a completed review can't be cancelled, so an earlier
 * one must not keep the submission open to someone removed later.
 */
export function canReadAsReviewer(
	assignments: ReviewerAccessAssignment[],
	userId: string,
): boolean {
	const [latest] = assignments
		.filter((a) => a.reviewerId === userId)
		.sort((a, b) => b.round - a.round);
	return latest !== undefined && latest.status !== "CANCELLED";
}

export function isSubmissionAuthor(
	submission: FileAuthzSubmission,
	userId: string,
): boolean {
	return (
		submission.userId === userId ||
		submission.authors.some((a) => a.userId === userId)
	);
}

export function isSubmissionFileAuthorized(
	submission: FileAuthzSubmission,
	userId: string,
): boolean {
	if (isSubmissionAuthor(submission, userId)) return true;
	return canReadAsReviewer(submission.reviewAssignments, userId);
}

export function isReviewFileAuthorized(
	review: { reviewerId: string; submission: FileAuthzSubmission },
	userId: string,
): boolean {
	if (review.reviewerId === userId) return true;
	return isSubmissionFileAuthorized(review.submission, userId);
}
