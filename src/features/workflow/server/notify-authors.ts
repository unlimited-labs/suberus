import { env } from "@/env";
import type { EmailEventType } from "@/generated/prisma/enums";
import { personName } from "@/shared/lib/person-name";
import { prisma } from "@/shared/server/db.server";
import { sendEmail } from "@/shared/server/email";

/**
 * Mails a decision to the presenter and to the submitter: they may be different
 * people, and only the submitter can send a revision.
 */
export async function notifySubmissionAuthors(
	submissionId: string,
	event: EmailEventType,
	variables: Record<string, string>,
): Promise<void> {
	const submission = await prisma.submission.findUniqueOrThrow({
		where: { id: submissionId },
		select: {
			title: true,
			type: true,
			user: { select: { email: true, firstName: true, lastName: true } },
			authors: {
				where: { isPresenter: true },
				take: 1,
				select: { email: true, firstName: true, lastName: true },
			},
		},
	});

	// An exhibitor hears about the outcome through the exhibitor e-mails.
	const people =
		submission.type === "EXHIBITOR"
			? submission.authors
			: [...submission.authors, submission.user];
	const byAddress = new Map(
		people.toReversed().map((p) => [p.email.toLowerCase(), p]),
	);

	for (const person of byAddress.values()) {
		void sendEmail(event, person.email, {
			authorName: personName(person) || person.email,
			submissionTitle: submission.title,
			submissionUrl: `${env.APP_BASE_URL}/submissions/${submissionId}`,
			...variables,
		});
	}
}
