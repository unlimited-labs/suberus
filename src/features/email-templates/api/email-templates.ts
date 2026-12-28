import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { env } from "@/env";
import { adminOnlyMiddleware } from "@/features/auth/server/middleware";
import { getSetting } from "@/features/settings/server/settings";
import { EmailEventType } from "@/generated/prisma/enums";
import { MAX_BULK_ITEMS } from "@/shared/lib/validations/zod-helpers";
import { sendTestEmail } from "@/shared/server/email";
import {
	getEmailTemplates,
	updateEmailTemplate,
} from "@/shared/server/email-templates";

const emailEventTypeEnum = z.enum(EmailEventType);

export const emailTemplatesQueryOptions = () =>
	queryOptions({
		queryKey: ["admin", "email-templates"],
		queryFn: () => getEmailTemplatesFn(),
	});

export const getEmailTemplatesFn = createServerFn({ method: "GET" })
	.middleware([adminOnlyMiddleware])
	.handler(async () => {
		return getEmailTemplates();
	});

export const updateEmailTemplateFn = createServerFn({ method: "POST" })
	.middleware([adminOnlyMiddleware])
	.validator(
		z.object({
			eventType: emailEventTypeEnum,
			subject: z.string().min(1).max(200),
			body: z.string().min(1),
			ccEmails: z.array(z.string()).max(MAX_BULK_ITEMS),
			bccEmails: z.array(z.string()).max(MAX_BULK_ITEMS),
			isEnabled: z.boolean(),
		}),
	)
	.handler(async ({ data }) => {
		const { eventType, ...updateData } = data;
		return updateEmailTemplate(eventType, updateData);
	});

export const sendTestEmailFn = createServerFn({ method: "POST" })
	.middleware([adminOnlyMiddleware])
	.validator(
		z.object({
			subject: z.string().min(1),
			body: z.string().min(1),
			isHtml: z.boolean(),
		}),
	)
	.handler(async ({ data, context }) => {
		const conferenceName =
			(await getSetting("CONFERENCE_NAME")) ?? "Example Conference";
		const baseUrl = env.APP_BASE_URL;
		const fullName =
			[context.user.firstName, context.user.name].filter(Boolean).join(" ") ||
			"Example User";

		const placeholders = {
			authorName: fullName,
			submissionTitle: "Example Submission Title",
			submissionUrl: `${baseUrl}/submissions/example`,
			firstName: fullName.split(" ")[0],
			verificationUrl: `${baseUrl}/verify?token=example`,
			conferenceName,
			resetUrl: `${baseUrl}/reset?token=example`,
			change: "The password was changed.",
			reviewerName: fullName,
			deadline: "2026-03-15",
			reviewUrl: `${baseUrl}/reviews/example`,
			letterToAuthor:
				"We are pleased to inform you that your submission has been accepted.",
			versionNumber: "2",
			recipientName: fullName,
			roleName: "Reviewer",
			registrationUrl: `${baseUrl}/register?token=example`,
			expiresAt: "2026-04-01",
		} satisfies Record<string, string>;

		await sendTestEmail(
			context.user.email,
			data.subject,
			data.body,
			data.isHtml,
			placeholders,
		);
	});
