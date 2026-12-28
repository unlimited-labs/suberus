import {
	type LogActivityParams,
	logActivityTx,
} from "@/features/activity-log/server/activity-log";
import { activityDetail } from "@/features/activity-log/types";
import type { SubmissionEvent, TransitionResult } from "@/features/workflow";
import type {
	EditorDecisionType,
	EmailEventType,
} from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import { notifySubmissionAuthors } from "./notify-authors";
import { executeSubmissionTransition } from "./workflow";

const DECISION_EMAIL = {
	ACCEPT: "DECISION_ACCEPTED",
	CONDITIONALLY_ACCEPT: "DECISION_CONDITIONALLY_ACCEPTED",
	REVISE_AND_RESUBMIT: "DECISION_REVISE_REQUIRED",
	REJECT: "DECISION_REJECTED",
} satisfies Record<EditorDecisionType, EmailEventType>;

const EDITOR_EVENT = {
	ACCEPT: "EDITOR_ACCEPT",
	CONDITIONALLY_ACCEPT: "EDITOR_CONDITIONAL",
	REVISE_AND_RESUBMIT: "EDITOR_REVISE",
	REJECT: "EDITOR_REJECT",
} as const satisfies Record<EditorDecisionType, SubmissionEvent["type"]>;

interface EditorDecisionInput {
	submissionId: string;
	editorId: string;
	event: SubmissionEvent;
	decision: EditorDecisionType;
	/** Internal; never shown to authors. */
	reasoning?: string;
	letterToAuthor?: string;
	activity: LogActivityParams;
}

/** Status, decision record and activity entry commit together; then the authors hear. */
async function decide(input: EditorDecisionInput): Promise<TransitionResult> {
	const { submissionId, editorId, decision, reasoning, letterToAuthor } = input;

	const result = await executeSubmissionTransition(
		submissionId,
		input.event,
		editorId,
		reasoning || `Editor decision: ${decision}`,
		async (tx, { currentRound }) => {
			const reviews = await tx.review.findMany({
				where: { submissionId, round: currentRound },
				select: { id: true },
			});
			await tx.editorDecision.create({
				data: {
					submissionId,
					editorId,
					round: currentRound,
					decision,
					reasoning,
					letterToAuthor,
					basedOnReviews: reviews.map((r) => r.id),
				},
			});
			await logActivityTx(tx, {
				...input.activity,
				submissionId,
				performedBy: editorId,
			});
		},
	);

	if (result.success) {
		await notifySubmissionAuthors(submissionId, DECISION_EMAIL[decision], {
			letterToAuthor: letterToAuthor ?? "",
		});
	}
	return result;
}

// Exhibitor entries are decided via the exhibitor approval flow, which also
// updates Exhibitor.status and notifies the exhibitor — block direct desk
// decisions and overrides at the API and MCP surfaces (the exhibitor flow calls
// the lib functions directly, so it is unaffected by this guard).
export async function exhibitorGuard(
	submissionId: string,
): Promise<TransitionResult | null> {
	const submission = await prisma.submission.findUnique({
		where: { id: submissionId },
		select: { type: true, status: true },
	});
	if (submission?.type !== "EXHIBITOR" && submission?.type !== "INVITED") {
		return null;
	}
	return {
		success: false,
		fromState: submission.status,
		toState: submission.status,
		event: "BLOCKED",
		error:
			submission.type === "EXHIBITOR"
				? "Exhibitor entries are decided via the exhibitor approval flow, not desk decisions"
				: "Invited talks are managed in the programme planner and have no decision",
	};
}

export function deskAcceptSubmission(
	submissionId: string,
	editorId: string,
	reason: string,
): Promise<TransitionResult> {
	return decide({
		submissionId,
		editorId,
		event: { type: "DESK_ACCEPT", reason },
		decision: "ACCEPT",
		reasoning: reason,
		letterToAuthor: reason,
		activity: {
			type: "DECISION_DESK_ACCEPT",
			detail: activityDetail("DECISION_DESK_ACCEPT", { reason }),
		},
	});
}

export function deskRejectSubmission(
	submissionId: string,
	editorId: string,
	reason: string,
): Promise<TransitionResult> {
	return decide({
		submissionId,
		editorId,
		event: { type: "DESK_REJECT", reason },
		decision: "REJECT",
		reasoning: reason,
		letterToAuthor: reason,
		activity: {
			type: "DECISION_DESK_REJECT",
			detail: activityDetail("DECISION_DESK_REJECT", { reason }),
		},
	});
}

export function submitEditorDecision(
	submissionId: string,
	editorId: string,
	decision: EditorDecisionType,
	reasoning?: string,
	letterToAuthor?: string,
): Promise<TransitionResult> {
	return decide({
		submissionId,
		editorId,
		event: { type: EDITOR_EVENT[decision] },
		decision,
		reasoning,
		letterToAuthor,
		activity: {
			type: "DECISION_SUBMITTED",
			detail: activityDetail("DECISION_SUBMITTED", { decision, reasoning }),
		},
	});
}

export function confirmConditionsMet(
	submissionId: string,
	editorId: string,
	reasoning: string,
): Promise<TransitionResult> {
	return decide({
		submissionId,
		editorId,
		event: { type: "CONFIRM_CONDITIONS_MET" },
		decision: "ACCEPT",
		reasoning,
		letterToAuthor: reasoning,
		activity: {
			type: "DECISION_SUBMITTED",
			detail: activityDetail("DECISION_SUBMITTED", {
				decision: "ACCEPT",
				reasoning,
			}),
		},
	});
}

export async function overrideDecision(
	submissionId: string,
	editorId: string,
	reasoning: string,
): Promise<TransitionResult> {
	const result = await executeSubmissionTransition(
		submissionId,
		{ type: "EDITOR_OVERRIDE" },
		editorId,
		reasoning,
		(tx) =>
			logActivityTx(tx, {
				type: "DECISION_OVERRIDE",
				submissionId,
				performedBy: editorId,
				detail: activityDetail("DECISION_OVERRIDE", { reasoning }),
			}),
	);

	if (result.success) {
		await notifySubmissionAuthors(submissionId, "DECISION_OVERRIDDEN", {
			previousDecision: result.fromState,
		});
	}
	return result;
}
