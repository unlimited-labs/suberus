import { z } from "zod";
import { env } from "@/env";
import {
	logActivity,
	logActivityTx,
} from "@/features/activity-log/server/activity-log";
import { activityDetail } from "@/features/activity-log/types";
import { reviewAttachmentName } from "@/features/reviews/server/blind-file";
import { getSetting } from "@/features/settings/server/settings";
import {
	SUBMISSION_TYPE_TO_KEY,
	type SubmissionTypeConfig,
} from "@/features/settings/types";
import type { CreateSubmissionInput } from "@/features/submissions/validations";
import { isBeforeDecision } from "@/features/workflow/guards";
import { replaceSubmissionAuthors } from "@/features/workflow/server/submission-authors";
import { executeSubmissionTransition } from "@/features/workflow/server/workflow";
import type { EditorDecision, Prisma } from "@/generated/prisma/client";
import type {
	EditorDecisionType,
	SubmissionType,
} from "@/generated/prisma/enums";
import { SubmissionStatus } from "@/generated/prisma/enums";
import { logger } from "@/logger.ts";
import { type FileSummary, fileSummarySelect } from "@/shared/lib/file-summary";
import { personName } from "@/shared/lib/person-name";
import { prisma } from "@/shared/server/db.server";
import { sendEmail } from "@/shared/server/email";
import type { Author } from "@/shared/types/author";
import {
	describeIssues,
	validateSubmissionInput,
} from "./submission-validation";

interface CreateSubmissionResult {
	id: string;
	success: boolean;
}

/**
 * Replace a submission's canonical keywords (delete + upsert). Returns the
 * canonical, de-duplicated keyword names. Caller MUST run inside a transaction.
 */
export async function replaceSubmissionKeywords(
	tx: Prisma.TransactionClient,
	submissionId: string,
	keywords: string[],
): Promise<string[]> {
	await tx.submissionKeyword.deleteMany({ where: { submissionId } });

	const uniqueKeywordNames = Array.from(new Set(keywords));
	const keywordIds: string[] = [];
	const names: string[] = [];
	for (const name of uniqueKeywordNames) {
		const keyword = await tx.keyword.upsert({
			where: { name },
			update: {},
			create: { name },
		});
		keywordIds.push(keyword.id);
		names.push(keyword.name);
	}

	await Promise.all(
		keywordIds.map((keywordId) =>
			tx.submissionKeyword.create({
				data: { submissionId, keywordId },
			}),
		),
	);

	return names;
}

/**
 * Freeze the author composition + keyword set onto a version for history/diff.
 * Snapshots are immutable; affiliation and presenter are denormalized so later
 * renames/repointing never rewrite history. Caller MUST run inside a transaction.
 */
export async function writeVersionSnapshot(
	tx: Prisma.TransactionClient,
	versionId: string,
	authors: Author[],
	keywordNames: string[],
): Promise<void> {
	if (authors.length > 0) {
		await tx.submissionVersionAuthor.createMany({
			data: authors.map((a, index) => ({
				versionId,
				firstName: a.firstName,
				lastName: a.lastName,
				email: a.email,
				affiliation: a.affiliationName,
				orderIndex: index,
				isPresenter: a.isPresenter,
			})),
		});
	}
	if (keywordNames.length > 0) {
		await tx.submissionVersionKeyword.createMany({
			data: keywordNames.map((name) => ({ versionId, name })),
		});
	}
}

async function notifySubmissionReceived(submissionId: string): Promise<void> {
	const [submission, contactEmail] = await Promise.all([
		prisma.submission.findUniqueOrThrow({
			where: { id: submissionId },
			select: { title: true, authors: { orderBy: { orderIndex: "asc" } } },
		}),
		getSetting("CONTACT_EMAIL"),
	]);
	const presenter = submission.authors.find((a) => a.isPresenter);
	if (presenter) {
		void sendEmail("SUBMISSION_RECEIVED", presenter.email, {
			authorName: `${presenter.firstName} ${presenter.lastName}`,
			submissionTitle: submission.title,
			submissionUrl: `${env.APP_BASE_URL}/submissions/${submissionId}`,
		});
	}
	if (contactEmail) {
		void sendEmail("NEW_SUBMISSION_NOTIFY", contactEmail, {
			submissionTitle: submission.title,
			authors: submission.authors
				.map((a) => `${a.firstName} ${a.lastName}`)
				.join(", "),
			submissionUrl: `${env.APP_BASE_URL}/admin/submissions/${submissionId}`,
		});
	}
}

export async function createNewSubmission(
	data: CreateSubmissionInput,
	userId: string,
	isDraft = false,
	performedById: string = userId,
): Promise<CreateSubmissionResult> {
	const submission = await prisma.$transaction(async (tx) => {
		const initialStatus = isDraft ? "DRAFT" : "SUBMITTED";
		const submission = await tx.submission.create({
			data: {
				type: data.type,
				title: data.title,
				content: data.content,
				acknowledgment: data.acknowledgment?.trim() || null,
				status: initialStatus,
				userId,
				trackId: data.trackId || null,
			},
		});

		const version = await tx.submissionVersion.create({
			data: {
				submissionId: submission.id,
				version: 1,
				title: data.title,
				content: data.content,
			},
		});

		await tx.submission.update({
			where: { id: submission.id },
			data: { currentVersionId: version.id },
		});

		await replaceSubmissionAuthors(tx, submission.id, data.authors);
		const keywordNames = await replaceSubmissionKeywords(
			tx,
			submission.id,
			data.keywords,
		);

		await writeVersionSnapshot(tx, version.id, data.authors, keywordNames);

		await logActivityTx(tx, {
			type: "SUBMISSION_CREATED",
			submissionId: submission.id,
			performedBy: performedById,
			detail: activityDetail("SUBMISSION_CREATED", {
				title: data.title,
				submissionType: data.type,
				isDraft,
			}),
		});

		return submission;
	});

	if (!isDraft) await notifySubmissionReceived(submission.id);

	logger.info(
		`[submission] created ${submission.id} type=${data.type}${isDraft ? " (draft)" : ""}`,
	);

	return { id: submission.id, success: true };
}

export interface UserSubmission {
	id: string;
	title: string;
	type: SubmissionType;
	status: SubmissionStatus;
	currentRound: number;
	currentVersion: number;
	createdAt: Date;
	updatedAt: Date;
	role: "author" | "coauthor";
}

export interface UserSubmissionAuthor {
	firstName: string;
	lastName: string;
	email: string;
	affiliation: string;
	isPresenter: boolean;
}

/** The activity-log detail fields this view reads; everything else is ignored. */
const activityDetailSchema = z.object({
	isDraft: z.boolean().optional(),
	fromStatus: z.enum(SubmissionStatus).optional(),
	toStatus: z.enum(SubmissionStatus).optional(),
});

/** Author-facing: no performer or reason, auto-transitions are logged under the last reviewer. */
export interface UserSubmissionStatusHistory {
	id: string;
	submissionId: string;
	status: SubmissionStatus;
	timestamp: Date;
}

export interface UserSubmissionReview {
	id: string;
	submissionId: string;
	round: number;
	reviewerName: string;
	scores: Record<string, number> | null;
	comments: string | null;
	attachment: {
		id: string;
		fileName: string;
		originalName: string;
		size: number;
	} | null;
	createdAt: Date;
}

/** Author-facing: the editor's internal reasoning must stay out. */
export interface UserSubmissionDecision {
	id: string;
	submissionId: string;
	decision: EditorDecisionType;
	letterToAuthor: string | null;
	revisionsRequired?: string[];
	conditions?: string[];
	createdAt: Date;
}

export interface UserSubmissionVersion {
	id: string;
	submissionId: string;
	version: number;
	title: string;
	content: string;
	comment: string | null;
	authors: UserSubmissionAuthor[];
	keywords: string[];
	file: FileSummary | null;
	createdAt: Date;
}

export interface SubmissionDetail {
	submission: UserSubmission & {
		content: string;
		acknowledgment: string | null;
		trackId: string | null;
		authors: UserSubmissionAuthor[];
		keywords: string[];
	};
	/** Upload rules of the submission's own type, active or not: switching a type off closes only new submissions. */
	typeConfig: Pick<
		SubmissionTypeConfig,
		"contentFormat" | "allowedExtensions" | "maxFileSizeMb"
	>;
	statusHistory: UserSubmissionStatusHistory[];
	reviews: UserSubmissionReview[];
	decision: UserSubmissionDecision | null;
	versions: UserSubmissionVersion[];
}

export const authorSnapshotQuery = {
	select: {
		firstName: true,
		lastName: true,
		email: true,
		affiliation: true,
		isPresenter: true,
	},
	orderBy: { orderIndex: "asc" },
} as const;

/** Where clause for submissions accessible by a user (owned or co-authored).
 * INVITED placeholders belong to the programme, never to their owning admin. */
function userAccessFilter(userId: string) {
	return {
		type: { not: "INVITED" as const },
		OR: [{ userId }, { authors: { some: { userId } } }],
	};
}

export async function getSubmissionsForUser(
	userId: string,
): Promise<UserSubmission[]> {
	const submissions = await prisma.submission.findMany({
		where: userAccessFilter(userId),
		include: {
			currentVersion: { select: { version: true } },
		},
		orderBy: { updatedAt: "desc" },
	});

	return submissions.map((s) => ({
		id: s.id,
		title: s.title,
		type: s.type,
		status: s.status,
		currentRound: s.currentRound,
		currentVersion: s.currentVersion?.version ?? 1,
		createdAt: s.createdAt,
		updatedAt: s.updatedAt,
		role: s.userId === userId ? ("author" as const) : ("coauthor" as const),
	}));
}

const STATUS_AFTER_DECISION = {
	ACCEPT: "ACCEPTED",
	CONDITIONALLY_ACCEPT: "CONDITIONALLY_ACCEPTED",
	REVISE_AND_RESUBMIT: "REVISE_REQUIRED",
	REJECT: "REJECTED",
} satisfies Record<EditorDecisionType, SubmissionStatus>;

/** An override or a later decision by reviewers leaves the editor's old record in place. */
function standingDecision(
	submission: { status: SubmissionStatus; currentRound: number },
	latest: EditorDecision | undefined,
): UserSubmissionDecision | null {
	if (
		!latest ||
		latest.round !== submission.currentRound ||
		STATUS_AFTER_DECISION[latest.decision] !== submission.status
	) {
		return null;
	}
	return {
		id: latest.id,
		submissionId: latest.submissionId,
		decision: latest.decision,
		letterToAuthor: latest.letterToAuthor,
		createdAt: latest.createdAt,
	};
}

/** A withdrawal decides nothing: what was hidden before it stays hidden. */
function isRoundDecided(
	status: SubmissionStatus,
	activityLog: { detail: unknown }[],
): boolean {
	if (status !== "WITHDRAWN") return !isBeforeDecision(status);
	return activityLog.some(({ detail }) => {
		const { data } = activityDetailSchema.safeParse(detail);
		return (
			data?.toStatus === "WITHDRAWN" &&
			!!data.fromStatus &&
			!isBeforeDecision(data.fromStatus)
		);
	});
}

export async function getSubmissionById(
	submissionId: string,
	userId: string,
): Promise<SubmissionDetail | null> {
	const submission = await prisma.submission.findFirst({
		where: { id: submissionId, ...userAccessFilter(userId) },
		include: {
			currentVersion: true,
			authors: {
				include: { affiliation: true },
				orderBy: { orderIndex: "asc" },
			},
			keywords: {
				include: { keyword: true },
			},
			activityLog: {
				where: {
					type: {
						in: [
							"SUBMISSION_CREATED",
							"SUBMISSION_DRAFT_SUBMITTED",
							"SUBMISSION_STATUS_CHANGED",
							"SUBMISSION_WITHDRAWN",
							"SUBMISSION_RESUBMITTED",
						],
					},
				},
				orderBy: { createdAt: "asc" },
			},
			reviews: {
				include: {
					reviewer: {
						select: { firstName: true, lastName: true },
					},
				},
				orderBy: { createdAt: "desc" },
			},
			editorDecisions: {
				orderBy: { createdAt: "desc" },
				take: 1,
			},
			versions: {
				include: {
					file: {
						select: fileSummarySelect,
					},
					authorsSnapshot: authorSnapshotQuery,
					keywordsSnapshot: true,
				},
				orderBy: { version: "asc" },
			},
		},
	});

	if (!submission) return null;

	const authors: UserSubmissionAuthor[] = submission.authors.map((a) => ({
		firstName: a.firstName,
		lastName: a.lastName,
		email: a.email,
		affiliation: a.affiliation?.name ?? "",
		isPresenter: a.isPresenter,
	}));

	const keywords = submission.keywords.map((k) => k.keyword.name);

	const statusHistory: UserSubmissionStatusHistory[] =
		submission.activityLog.map((h) => {
			const detail = activityDetailSchema.safeParse(h.detail).data ?? {};

			let status: SubmissionStatus;
			switch (h.type) {
				case "SUBMISSION_CREATED":
					status = detail.isDraft ? "DRAFT" : "SUBMITTED";
					break;
				case "SUBMISSION_DRAFT_SUBMITTED":
					status = "SUBMITTED";
					break;
				case "SUBMISSION_RESUBMITTED":
					status = "RESUBMITTED";
					break;
				case "SUBMISSION_WITHDRAWN":
					status = "WITHDRAWN";
					break;
				default:
					status = detail.toStatus ?? "SUBMITTED";
			}

			return {
				id: h.id,
				submissionId: h.submissionId ?? "",
				status,
				timestamp: h.createdAt,
			};
		});

	// In OPEN mode, authors can see reviewer identities
	const configKey = SUBMISSION_TYPE_TO_KEY[submission.type];
	const config = await getSetting(configKey);
	const isOpenReview = config.reviewMode === "OPEN";

	const showCurrentRound = isRoundDecided(
		submission.status,
		submission.activityLog,
	);
	const visibleReviews = submission.reviews.filter(
		(r) => showCurrentRound || r.round < submission.currentRound,
	);

	const reviewAttachments = await prisma.file.findMany({
		where: {
			entityType: "REVIEW",
			entityId: { in: visibleReviews.map((r) => r.id) },
			type: "REVIEW_ATTACHMENT",
		},
		select: {
			id: true,
			entityId: true,
			fileName: true,
			originalName: true,
			size: true,
		},
	});
	const attachmentByReviewId = new Map(
		reviewAttachments.map((a) => [a.entityId, a]),
	);

	const reviews: UserSubmissionReview[] = visibleReviews.map((r, index) => {
		const att = attachmentByReviewId.get(r.id);
		// SAFETY: scores is written only by the review form, which stores criterion -> number.
		const reviewScores = (r.scores as Record<string, number>) ?? null;
		return {
			id: r.id,
			submissionId: r.submissionId,
			round: r.round,
			reviewerName: isOpenReview
				? personName(r.reviewer) || `Reviewer ${index + 1}`
				: `Reviewer ${index + 1}`,
			scores: config.enableScoring ? reviewScores : null,
			comments: r.comments,
			attachment: att
				? {
						id: att.id,
						fileName: isOpenReview
							? att.fileName
							: reviewAttachmentName(att.fileName),
						originalName: isOpenReview
							? att.originalName
							: reviewAttachmentName(att.originalName),
						size: att.size,
					}
				: null,
			createdAt: r.createdAt,
		};
	});

	const decision = standingDecision(submission, submission.editorDecisions[0]);

	const versions: UserSubmissionVersion[] = submission.versions.map((v) => ({
		id: v.id,
		submissionId: v.submissionId,
		version: v.version,
		title: v.title,
		content: v.content,
		comment: v.comment,
		// Per-version frozen snapshot; fall back to current for legacy rows
		authors: v.authorsSnapshot.length > 0 ? v.authorsSnapshot : authors,
		keywords:
			v.keywordsSnapshot.length > 0
				? v.keywordsSnapshot.map((k) => k.name)
				: keywords,
		file: v.file,
		createdAt: v.createdAt,
	}));

	return {
		submission: {
			id: submission.id,
			title: submission.currentVersion?.title ?? submission.title,
			type: submission.type,
			status: submission.status,
			currentRound: submission.currentRound,
			currentVersion: submission.currentVersion?.version ?? 1,
			createdAt: submission.createdAt,
			updatedAt: submission.updatedAt,
			content: submission.currentVersion?.content ?? submission.content,
			acknowledgment: submission.acknowledgment,
			trackId: submission.trackId,
			authors,
			keywords,
			role: submission.userId === userId ? "author" : "coauthor",
		},
		typeConfig: {
			contentFormat: config.contentFormat,
			allowedExtensions: config.allowedExtensions,
			maxFileSizeMb: config.maxFileSizeMb,
		},
		statusHistory,
		reviews,
		decision,
		versions,
	};
}

/** Update a draft submission (DRAFT or SUBMITTED status) */
export async function updateDraftSubmission(
	submissionId: string,
	userId: string,
	data: CreateSubmissionInput,
): Promise<{ success: boolean; error?: string }> {
	const submission = await prisma.submission.findFirst({
		where: { id: submissionId, userId },
		include: { currentVersion: true },
	});

	if (!submission) {
		return { success: false, error: "Submission not found" };
	}

	if (submission.status !== "DRAFT") {
		return {
			success: false,
			error: "Can only edit submissions in DRAFT status",
		};
	}

	await prisma.$transaction((tx) =>
		applyInPlaceSubmissionEdit(tx, submission, data),
	);

	logger.info(`[submission] updated draft ${submissionId}`);

	return { success: true };
}

/**
 * In-place edit of a submission's current version: core fields, version
 * title/content, canonical authors/keywords, and the current version's frozen
 * snapshot. Does NOT create a new version. Caller MUST run inside a transaction.
 */
async function applyInPlaceSubmissionEdit(
	tx: Prisma.TransactionClient,
	submission: { id: string; currentVersion: { id: string } | null },
	data: CreateSubmissionInput,
): Promise<void> {
	await tx.submission.update({
		where: { id: submission.id },
		data: {
			type: data.type,
			title: data.title,
			content: data.content,
			acknowledgment: data.acknowledgment?.trim() || null,
			trackId: data.trackId || null,
		},
	});

	if (submission.currentVersion) {
		await tx.submissionVersion.update({
			where: { id: submission.currentVersion.id },
			data: { title: data.title, content: data.content },
		});
	}

	await replaceSubmissionAuthors(tx, submission.id, data.authors);
	const keywordNames = await replaceSubmissionKeywords(
		tx,
		submission.id,
		data.keywords,
	);

	if (submission.currentVersion) {
		await tx.submissionVersionAuthor.deleteMany({
			where: { versionId: submission.currentVersion.id },
		});
		await tx.submissionVersionKeyword.deleteMany({
			where: { versionId: submission.currentVersion.id },
		});
		await writeVersionSnapshot(
			tx,
			submission.currentVersion.id,
			data.authors,
			keywordNames,
		);
	}
}

/**
 * Admin/editor in-place edit at ANY stage and for any status — no ownership or
 * DRAFT gate. Mutates the current version; never creates a new version.
 */
export async function adminEditSubmission(
	submissionId: string,
	adminUserId: string,
	data: CreateSubmissionInput,
): Promise<{ success: boolean; error?: string }> {
	const submission = await prisma.submission.findFirst({
		where: { id: submissionId },
		include: { currentVersion: true },
	});

	if (!submission) {
		return { success: false, error: "Submission not found" };
	}

	await prisma.$transaction((tx) =>
		applyInPlaceSubmissionEdit(tx, submission, data),
	);

	await logActivity({
		type: "SUBMISSION_EDITED",
		submissionId,
		performedBy: adminUserId,
	});

	logger.info(`[submission] admin edited ${submissionId}`);

	return { success: true };
}

/** Statuses that do NOT consume a per-user submission slot. */
const LIMIT_EXEMPT_STATUSES: SubmissionStatus[] = [
	"DRAFT",
	"WITHDRAWN",
	"REJECTED",
];

/**
 * Per-user, per-type submission cap (admin-configurable, 0 = unlimited).
 * Counts only submissions the user OWNS (Submission.userId) — co-authorships are
 * unrestricted. EXHIBITOR is not capped (separate flow). Returns an error message
 * when the user is at/over the limit, or null when allowed.
 */
export async function checkSubmissionLimit(
	userId: string,
	type: SubmissionType,
): Promise<string | null> {
	const { maxSubmissionsPerUser: max } = await getSetting(
		SUBMISSION_TYPE_TO_KEY[type],
	);
	if (!max || max <= 0) return null;
	const current = await prisma.submission.count({
		where: { userId, type, status: { notIn: LIMIT_EXEMPT_STATUSES } },
	});
	return current >= max
		? `You have reached the maximum of ${max} submission(s) for this type.`
		: null;
}

/** What binds an author but not an organizer acting for one. */
async function checkAuthorMaySubmit(
	userId: string,
	type: SubmissionType,
): Promise<string | null> {
	const { isActive } = await getSetting(SUBMISSION_TYPE_TO_KEY[type]);
	return isActive
		? checkSubmissionLimit(userId, type)
		: "This submission type no longer accepts new submissions. Change the type or contact the organizers.";
}

export async function submitDraft(
	submissionId: string,
	userId: string,
	options: { onBehalf?: boolean; performedById?: string } = {},
): Promise<{ success: boolean; error?: string }> {
	const { onBehalf = false, performedById = userId } = options;
	const submission = await prisma.submission.findFirst({
		where: { id: submissionId, userId },
		include: {
			currentVersion: { select: { fileId: true } },
			authors: {
				orderBy: { orderIndex: "asc" },
				include: { affiliation: { select: { name: true } } },
			},
			keywords: { select: { keyword: { select: { name: true } } } },
		},
	});

	if (!submission) {
		return { success: false, error: "Submission not found" };
	}

	if (submission.status !== "DRAFT") {
		return { success: false, error: "Submission is not a draft" };
	}

	if (!onBehalf) {
		const refusal = await checkAuthorMaySubmit(userId, submission.type);
		if (refusal) return { success: false, error: refusal };
	}

	// FILE submissions must have a file attached before they can be submitted.
	const config = await getSetting(SUBMISSION_TYPE_TO_KEY[submission.type]);
	if (config.contentFormat === "FILE" && !submission.currentVersion?.fileId) {
		return { success: false, error: "A file is required before submitting." };
	}

	// A draft may be saved half-filled, so this is the last look before review.
	const incomplete = await validateSubmissionInput({
		type: submission.type,
		title: submission.title,
		content: submission.content,
		acknowledgment: submission.acknowledgment,
		authors: submission.authors.map((a) => ({
			...a,
			affiliationName: a.affiliation?.name ?? "",
		})),
		keywords: submission.keywords.map((k) => k.keyword.name),
		trackId: submission.trackId,
	});
	if (incomplete) {
		return {
			success: false,
			error: `Complete the draft before submitting: ${describeIssues(incomplete)}`,
		};
	}

	const result = await executeSubmissionTransition(
		submissionId,
		{ type: "SUBMIT" },
		performedById,
		"Author submitted draft",
	);

	if (!result.success) {
		return { success: false, error: result.error ?? "Failed to submit draft" };
	}

	await logActivity({
		type: "SUBMISSION_DRAFT_SUBMITTED",
		submissionId,
		performedBy: performedById,
	});

	logger.info(`[submission] submitted draft ${submissionId}`);

	await notifySubmissionReceived(submissionId);

	return { success: true };
}
