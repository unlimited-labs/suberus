import type { EmailEventType } from "@/generated/prisma/enums";
import { unknownEmailPlaceholders } from "@/shared/lib/email-placeholders";
import { refuseUnknownPlaceholders } from "@/shared/lib/placeholder-issues";
import { prisma } from "@/shared/server/db.server";

export async function getEmailTemplates() {
	return prisma.emailTemplate.findMany({
		orderBy: { eventType: "asc" },
	});
}

export async function updateEmailTemplate(
	eventType: EmailEventType,
	data: {
		subject: string;
		body: string;
		ccEmails: string[];
		bccEmails: string[];
		isEnabled: boolean;
	},
) {
	// A template saved before this check existed must stay possible to switch off.
	if (data.isEnabled) {
		refuseUnknownPlaceholders(
			unknownEmailPlaceholders(eventType, `${data.subject}\n${data.body}`),
		);
	}
	return prisma.emailTemplate.update({
		where: { eventType },
		data,
	});
}
