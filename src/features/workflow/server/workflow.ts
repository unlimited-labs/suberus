import { createActor } from "xstate";
import { env } from "@/env";
import { logActivityTx } from "@/features/activity-log/server/activity-log";
import { activityDetail } from "@/features/activity-log/types";
import { getSetting } from "@/features/settings/server/settings";
import type { SubmissionTypeConfig } from "@/features/settings/types";
import { SUBMISSION_TYPE_TO_KEY } from "@/features/settings/types";
import {
	type AssignmentEvent,
	assignmentMachine,
	getAutoTransitionEvent,
	getTransitionDescription,
	type SubmissionContext,
	type SubmissionEvent,
	submissionMachine,
	type TransitionResult,
} from "@/features/workflow";
import type { Prisma } from "@/generated/prisma/client";
import type {
	AssignmentStatus,
	ReviewDecision,
	SubmissionStatus,
	SubmissionType,
} from "@/generated/prisma/enums";
import { logger } from "@/logger.ts";
import { prisma } from "@/shared/server/db.server";
import { sendEmail } from "@/shared/server/email";
import { notifySubmissionAuthors } from "./notify-authors";
import {
	countCompletedReviews,
	DECISION_EMAIL_EVENT,
	DECISION_LETTER_TEXT,
	isReviewRoundComplete,
	reviewersDisagree,
} from "./review-completion";

/**
 * Get the caretaker editor for a submission — the editor who most recently assigned a reviewer.
 * Returns null if no editor has handled the submission.
 */
export async function getCaretakerEditor(
	submissionId: string,
): Promise<{ email: string } | null> {
	const latestAssignment = await prisma.reviewAssignment.findFirst({
		where: { submissionId, assignedBy: { not: null } },
		orderBy: { assignedAt: "desc" },
		select: { assignedBy: true },
	});

	if (!latestAssignment?.assignedBy) return null;

	return prisma.user.findUnique({
		where: { id: latestAssignment.assignedBy },
		select: { email: true },
	});
}

async function getSubmissionConfig(
	submissionType: SubmissionType,
): Promise<SubmissionTypeConfig> {
	const key = SUBMISSION_TYPE_TO_KEY[submissionType];
	return getSetting(key);
}

async function buildSubmissionContext(
	submissionId: string,
): Promise<SubmissionContext> {
	const submissionWithRelations = await prisma.submission.findUniqueOrThrow({
		where: { id: submissionId },
		include: {
			reviewAssignments: true,
		},
	});

	const currentRound = submissionWithRelations.currentRound;
	const submission = {
		...submissionWithRelations,
		reviewAssignments: submissionWithRelations.reviewAssignments.filter(
			(a) => a.round === currentRound && a.status !== "CANCELLED",
		),
	};

	const config = await getSubmissionConfig(submission.type);

	const assignedReviewersCount = submission.reviewAssignments.length;
	const completedReviewsCount = submission.reviewAssignments.filter(
		(a) => a.status === "COMPLETED",
	).length;

	return {
		submissionId,
		submissionType: submission.type,
		currentRound: submission.currentRound,
		requiresEditorDecision: config.requiresEditorDecision,
		requiredReviewers: config.requiredReviewers,
		assignedReviewersCount,
		completedReviewsCount,
	};
}

// A talk in one of these no longer belongs in the programme.
const DROPS_FROM_PROGRAMME: readonly SubmissionStatus[] = [
	"REJECTED",
	"REVISE_REQUIRED",
	"WITHDRAWN",
];

/** Moves a submission; whatever `within` writes commits or fails with the new status. */
export async function executeSubmissionTransition(
	submissionId: string,
	event: SubmissionEvent,
	triggeredBy?: string,
	reason?: string,
	within?: (
		tx: Prisma.TransactionClient,
		submission: { currentRound: number },
	) => Promise<void>,
): Promise<TransitionResult> {
	const [submission, context] = await Promise.all([
		prisma.submission.findUniqueOrThrow({ where: { id: submissionId } }),
		buildSubmissionContext(submissionId),
	]);

	const actor = createActor(submissionMachine, {
		snapshot: submissionMachine.resolveState({
			value: submission.status,
			context,
		}),
	});

	actor.start();

	const currentSnapshot = actor.getSnapshot();

	if (!currentSnapshot.can(event)) {
		actor.stop();
		logger.warn(
			`[workflow] invalid submission transition: ${event.type} from ${submission.status} (${submissionId})`,
		);
		return {
			success: false,
			fromState: submission.status,
			toState: submission.status,
			event: event.type,
			error: `Invalid transition: ${event.type} from ${submission.status}`,
		};
	}

	actor.send(event);
	const nextSnapshot = actor.getSnapshot();
	// SAFETY: the machine's state names are the SubmissionStatus members.
	const newState = String(nextSnapshot.value) as SubmissionStatus;

	const moved = await prisma.$transaction(async (tx) => {
		const updateData = {
			status: newState,
			currentRound:
				event.type === "RESUBMIT" ? submission.currentRound + 1 : undefined,
		};

		// The status was read outside: a concurrent decision must lose, not overwrite.
		const { count } = await tx.submission.updateMany({
			where: { id: submissionId, status: submission.status },
			data: updateData,
		});
		if (count === 0) return false;

		const description = getTransitionDescription(
			submission.status,
			newState,
			event.type,
		);

		await logActivityTx(tx, {
			type: "SUBMISSION_STATUS_CHANGED",
			submissionId,
			performedBy: triggeredBy,
			detail: activityDetail("SUBMISSION_STATUS_CHANGED", {
				fromStatus: submission.status,
				toStatus: newState,
				round:
					event.type === "RESUBMIT"
						? submission.currentRound + 1
						: submission.currentRound,
				event: event.type,
				reason: reason || description,
			}),
		});

		if (DROPS_FROM_PROGRAMME.includes(newState)) {
			await tx.presentationSlot.updateMany({
				where: { submissionId },
				data: { cancelled: true },
			});
		}
		await within?.(tx, submission);
		return true;
	});

	actor.stop();

	if (!moved) {
		return {
			success: false,
			fromState: submission.status,
			toState: submission.status,
			event: event.type,
			error: `"${submission.title}" changed in the meantime. Reload the page and try again.`,
		};
	}

	logger.info(
		`[workflow] submission ${submissionId}: ${submission.status} → ${newState} (${event.type})`,
	);

	return {
		success: true,
		fromState: submission.status,
		toState: newState,
		event: event.type,
	};
}

/**
 * Revert an UNDER_REVIEW submission whose current round has no active reviewers
 * back to its pre-review state (SUBMITTED on round 1, RESUBMITTED otherwise),
 * restoring the editor's desk/assignment options. No-op in any other situation.
 */
export async function revertToPreReviewIfNoReviewers(
	submissionId: string,
	triggeredBy?: string,
): Promise<TransitionResult | null> {
	const submission = await prisma.submission.findUniqueOrThrow({
		where: { id: submissionId },
		include: { reviewAssignments: true },
	});

	if (submission.status !== "UNDER_REVIEW") return null;

	const activeThisRound = submission.reviewAssignments.filter(
		(a) => a.round === submission.currentRound && a.status !== "CANCELLED",
	).length;
	if (activeThisRound > 0) return null;

	return executeSubmissionTransition(
		submissionId,
		{ type: "REVERT_NO_REVIEWERS" },
		triggeredBy,
		"Last reviewer removed — reverted to pre-review state",
	);
}

/**
 * Validate a submission transition without executing it.
 * Used when custom DB work (e.g., version creation) must be atomic with the status change.
 */
export async function validateSubmissionTransition(
	submissionId: string,
	event: SubmissionEvent,
): Promise<{ valid: boolean; error?: string }> {
	const [submission, context] = await Promise.all([
		prisma.submission.findUniqueOrThrow({ where: { id: submissionId } }),
		buildSubmissionContext(submissionId),
	]);

	const actor = createActor(submissionMachine, {
		snapshot: submissionMachine.resolveState({
			value: submission.status,
			context,
		}),
	});

	actor.start();
	const valid = actor.getSnapshot().can(event);
	actor.stop();

	return valid
		? { valid: true }
		: {
				valid: false,
				error: `Invalid transition: ${event.type} from ${submission.status}`,
			};
}

/**
 * Validate an assignment transition without executing it.
 * Used when custom DB work (e.g., review creation) must be atomic with the status change.
 */
export async function validateAssignmentTransition(
	assignmentId: string,
	event: AssignmentEvent,
): Promise<{ valid: boolean; error?: string }> {
	const assignment = await prisma.reviewAssignment.findUniqueOrThrow({
		where: { id: assignmentId },
	});

	const actor = createActor(assignmentMachine, {
		snapshot: assignmentMachine.resolveState({
			value: assignment.status,
			context: {
				assignmentId,
				submissionId: assignment.submissionId,
				reviewerId: assignment.reviewerId,
				round: assignment.round,
				deadline: assignment.deadline ?? undefined,
			},
		}),
	});

	actor.start();
	const valid = actor.getSnapshot().can(event);
	actor.stop();

	return valid
		? { valid: true }
		: {
				valid: false,
				error: `Invalid transition: ${event.type} from ${assignment.status}`,
			};
}

export async function executeAssignmentTransition(
	assignmentId: string,
	event: AssignmentEvent,
	_triggeredBy?: string,
): Promise<TransitionResult> {
	const assignment = await prisma.reviewAssignment.findUniqueOrThrow({
		where: { id: assignmentId },
	});

	const actor = createActor(assignmentMachine, {
		snapshot: assignmentMachine.resolveState({
			value: assignment.status,
			context: {
				assignmentId,
				submissionId: assignment.submissionId,
				reviewerId: assignment.reviewerId,
				round: assignment.round,
				deadline: assignment.deadline ?? undefined,
			},
		}),
	});

	actor.start();

	const currentSnapshot = actor.getSnapshot();

	if (!currentSnapshot.can(event)) {
		actor.stop();
		logger.warn(
			`[workflow] invalid assignment transition: ${event.type} from ${assignment.status} (${assignmentId})`,
		);
		return {
			success: false,
			fromState: assignment.status,
			toState: assignment.status,
			event: event.type,
			error: `Invalid transition: ${event.type} from ${assignment.status}`,
		};
	}

	actor.send(event);
	const nextSnapshot = actor.getSnapshot();
	// SAFETY: the machine's state names are the AssignmentStatus members.
	const newState = String(nextSnapshot.value) as AssignmentStatus;

	const now = new Date();
	await prisma.reviewAssignment.update({
		where: { id: assignmentId },
		data: {
			status: newState,
			completedAt: event.type === "COMPLETE" ? now : undefined,
			cancelledAt: event.type === "CANCEL" ? now : undefined,
		},
	});

	actor.stop();

	logger.info(
		`[workflow] assignment ${assignmentId}: ${assignment.status} → ${newState} (${event.type})`,
	);

	return {
		success: true,
		fromState: assignment.status,
		toState: newState,
		event: event.type,
	};
}

async function notifyCaretakerReviewsComplete(
	submissionId: string,
	submissionTitle: string,
	disagree: boolean,
): Promise<void> {
	const caretaker = await getCaretakerEditor(submissionId);
	if (!caretaker) return;

	void sendEmail("ALL_REVIEWS_COMPLETE", caretaker.email, {
		submissionTitle,
		submissionUrl: `${env.APP_BASE_URL}/admin/submissions/${submissionId}`,
		note: disagree
			? "Reviewers disagree on the decision. Manual editor decision is required."
			: "",
	});
}

async function advanceToAwaitingDecision(
	submissionId: string,
	triggeredBy?: string,
): Promise<void> {
	await executeSubmissionTransition(
		submissionId,
		{ type: "MANUAL_TRANSITION_TO_AWAITING_DECISION" },
		triggeredBy,
		"Auto-transitioned to awaiting decision after reviews complete",
	);
}

async function applyUnanimousDecision(
	submissionId: string,
	decision: ReviewDecision,
	triggeredBy?: string,
): Promise<TransitionResult> {
	const autoResult = await executeSubmissionTransition(
		submissionId,
		{ type: getAutoTransitionEvent(decision) },
		triggeredBy,
		`Auto-applied unanimous reviewer decision: ${decision}`,
	);

	if (!autoResult.success) return autoResult;

	await notifySubmissionAuthors(submissionId, DECISION_EMAIL_EVENT[decision], {
		letterToAuthor: DECISION_LETTER_TEXT[decision],
	});

	return autoResult;
}

/**
 * Reviewers can be enough before UNDER_REVIEW: the required number was lowered,
 * or two assignments were saved at once.
 */
async function startStaffedReview(
	submission: { id: string; status: SubmissionStatus },
	assigned: number,
	required: number,
	triggeredBy?: string,
): Promise<boolean> {
	const waiting =
		submission.status === "SUBMITTED" || submission.status === "RESUBMITTED";
	if (!waiting || assigned === 0 || assigned < required) return false;
	const started = await executeSubmissionTransition(
		submission.id,
		{ type: "ASSIGN_REVIEWER" },
		triggeredBy,
		"The required number of reviewers is already assigned",
	);
	return started.success;
}

export async function checkAndTriggerReviewCompletion(
	submissionId: string,
	triggeredBy?: string,
): Promise<TransitionResult | null> {
	const submissionWithRelations = await prisma.submission.findUniqueOrThrow({
		where: { id: submissionId },
		include: {
			reviewAssignments: true,
			reviews: {
				orderBy: { createdAt: "desc" },
			},
		},
	});

	const currentRound = submissionWithRelations.currentRound;
	const submission = {
		...submissionWithRelations,
		reviewAssignments: submissionWithRelations.reviewAssignments.filter(
			(a) => a.round === currentRound && a.status !== "CANCELLED",
		),
		reviews: submissionWithRelations.reviews.filter(
			(r) => r.round === currentRound,
		),
	};

	const config = await getSubmissionConfig(submission.type);
	const counts = countCompletedReviews(submission.reviewAssignments);

	const underReview =
		submission.status === "UNDER_REVIEW" ||
		(await startStaffedReview(
			submission,
			counts.assigned,
			config.requiredReviewers,
			triggeredBy,
		));
	if (!underReview) return null;

	if (!isReviewRoundComplete(counts, config.requiredReviewers)) return null;

	logger.info(
		`[workflow] all reviews complete for submission ${submissionId}, auto-transitioning`,
	);
	const result = await executeSubmissionTransition(
		submissionId,
		{ type: "ALL_REVIEWS_COMPLETE" },
		triggeredBy,
		"All reviews completed - auto-transition",
	);

	if (!result.success) return result;

	const decisions = submission.reviews.map((r) => r.decision);
	const disagree =
		!config.requiresEditorDecision && reviewersDisagree(decisions);

	await notifyCaretakerReviewsComplete(
		submissionId,
		submission.title,
		disagree,
	);

	if (config.requiresEditorDecision) {
		await advanceToAwaitingDecision(submissionId, triggeredBy);
		return result;
	}

	if (decisions.length > 0 && !disagree) {
		return applyUnanimousDecision(submissionId, decisions[0], triggeredBy);
	}

	if (disagree) {
		logger.info(
			`[workflow] reviewers disagree for submission ${submissionId}, leaving at REVIEWS_COMPLETE for editor`,
		);
	}

	return result;
}

async function cancelActiveReviewAssignments(
	submissionId: string,
	userId: string,
): Promise<void> {
	const activeAssignments = await prisma.reviewAssignment.findMany({
		where: {
			submissionId,
			status: { in: ["PENDING", "OVERDUE"] },
		},
	});

	for (const assignment of activeAssignments) {
		await executeAssignmentTransition(
			assignment.id,
			{ type: "CANCEL" },
			userId,
		);
	}
}

async function notifyOfWithdrawal(submissionId: string): Promise<void> {
	const [submission, caretaker, admins] = await Promise.all([
		prisma.submission.findUniqueOrThrow({
			where: { id: submissionId },
			include: { authors: { where: { isPresenter: true }, take: 1 } },
		}),
		getCaretakerEditor(submissionId),
		prisma.user.findMany({
			where: { role: "ADMIN", isActive: true },
			select: { email: true },
		}),
	]);

	const recipients = new Set(admins.map((a) => a.email));
	if (caretaker) recipients.add(caretaker.email);

	const presenter = submission.authors[0];
	for (const email of recipients) {
		void sendEmail("SUBMISSION_WITHDRAWN", email, {
			authorName: presenter
				? `${presenter.firstName} ${presenter.lastName}`
				: "Author",
			submissionTitle: submission.title,
			submissionUrl: `${env.APP_BASE_URL}/admin/submissions/${submissionId}`,
		});
	}
}

export async function withdrawSubmission(
	submissionId: string,
	userId: string,
	reason?: string,
): Promise<TransitionResult> {
	const [submission, user] = await Promise.all([
		prisma.submission.findUniqueOrThrow({
			where: { id: submissionId },
			select: { userId: true },
		}),
		prisma.user.findUniqueOrThrow({
			where: { id: userId },
			select: { role: true },
		}),
	]);

	const isOwner = submission.userId === userId;
	const isAdminOrEditor = user.role === "ADMIN" || user.role === "EDITOR";

	if (!isOwner && !isAdminOrEditor) {
		return {
			success: false,
			fromState: "",
			toState: "",
			event: "WITHDRAW",
			error: "Not authorized to withdraw this submission",
		};
	}

	const result = await executeSubmissionTransition(
		submissionId,
		{ type: "WITHDRAW" },
		userId,
		reason || "Author withdrew submission",
		async (tx) => {
			await logActivityTx(tx, {
				type: "SUBMISSION_WITHDRAWN",
				submissionId,
				performedBy: userId,
				detail: activityDetail("SUBMISSION_WITHDRAWN", { reason }),
			});
			await tx.exhibitor.updateMany({
				where: { submissionId, status: "PENDING" },
				data: { status: "WITHDRAWN" },
			});
		},
	);

	if (result.success) {
		await cancelActiveReviewAssignments(submissionId, userId);

		const wasHandled =
			result.fromState !== "DRAFT" && result.fromState !== "SUBMITTED";
		if (wasHandled) {
			await notifyOfWithdrawal(submissionId);
		}
	}

	return result;
}

/** Picks up submissions whose reviews were enough before anyone could notice. */
export async function completeStalledReviews(): Promise<number> {
	const candidates = await prisma.submission.findMany({
		where: {
			status: { in: ["SUBMITTED", "RESUBMITTED"] },
			reviewAssignments: { some: { status: { not: "CANCELLED" } } },
		},
		select: { id: true },
	});
	let moved = 0;
	for (const { id } of candidates) {
		if ((await checkAndTriggerReviewCompletion(id))?.success) moved++;
	}
	return moved;
}
