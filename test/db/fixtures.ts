import { vi } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import type { ReviewDecision, UserRole } from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import { sendEmail } from "@/shared/server/email";

let seq = 0;

export function createUser(role: UserRole = "AUTHOR", email?: string) {
	seq++;
	return prisma.user.create({
		data: {
			email: email ?? `user${seq}@test.local`,
			firstName: `First${seq}`,
			lastName: `Last${seq}`,
			role,
			emailVerified: true,
		},
	});
}

/** A submission with one version and its presenter, who may be someone else than the owner. */
export async function createSubmission(
	userId: string,
	data: Partial<Prisma.SubmissionUncheckedCreateInput> = {},
	presenterEmail = "presenter@test.local",
) {
	const affiliation = await prisma.affiliation.upsert({
		where: { name: "AGH" },
		update: {},
		create: { name: "AGH" },
	});
	const submission = await prisma.submission.create({
		data: {
			type: "ABSTRACT",
			title: "Dendrites",
			content: "x".repeat(600),
			status: "SUBMITTED",
			userId,
			...data,
			authors: {
				create: {
					firstName: "Pat",
					lastName: "Presenter",
					email: presenterEmail,
					affiliationId: affiliation.id,
					orderIndex: 0,
					isPresenter: true,
				},
			},
			versions: { create: { version: 1, title: "Dendrites", content: "x" } },
		},
		include: { versions: true },
	});
	return prisma.submission.update({
		where: { id: submission.id },
		data: { currentVersionId: submission.versions[0].id },
	});
}

export async function addCompletedReview(
	submissionId: string,
	decision: ReviewDecision,
) {
	const reviewer = await createUser("REVIEWER");
	const assignment = await prisma.reviewAssignment.create({
		data: {
			submissionId,
			reviewerId: reviewer.id,
			round: 1,
			status: "COMPLETED",
			orderIndex: 0,
		},
	});
	await prisma.review.create({
		data: {
			assignmentId: assignment.id,
			submissionId,
			reviewerId: reviewer.id,
			round: 1,
			decision,
		},
	});
	return { reviewer, assignment };
}

export async function createSession() {
	return prisma.programSession.create({
		data: {
			title: "Session",
			startAt: new Date("2027-06-01T10:00:00Z"),
			endAt: new Date("2027-06-01T12:00:00Z"),
		},
	});
}

/** Events and recipients of every transactional e-mail sent so far. */
export function sentEmails() {
	return vi
		.mocked(sendEmail)
		.mock.calls.map(([event, to, variables]) => ({ event, to, variables }));
}

export const statusOf = async (id: string) =>
	(await prisma.submission.findUniqueOrThrow({ where: { id } })).status;
