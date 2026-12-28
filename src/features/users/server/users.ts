import { compareDesc } from "date-fns";
import type { z } from "zod";
import {
	logActivity,
	logActivityTx,
} from "@/features/activity-log/server/activity-log";
import { updateUserAuditingBilling } from "@/features/activity-log/server/billing-change-audit";
import { activityDetail } from "@/features/activity-log/types";
import { revokeUserAccess } from "@/features/auth/server/revoke-access";
import { sendSecurityNotice } from "@/features/auth/server/security-notice";
import { userDocumentKeys } from "@/features/documents/server/storage-keys";
import {
	billingColumnsToDb,
	type InvoiceState,
	invoiceState,
} from "@/features/settings/billing-details-rules";
import { getSetting } from "@/features/settings/server/settings";
import {
	checkVatId,
	checkVatIdInBackground,
} from "@/features/settings/server/vat-id-check";
import type {
	feeMarkPaidInput,
	userBulkActionInput,
	userProfilePatchInput,
	usersListInput,
} from "@/features/users/validations";
import type { Prisma, VatIdCheck } from "@/generated/prisma/client";
import type {
	SubmissionStatus,
	SubmissionType,
	UserRole,
} from "@/generated/prisma/enums";
import { logger } from "@/logger.ts";
import type { BillingChanges } from "@/shared/lib/billing-changes";
import { normalizeVatIdOrThrow } from "@/shared/lib/vat-id";
import { upsertAffiliation } from "@/shared/server/affiliations";
import { prisma } from "@/shared/server/db.server";
import { linkCoAuthorsByEmail } from "@/shared/server/link-coauthors";
import { deleteFile } from "@/shared/server/storage";
import { billingChangesAfterPayment } from "./billing-after-payment";
import {
	extractFeePayment,
	type PatchUserData,
	selectFeeType,
	summarizeUserChanges,
} from "./patch-user-helpers";
import {
	listVatIdConsultations,
	type VatIdConsultationSummary,
} from "./vat-id-consultations";

export type { PatchUserData } from "./patch-user-helpers";

export type SubmissionInvolvementRole = "author" | "coauthor";

export type SubmissionRoleStatus = "draft" | "submitted" | "accepted";

export interface SubmissionRoleSummary {
	type: SubmissionType;
	role: SubmissionInvolvementRole;
	status: SubmissionRoleStatus;
	count: number;
}

export interface AdminUserSubmission {
	id: string;
	sequentialNumber: number;
	title: string;
	type: SubmissionType;
	status: SubmissionStatus;
	role: SubmissionInvolvementRole;
	updatedAt: Date;
}

export interface AdminUser {
	id: string;
	email: string;
	firstName: string | null;
	lastName: string | null;
	title: string | null;
	affiliation: string | null;
	affiliationId: string | null;
	orcid: string | null;
	billingText: string | null;
	billingOrganization: string | null;
	billingStreet: string | null;
	billingPostalCode: string | null;
	billingCity: string | null;
	vatId: string | null;
	country: string | null;
	needInvoice: boolean;
	role: UserRole;
	isActive: boolean;
	allowLateSubmission: boolean;
	emailVerified: boolean;
	createdAt: Date;
	lastLoginAt: Date | null;
	fee: {
		id: string;
		userId: string;
		paid: boolean;
		type: string;
		amount: number | null;
		currency: string | null;
		paidAt: Date | null;
	} | null;
	submissionRoles: SubmissionRoleSummary[];
	surveyAnswers: { questionId: string; value: string }[];
	invoiceState: InvoiceState;
	vatIdCheck: Pick<VatIdCheck, "status" | "checkedAt" | "registryName"> | null;
	billingChangedAfterPaymentAt: Date | null;
}

export interface AdminUserDetail extends AdminUser {
	submissions: AdminUserSubmission[];
	billingChangesAfterPayment: BillingChanges | null;
	billingLastChangeAt: Date | null;
	vatIdConsultations: VatIdConsultationSummary[];
}

export type UsersFilters = z.infer<typeof usersListInput>;

export interface GetUsersResponse {
	users: AdminUser[];
	total: number;
}

// INVITED rows are programme placeholders owned by whichever admin created them;
// they must never surface as that admin's submissions.
const notInvited = { type: { not: "INVITED" } } as const;

const submissionRolesInclude = {
	submissions: { where: notInvited, select: { type: true, status: true } },
	submissionAuthors: {
		where: { submission: notInvited },
		select: {
			submission: { select: { type: true, status: true, userId: true } },
		},
	},
	surveyAnswers: { select: { questionId: true, value: true } },
} satisfies Prisma.UserInclude;

type UserWithSubmissionRoles = Prisma.UserGetPayload<{
	include: typeof submissionRolesInclude;
}>;

function roleStatus(status: SubmissionStatus): SubmissionRoleStatus {
	if (status === "DRAFT") return "draft";
	if (status === "ACCEPTED") return "accepted";
	return "submitted";
}

function buildSubmissionRoles(
	user: UserWithSubmissionRoles,
): SubmissionRoleSummary[] {
	const buckets = new Map<string, SubmissionRoleSummary>();

	const add = (
		type: SubmissionType,
		role: SubmissionInvolvementRole,
		status: SubmissionRoleStatus,
	) => {
		const key = `${type}|${role}|${status}`;
		const existing = buckets.get(key);
		if (existing) {
			existing.count += 1;
		} else {
			buckets.set(key, { type, role, status, count: 1 });
		}
	};

	for (const s of user.submissions) {
		add(s.type, "author", roleStatus(s.status));
	}
	for (const sa of user.submissionAuthors) {
		if (sa.submission.userId === user.id) continue;
		add(sa.submission.type, "coauthor", roleStatus(sa.submission.status));
	}

	return Array.from(buckets.values());
}

const submissionDetailSelect = {
	id: true,
	sequentialNumber: true,
	title: true,
	type: true,
	status: true,
	updatedAt: true,
} satisfies Prisma.SubmissionSelect;

const userDetailInclude = {
	fee: true,
	affiliation: true,
	surveyAnswers: { select: { questionId: true, value: true } },
	submissions: { where: notInvited, select: submissionDetailSelect },
	submissionAuthors: {
		where: { submission: notInvited },
		select: {
			submission: { select: { ...submissionDetailSelect, userId: true } },
		},
	},
} satisfies Prisma.UserInclude;

type UserWithDetail = Prisma.UserGetPayload<{
	include: typeof userDetailInclude;
}>;

function buildUserSubmissions(user: UserWithDetail): AdminUserSubmission[] {
	const byId = new Map<string, AdminUserSubmission>();

	for (const s of user.submissions) {
		byId.set(s.id, {
			id: s.id,
			sequentialNumber: s.sequentialNumber,
			title: s.title,
			type: s.type,
			status: s.status,
			role: "author",
			updatedAt: s.updatedAt,
		});
	}

	for (const sa of user.submissionAuthors) {
		const s = sa.submission;
		if (byId.has(s.id)) continue;
		byId.set(s.id, {
			id: s.id,
			sequentialNumber: s.sequentialNumber,
			title: s.title,
			type: s.type,
			status: s.status,
			role: "coauthor",
			updatedAt: s.updatedAt,
		});
	}

	return Array.from(byId.values()).sort((a, b) =>
		compareDesc(a.updatedAt, b.updatedAt),
	);
}

export async function getUsers(data: UsersFilters): Promise<GetUsersResponse> {
	const where: Prisma.UserWhereInput = {};

	if (data.search) {
		where.OR = [
			{ email: { contains: data.search, mode: "insensitive" } },
			{ firstName: { contains: data.search, mode: "insensitive" } },
			{ lastName: { contains: data.search, mode: "insensitive" } },
			{ affiliation: { name: { contains: data.search, mode: "insensitive" } } },
		];
	}

	if (data.role && data.role.length > 0) {
		where.role = { in: data.role };
	}

	if (data.feePaid !== undefined) {
		if (data.feePaid) {
			where.fee = { paid: true };
		} else {
			where.OR = [...(where.OR ?? []), { fee: null }, { fee: { paid: false } }];
			if (data.search) {
				where.AND = [
					{
						OR: [
							{ email: { contains: data.search, mode: "insensitive" } },
							{ firstName: { contains: data.search, mode: "insensitive" } },
							{ lastName: { contains: data.search, mode: "insensitive" } },
							{
								affiliation: {
									name: { contains: data.search, mode: "insensitive" },
								},
							},
						],
					},
					{
						OR: [{ fee: null }, { fee: { paid: false } }],
					},
				];
				delete where.OR;
			}
		}
	}

	const [users, total] = await Promise.all([
		prisma.user.findMany({
			where,
			include: {
				fee: true,
				affiliation: true,
				...submissionRolesInclude,
			},
			orderBy: { createdAt: "desc" },
			take: data.take,
			skip: data.skip,
		}),
		prisma.user.count({ where }),
	]);

	const billing = await billingStatusLookup(users);
	const mapped: AdminUser[] = users.map((u) => ({
		...billing(u),
		id: u.id,
		email: u.email,
		firstName: u.firstName,
		lastName: u.lastName,
		title: u.title,
		affiliation: u.affiliation?.name ?? null,
		affiliationId: u.affiliationId,
		orcid: u.orcid,
		billingText: u.billingText,
		billingOrganization: u.billingOrganization,
		billingStreet: u.billingStreet,
		billingPostalCode: u.billingPostalCode,
		billingCity: u.billingCity,
		vatId: u.vatId,
		country: u.country,
		needInvoice: u.needInvoice,
		role: u.role,
		isActive: u.isActive,
		allowLateSubmission: u.allowLateSubmission,
		emailVerified: u.emailVerified,
		createdAt: u.createdAt,
		lastLoginAt: u.lastLoginAt,
		fee: u.fee
			? {
					id: u.fee.id,
					userId: u.fee.userId,
					paid: u.fee.paid,
					type: u.fee.type,
					amount: u.fee.amount ? Number(u.fee.amount) : null,
					currency: u.fee.currency,
					paidAt: u.fee.paidAt,
				}
			: null,
		submissionRoles: buildSubmissionRoles(u),
		surveyAnswers: u.surveyAnswers,
	}));

	return { users: mapped, total };
}

type BillingStatusSource = Parameters<typeof invoiceState>[0] & {
	vatId: string | null;
	billingChangedAfterPaymentAt: Date | null;
};

async function billingStatusLookup(users: BillingStatusSource[]) {
	const vatIds = users.flatMap((u) => (u.vatId ? [u.vatId] : []));
	const [config, checks] = await Promise.all([
		getSetting("BILLING_DETAILS"),
		prisma.vatIdCheck.findMany({
			where: { vatId: { in: vatIds } },
			select: {
				vatId: true,
				status: true,
				checkedAt: true,
				registryName: true,
			},
		}),
	]);
	const checkByVatId = new Map(
		checks.map(({ vatId, ...check }) => [vatId, check]),
	);
	return (user: BillingStatusSource) => ({
		invoiceState: invoiceState(user, config),
		vatIdCheck: (user.vatId && checkByVatId.get(user.vatId)) || null,
		billingChangedAfterPaymentAt: user.billingChangedAfterPaymentAt,
	});
}

export async function getUserById(id: string): Promise<AdminUserDetail | null> {
	const user = await prisma.user.findUnique({
		where: { id },
		include: userDetailInclude,
	});

	if (!user) return null;

	const [billing, afterPayment, vatIdConsultations] = await Promise.all([
		billingStatusLookup([user]),
		billingChangesAfterPayment(user),
		listVatIdConsultations(user.vatId),
	]);

	return {
		...billing(user),
		billingChangesAfterPayment: afterPayment?.changes ?? null,
		billingLastChangeAt: afterPayment?.lastChangeAt ?? null,
		vatIdConsultations,
		id: user.id,
		email: user.email,
		firstName: user.firstName,
		lastName: user.lastName,
		title: user.title,
		affiliation: user.affiliation?.name ?? null,
		affiliationId: user.affiliationId,
		orcid: user.orcid,
		billingText: user.billingText,
		billingOrganization: user.billingOrganization,
		billingStreet: user.billingStreet,
		billingPostalCode: user.billingPostalCode,
		billingCity: user.billingCity,
		vatId: user.vatId,
		country: user.country,
		needInvoice: user.needInvoice,
		role: user.role,
		isActive: user.isActive,
		allowLateSubmission: user.allowLateSubmission,
		emailVerified: user.emailVerified,
		createdAt: user.createdAt,
		lastLoginAt: user.lastLoginAt,
		fee: user.fee
			? {
					id: user.fee.id,
					userId: user.fee.userId,
					paid: user.fee.paid,
					type: user.fee.type,
					amount: user.fee.amount ? Number(user.fee.amount) : null,
					currency: user.fee.currency,
					paidAt: user.fee.paidAt,
				}
			: null,
		submissionRoles: buildSubmissionRoles(user),
		submissions: buildUserSubmissions(user),
		surveyAnswers: user.surveyAnswers,
	};
}

export interface BulkMarkFeesPaidInput {
	userIds: string[];
	feeType: string;
	amount: number;
	currency: string;
}

export async function bulkMarkFeesPaid(
	data: BulkMarkFeesPaidInput,
	performedBy?: string,
): Promise<{ success: boolean; updated: number }> {
	const now = new Date();
	let updated = 0;

	await prisma.$transaction(async (tx) => {
		for (const userId of data.userIds) {
			await tx.fee.upsert({
				where: { userId },
				update: {
					paid: true,
					type: data.feeType,
					amount: data.amount,
					currency: data.currency,
					paidAt: now,
				},
				create: {
					userId,
					paid: true,
					type: data.feeType,
					amount: data.amount,
					currency: data.currency,
					paidAt: now,
				},
			});
			await logActivityTx(tx, {
				type: "FEE_MARKED_PAID",
				userId,
				performedBy,
				detail: activityDetail("FEE_MARKED_PAID", {
					feeType: data.feeType,
					amount: data.amount,
					currency: data.currency,
				}),
			});
			updated++;
		}
	});

	return { success: true, updated };
}

export interface BulkChangeRoleInput {
	userIds: string[];
	role: UserRole;
}

export async function bulkChangeRole(
	data: BulkChangeRoleInput,
	performer: RoleChangePerformer,
): Promise<{ success: boolean; updated: number }> {
	await assertRoleChangeAllowed(performer, data.userIds, data.role);

	if (data.role !== "ADMIN") {
		const [adminCount, affectedAdmins] = await Promise.all([
			prisma.user.count({ where: { role: "ADMIN" } }),
			prisma.user.count({
				where: { id: { in: data.userIds }, role: "ADMIN" },
			}),
		]);
		if (adminCount - affectedAdmins < 1) {
			throw new Response("Cannot change role: would leave no admins", {
				status: 400,
			});
		}
	}

	const oldUsers = await prisma.user.findMany({
		where: { id: { in: data.userIds } },
		select: { id: true, role: true },
	});

	// Exhibitor role is managed by the exhibitor lifecycle, not manual change
	const result = await prisma.user.updateMany({
		where: { id: { in: data.userIds }, role: { not: "EXHIBITOR" } },
		data: { role: data.role },
	});

	await Promise.all(
		oldUsers.flatMap((user) =>
			user.role !== data.role && user.role !== "EXHIBITOR"
				? [
						logActivity({
							type: "USER_ROLE_CHANGED",
							userId: user.id,
							performedBy: performer.id,
							detail: activityDetail("USER_ROLE_CHANGED", {
								fromRole: user.role,
								toRole: data.role,
							}),
						}),
					]
				: [],
		),
	);

	return { success: true, updated: result.count };
}

export interface RoleChangePerformer {
	id: string;
	role: UserRole;
}

export async function assertCanManageAccounts(
	performer: RoleChangePerformer,
	targetUserIds: string[],
): Promise<void> {
	if (performer.role === "ADMIN") return;
	const adminTargets = await prisma.user.count({
		where: { id: { in: targetUserIds }, role: "ADMIN" },
	});
	if (adminTargets > 0) {
		throw new Response("Only an admin can manage an admin's account", {
			status: 403,
		});
	}
}

async function assertRoleChangeAllowed(
	performer: RoleChangePerformer,
	targetUserIds: string[],
	newRole: UserRole,
): Promise<void> {
	if (targetUserIds.includes(performer.id)) {
		throw new Response("You cannot change your own role", { status: 403 });
	}
	if (performer.role !== "ADMIN" && newRole === "ADMIN") {
		throw new Response("Only an admin can grant the ADMIN role", {
			status: 403,
		});
	}
	await assertCanManageAccounts(performer, targetUserIds);
}

export interface ChangeUserRoleInput {
	userId: string;
	role: UserRole;
}

export async function changeUserRole(
	data: ChangeUserRoleInput,
	performer: RoleChangePerformer,
): Promise<{ success: boolean }> {
	await assertRoleChangeAllowed(performer, [data.userId], data.role);

	const oldUser = await prisma.user.findUniqueOrThrow({
		where: { id: data.userId },
		select: { role: true },
	});

	if (oldUser.role === "EXHIBITOR") {
		throw new Response("Cannot manually change an exhibitor's role", {
			status: 403,
		});
	}

	if (oldUser.role === "ADMIN" && data.role !== "ADMIN") {
		const adminCount = await prisma.user.count({ where: { role: "ADMIN" } });
		if (adminCount <= 1) {
			throw new Response("Cannot change role: would leave no admins", {
				status: 400,
			});
		}
	}

	await prisma.$transaction(async (tx) => {
		await tx.user.update({
			where: { id: data.userId },
			data: { role: data.role },
		});

		await logActivityTx(tx, {
			type: "USER_ROLE_CHANGED",
			userId: data.userId,
			performedBy: performer.id,
			detail: activityDetail("USER_ROLE_CHANGED", {
				fromRole: oldUser.role,
				toRole: data.role,
			}),
		});
	});

	return { success: true };
}

export interface ToggleUserActiveInput {
	userId: string;
	isActive: boolean;
}

export async function toggleUserActive(
	data: ToggleUserActiveInput,
	performedBy?: string,
): Promise<{ success: boolean }> {
	await prisma.$transaction(async (tx) => {
		await tx.user.update({
			where: { id: data.userId },
			data: { isActive: data.isActive },
		});
		if (!data.isActive) await revokeUserAccess(tx, data.userId);

		await logActivityTx(tx, {
			type: "USER_TOGGLED_ACTIVE",
			userId: data.userId,
			performedBy,
			detail: activityDetail("USER_TOGGLED_ACTIVE", {
				isActive: data.isActive,
			}),
		});
	});

	return { success: true };
}

export interface ToggleUserLateSubmissionInput {
	userId: string;
	allowLateSubmission: boolean;
}

export async function toggleUserLateSubmission(
	data: ToggleUserLateSubmissionInput,
	performedBy?: string,
): Promise<{ success: boolean }> {
	await prisma.$transaction(async (tx) => {
		await tx.user.update({
			where: { id: data.userId },
			data: { allowLateSubmission: data.allowLateSubmission },
		});

		await logActivityTx(tx, {
			type: "USER_TOGGLED_LATE_SUBMISSION",
			userId: data.userId,
			performedBy,
			detail: activityDetail("USER_TOGGLED_LATE_SUBMISSION", {
				allowLateSubmission: data.allowLateSubmission,
			}),
		});
	});

	return { success: true };
}

export interface MarkFeePaidInput {
	userId: string;
	feeType: string;
	amount: number;
	currency: string;
}

export async function markFeePaid(
	data: MarkFeePaidInput,
	performedBy?: string,
): Promise<{ success: boolean }> {
	const now = new Date();

	await prisma.$transaction(async (tx) => {
		await tx.fee.upsert({
			where: { userId: data.userId },
			update: {
				paid: true,
				type: data.feeType,
				amount: data.amount,
				currency: data.currency,
				paidAt: now,
			},
			create: {
				userId: data.userId,
				paid: true,
				type: data.feeType,
				amount: data.amount,
				currency: data.currency,
				paidAt: now,
			},
		});

		await logActivityTx(tx, {
			type: "FEE_MARKED_PAID",
			userId: data.userId,
			performedBy,
			detail: activityDetail("FEE_MARKED_PAID", {
				feeType: data.feeType,
				amount: data.amount,
				currency: data.currency,
			}),
		});
	});

	return { success: true };
}

/** Amount and currency come from the configured types, never from the caller. */
export async function markConfiguredFeePaid(
	{ id, feeType }: z.infer<typeof feeMarkPaidInput>,
	performedBy?: string,
): Promise<{ success: boolean; feeType: string; amount: number }> {
	const [feeTypes, currency] = await Promise.all([
		getSetting("FEE_TYPES"),
		getSetting("FEE_CURRENCY"),
	]);
	const picked = selectFeeType(feeTypes, feeType);
	if ("error" in picked) {
		throw new Response(picked.error, { status: 400 });
	}
	const selected = picked.type;

	await markFeePaid(
		{
			userId: id,
			feeType: selected.name,
			amount: selected.amount,
			currency,
		},
		performedBy,
	);

	return { success: true, feeType: selected.name, amount: selected.amount };
}

export async function unmarkFeePaid(
	userId: string,
	performedBy?: string,
): Promise<{ success: boolean }> {
	await prisma.$transaction(async (tx) => {
		await tx.fee.update({
			where: { userId },
			data: { paid: false, paidAt: null },
		});

		await logActivityTx(tx, {
			type: "FEE_MARKED_UNPAID",
			userId,
			performedBy,
			detail: activityDetail("FEE_MARKED_UNPAID"),
		});
	});

	return { success: true };
}

export type UpdateUserProfileInput = Omit<
	z.infer<typeof userProfilePatchInput>,
	"id"
>;

const emptyToNull = (value: string | undefined) =>
	value === undefined ? undefined : value || null;

export async function updateUserProfile(
	userId: string,
	data: UpdateUserProfileInput,
	performedBy: string,
): Promise<{ success: boolean }> {
	const currentUser = await prisma.user.findUnique({
		where: { id: userId },
		select: { email: true, firstName: true, country: true, vatId: true },
	});

	if (!currentUser) {
		throw new Response("User not found", { status: 404 });
	}

	// A new country can supply the prefix of a stored number that had none.
	const rawVatId =
		data.vatId ??
		(data.country === undefined ? undefined : (currentUser.vatId ?? undefined));
	const vatId = normalizeVatIdOrThrow(
		rawVatId,
		data.country ?? currentUser.country,
	);

	const updateData: Prisma.UserUpdateInput = {
		firstName: data.firstName,
		lastName: data.lastName,
		title: emptyToNull(data.title),
		orcid: emptyToNull(data.orcid),
		website: emptyToNull(data.website),
		linkedin: emptyToNull(data.linkedin),
		needInvoice: data.needInvoice,
		...billingColumnsToDb({ ...data, vatId }),
		country: emptyToNull(data.country),
	};

	// better-auth looks accounts up by the lowercased address.
	const email = data.email?.trim().toLowerCase();
	const addressChanged =
		email !== undefined && email !== currentUser.email.toLowerCase();
	if (addressChanged) {
		const existing = await prisma.user.findUnique({ where: { email } });
		if (existing) {
			throw new Response("Email already in use", { status: 409 });
		}
		updateData.emailVerified = false;
	}
	if (email !== currentUser.email) updateData.email = email;

	if (data.affiliation) {
		const affiliation = await upsertAffiliation(data.affiliation);
		updateData.affiliation = { connect: { id: affiliation.id } };
	} else if (data.affiliation !== undefined) {
		updateData.affiliation = { disconnect: true };
	}

	const { before, after } = await updateUserAuditingBilling(
		userId,
		updateData,
		{
			performedBy,
			byParticipant: false,
		},
	);
	if (after.vatId !== before.vatId) checkVatIdInBackground(after.vatId);
	if (addressChanged) {
		sendSecurityNotice(
			currentUser,
			"An organizer changed the account's e-mail address. This address can no longer be used to sign in.",
		);
	}

	return { success: true };
}

export async function verifyUserEmail(
	userId: string,
	performedBy?: string,
): Promise<{ success: boolean }> {
	const user = await prisma.user.update({
		where: { id: userId },
		data: { emailVerified: true },
		select: { email: true },
	});

	await linkCoAuthorsByEmail(user.email, userId);

	await logActivity({
		type: "USER_EMAIL_VERIFIED",
		userId,
		performedBy,
		detail: activityDetail("USER_EMAIL_VERIFIED"),
	});

	return { success: true };
}

export interface DeletableCheck {
	deletable: boolean;
	reasons: string[];
}

export async function checkUserDeletable(
	userId: string,
): Promise<DeletableCheck> {
	const [
		submissions,
		invitedTalks,
		reviews,
		openAssignments,
		editorDecisions,
		paidFees,
	] = await Promise.all([
		prisma.submission.count({ where: { userId, ...notInvited } }),
		prisma.submission.count({ where: { userId, type: "INVITED" } }),
		prisma.review.count({ where: { reviewerId: userId } }),
		prisma.reviewAssignment.count({
			where: { reviewerId: userId, status: { in: ["PENDING", "OVERDUE"] } },
		}),
		prisma.editorDecision.count({ where: { editorId: userId } }),
		prisma.fee.count({ where: { userId, paid: true } }),
	]);

	const reasons: string[] = [];
	if (submissions > 0) reasons.push(`${submissions} submission(s) as owner`);
	if (invitedTalks > 0)
		reasons.push(
			`${invitedTalks} invited talk(s) created in the programme — remove them from their sessions first`,
		);
	if (reviews > 0) reasons.push(`${reviews} review(s) as reviewer`);
	if (openAssignments > 0)
		reasons.push(
			`${openAssignments} open review assignment(s) — cancel them first`,
		);
	if (editorDecisions > 0)
		reasons.push(`${editorDecisions} editor decision(s)`);
	if (paidFees > 0)
		reasons.push("a paid conference fee — mark it as unpaid to delete anyway");

	return { deletable: reasons.length === 0, reasons };
}

export async function deleteUser(
	userId: string,
	currentUserId: string,
): Promise<{ success: boolean }> {
	if (userId === currentUserId) {
		throw new Response("Cannot delete your own account", { status: 400 });
	}

	const [adminCount, targetUser] = await Promise.all([
		prisma.user.count({ where: { role: "ADMIN" } }),
		prisma.user.findUnique({
			where: { id: userId },
			select: { role: true },
		}),
	]);
	if (targetUser?.role === "ADMIN" && adminCount <= 1) {
		throw new Response("Cannot delete the last admin", { status: 400 });
	}

	const check = await checkUserDeletable(userId);
	if (!check.deletable) {
		throw new Response(`Cannot delete user: ${check.reasons.join(", ")}`, {
			status: 409,
		});
	}

	const documentKeys = await userDocumentKeys(userId);

	await prisma.$transaction(async (tx) => {
		await tx.submissionAuthor.updateMany({
			where: { userId },
			data: { userId: null },
		});
		await tx.activityLog.updateMany({
			where: { performedBy: userId },
			data: { performedBy: null },
		});
		await tx.file.updateMany({
			where: { uploadedById: userId },
			data: { uploadedById: null },
		});
		await tx.reviewAssignment.updateMany({
			where: { assignedBy: userId },
			data: { assignedBy: null },
		});
		await tx.sentReminder.deleteMany({ where: { userId } });
		await tx.invitation.deleteMany({ where: { createdById: userId } });
		// What the check let through: a cancelled fee and closed, review-less assignments.
		await tx.fee.deleteMany({ where: { userId } });
		await tx.reviewAssignment.deleteMany({ where: { reviewerId: userId } });

		const userToDelete = await tx.user.findUniqueOrThrow({
			where: { id: userId },
			select: { email: true },
		});

		await tx.activityLog.create({
			data: {
				type: "USER_DELETED",
				userId,
				performedBy: currentUserId,
				detail: activityDetail("USER_DELETED", {
					email: userToDelete.email,
				}),
			},
		});

		await tx.user.delete({ where: { id: userId } });
	});

	await Promise.all(documentKeys.map((key) => deleteFile(key).catch(() => {})));

	return { success: true };
}

export async function patchUser(
	data: PatchUserData,
	performer: RoleChangePerformer,
): Promise<AdminUserDetail | null> {
	const performedBy = performer.id;

	// Before any write: the mutations below are sequential and uncoordinated, so
	// rejecting mid-way would leave the earlier ones committed.
	const feePayment = extractFeePayment(data);
	if (data.markFeePaid && !feePayment) {
		throw new Response(
			"markFeePaid needs feeType, feeAmount and feeCurrency; to take them from the configured fee types, use the mark-fee-paid action instead",
			{ status: 400 },
		);
	}

	// Fee status is bookkeeping, not account access, so editors keep it for admins too.
	const managesAccount = [
		data.role,
		data.isActive,
		data.allowLateSubmission,
		data.verifyEmail,
	].some((value) => value !== undefined);
	if (managesAccount) await assertCanManageAccounts(performer, [data.id]);
	if (data.isActive === false && data.id === performer.id) {
		throw new Response("You cannot deactivate your own account", {
			status: 403,
		});
	}

	if (data.role !== undefined) {
		await changeUserRole({ userId: data.id, role: data.role }, performer);
	}

	if (data.isActive !== undefined) {
		await toggleUserActive(
			{
				userId: data.id,
				isActive: data.isActive,
			},
			performedBy,
		);
	}

	if (data.allowLateSubmission !== undefined) {
		await toggleUserLateSubmission(
			{
				userId: data.id,
				allowLateSubmission: data.allowLateSubmission,
			},
			performedBy,
		);
	}

	if (feePayment) {
		await markFeePaid({ userId: data.id, ...feePayment }, performedBy);
	}

	if (data.unmarkFeePaid) {
		await unmarkFeePaid(data.id, performedBy);
	}

	if (data.verifyEmail) {
		await verifyUserEmail(data.id, performedBy);
	}

	logger.info(`[admin] patchUser ${data.id}: ${summarizeUserChanges(data)}`);

	return getUserById(data.id);
}

export type BulkActionData = z.infer<typeof userBulkActionInput>;

export async function executeBulkAction(
	data: BulkActionData,
	performer: RoleChangePerformer,
): Promise<{ success: boolean; updated: number }> {
	const performedBy = performer.id;
	if (data.action === "mark_fee") {
		if (!data.feeType || data.feeAmount === undefined || !data.feeCurrency) {
			throw new Response("Fee type, amount and currency are required", {
				status: 400,
			});
		}
		logger.info(`[admin] bulk mark_fee for ${data.userIds.length} users`);
		return bulkMarkFeesPaid(
			{
				userIds: data.userIds,
				feeType: data.feeType,
				amount: data.feeAmount,
				currency: data.feeCurrency,
			},
			performedBy,
		);
	}

	if (data.action === "change_role") {
		if (!data.role) {
			throw new Response("Role is required", { status: 400 });
		}
		logger.info(
			`[admin] bulk change_role to ${data.role} for ${data.userIds.length} users`,
		);
		return bulkChangeRole(
			{
				userIds: data.userIds,
				role: data.role,
			},
			performer,
		);
	}

	throw new Response("Invalid action", { status: 400 });
}

export async function adminUpdateProfile(
	userId: string,
	data: UpdateUserProfileInput,
	performedBy: string,
): Promise<AdminUserDetail | null> {
	await updateUserProfile(userId, data, performedBy);
	logger.info(`[admin] updateProfile ${userId}`);
	return getUserById(userId);
}

export async function recheckUserVatId(userId: string): Promise<void> {
	const user = await prisma.user.findUnique({
		where: { id: userId },
		select: { vatId: true },
	});
	if (!user?.vatId) throw new Response("User has no VAT ID", { status: 400 });
	await checkVatId(user.vatId, "recheck");
}

export async function adminCheckDeletable(
	userId: string,
): Promise<DeletableCheck> {
	return checkUserDeletable(userId);
}

export async function adminDeleteUser(
	userId: string,
	currentUserId: string,
): Promise<{ success: boolean }> {
	const result = await deleteUser(userId, currentUserId);
	logger.info(`[admin] deleteUser ${userId}`);
	return result;
}
