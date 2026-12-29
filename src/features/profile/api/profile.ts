import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";
import { logActivity } from "@/features/activity-log/server/activity-log";
import { auth } from "@/features/auth/server/auth.server";
import { authMiddleware } from "@/features/auth/server/middleware";
import { revokeConnectedApps } from "@/features/auth/server/revoke-access";
import {
	getContactInfo,
	getPersonalInfo,
	updateContactInfo,
	updatePersonalInfo,
} from "@/features/profile/server/profile";
import { contactInfoFormSchema } from "@/features/profile/validations";
import { prisma } from "@/shared/server/db.server";
import { allowRequest } from "@/shared/server/rate-limit";

const orcidRegex = /^\d{4}-\d{4}-\d{4}-\d{3}[0-9X]$/;

export const personalInfoQueryOptions = () =>
	queryOptions({
		queryKey: ["profile", "personal-info"],
		queryFn: () => getPersonalInfoFn(),
	});

export const getPersonalInfoFn = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => getPersonalInfo(context.user.id));

export const updatePersonalInfoFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			firstName: z.string().min(2).max(50),
			lastName: z.string().min(2).max(50),
			title: z.string().optional(),
			affiliationId: z.uuid().optional().or(z.literal("")),
			orcid: z.string().regex(orcidRegex).optional().or(z.literal("")),
			website: z.httpUrl().optional().or(z.literal("")),
			linkedin: z.httpUrl().optional().or(z.literal("")),
		}),
	)
	.handler(async ({ data, context }) => {
		await updatePersonalInfo(context.user.id, {
			firstName: data.firstName,
			lastName: data.lastName,
			title: data.title,
			affiliationId: data.affiliationId || undefined,
			orcid: data.orcid || undefined,
			website: data.website || undefined,
			linkedin: data.linkedin || undefined,
		});
		return { success: true };
	});

export const contactInfoQueryOptions = () =>
	queryOptions({
		queryKey: ["profile", "contact-info"],
		queryFn: () => getContactInfoFn(),
	});

export const getContactInfoFn = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => getContactInfo(context.user.id));

export const updateContactInfoFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(contactInfoFormSchema.omit({ email: true }))
	.handler(async ({ data, context }) => {
		await updateContactInfo(context.user.id, context.user.role, data);
		return { success: true };
	});

/** auth.api calls skip better-auth's own limiter. */
function limitPasswordChecks(userId: string): void {
	if (!allowRequest(`password-check:${userId}`, 10, 15 * 60_000)) {
		throw new Error("Too many attempts. Please try again in 15 minutes.");
	}
}

export const changeEmailFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			newEmail: z.email(),
			currentPassword: z.string().min(1),
		}),
	)
	.handler(async ({ data, context }) => {
		limitPasswordChecks(context.user.id);
		const headers = getRequestHeaders();
		let passwordOk = false;
		try {
			const res = await auth.api.verifyPassword({
				body: { password: data.currentPassword },
				headers,
			});
			passwordOk = res.status;
		} catch {
			passwordOk = false;
		}
		if (!passwordOk) {
			throw new Error("Incorrect password");
		}
		await auth.api.changeEmail({
			body: {
				newEmail: data.newEmail,
			},
			headers,
		});
		return { success: true };
	});

export const changePasswordFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			currentPassword: z.string(),
			newPassword: z.string().min(10),
		}),
	)
	.handler(async ({ data, context }) => {
		limitPasswordChecks(context.user.id);
		await auth.api.changePassword({
			body: {
				currentPassword: data.currentPassword,
				newPassword: data.newPassword,
				revokeOtherSessions: true,
			},
			headers: getRequestHeaders(),
		});
		await revokeConnectedApps(prisma, context.user.id);
		await logActivity({
			type: "USER_PASSWORD_CHANGED",
			userId: context.user.id,
			performedBy: context.user.id,
		});
		return { success: true };
	});
