import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { env } from "@/env";
import { adminOnlyMiddleware } from "@/features/auth/server/middleware";
import { getSetting } from "@/features/settings/server/settings";
import { EmailEventType } from "@/generated/prisma/enums";
import {
	EMAIL_EVENT_PLACEHOLDERS,
	EMAIL_PLACEHOLDERS,
	unknownEmailPlaceholders,
} from "@/shared/lib/email-placeholders";
import { refuseUnknownPlaceholders } from "@/shared/lib/placeholder-issues";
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
		refuseUnknownPlaceholders(
			unknownEmailPlaceholders(eventType, `${data.subject}\n${data.body}`),
		);
		return updateEmailTemplate(eventType, updateData);
	});

export const sendTestEmailFn = createServerFn({ method: "POST" })
	.middleware([adminOnlyMiddleware])
	.validator(
		z.object({
			eventType: emailEventTypeEnum,
			subject: z.string().min(1),
			body: z.string().min(1),
			isHtml: z.boolean(),
		}),
	)
	.handler(async ({ data, context }) => {
		const examples = Object.fromEntries(
			EMAIL_EVENT_PLACEHOLDERS[data.eventType].map((key) => {
				const { example } = EMAIL_PLACEHOLDERS[key];
				return [
					key,
					example.startsWith("/") ? `${env.APP_BASE_URL}${example}` : example,
				];
			}),
		);
		if (examples.conferenceName) {
			examples.conferenceName = await getSetting("CONFERENCE_NAME");
		}

		await sendTestEmail(
			context.user.email,
			data.subject,
			data.body,
			data.isHtml,
			examples,
		);
	});
