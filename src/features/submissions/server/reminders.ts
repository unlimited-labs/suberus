import { setTimeout } from "node:timers/promises";
import { addDays, differenceInCalendarDays } from "date-fns";
import { env } from "@/env.ts";
import { getSetting } from "@/features/settings/server/settings";
import type { EmailEventType } from "@/generated/prisma/enums";
import { logger } from "@/logger.ts";
import { isDeadlinePassed } from "@/shared/lib/deadline";
import { dateForPattern, formatDate } from "@/shared/lib/format-date";
import { personName } from "@/shared/lib/person-name";
import { calendarDaysBetween, zonedDayForPattern } from "@/shared/lib/zoned";
import { prisma } from "@/shared/server/db.server";
import { sendEmail } from "@/shared/server/email";

interface ReminderKey {
	userId: string;
	reminderType: EmailEventType;
	entityId: string;
}

type SentBefore = Array<{ sentAt: Date; reminderIndex: number }>;

/** Newest first. */
function remindersSentBefore(key: ReminderKey): Promise<SentBefore> {
	return prisma.sentReminder.findMany({
		where: key,
		orderBy: { sentAt: "desc" },
		select: { sentAt: true, reminderIndex: true },
	});
}

// Counted back from the deadline as it stands now, so a moved deadline gets reminders of its own.
function isReminderDue(
	daysBefore: number[],
	deadline: Date | string,
	now: Date,
	lastSentAt: Date | undefined,
	zone: string,
): boolean {
	const daysLeft = calendarDaysBetween(now, deadline, zone);
	const reached = daysBefore.filter((days) => daysLeft <= days);
	if (reached.length === 0) return false;
	return (
		!lastSentAt ||
		calendarDaysBetween(lastSentAt, deadline, zone) > Math.min(...reached)
	);
}

// Claim before sending so overlapping runs can't double-send; release on failure to retry next run.
async function sendReminderOnce(
	key: ReminderKey,
	sentBefore: SentBefore,
	to: string,
	variables: Record<string, string>,
): Promise<boolean> {
	const claim = {
		...key,
		reminderIndex: Math.max(-1, ...sentBefore.map((r) => r.reminderIndex)) + 1,
	};
	const { count } = await prisma.sentReminder.createMany({
		data: [claim],
		skipDuplicates: true,
	});
	if (count === 0) return false;
	if (!(await sendEmail(claim.reminderType, to, variables))) {
		await prisma.sentReminder.delete({
			where: { userId_reminderType_entityId_reminderIndex: claim },
		});
		return false;
	}
	await setTimeout(env.BULK_EMAIL_DELAY_SECONDS * 1000);
	return true;
}

function recipientName(user: {
	firstName: string | null;
	lastName: string | null;
	email: string;
}): string {
	return personName(user) || user.email;
}

export async function sendReviewerReminders(): Promise<number> {
	const settings = await getSetting("REMINDER_REVIEWER_SETTINGS");
	if (!settings.enabled || settings.daysBefore.length === 0) {
		logger.debug("[reminders] reviewer reminders disabled, skipping");
		return 0;
	}

	const [dateFormat, zone] = await Promise.all([
		getSetting("DATE_FORMAT"),
		getSetting("CONFERENCE_TIMEZONE"),
	]);
	const now = new Date();
	let sentCount = 0;

	const assignments = await prisma.reviewAssignment.findMany({
		where: {
			status: "PENDING",
			deadline: {
				lte: addDays(now, Math.max(...settings.daysBefore) + 1),
				gt: now,
			},
		},
		include: {
			reviewer: {
				select: { id: true, email: true, firstName: true, lastName: true },
			},
			submission: { select: { title: true } },
		},
	});

	for (const { id, deadline, reviewer, submission } of assignments) {
		if (!deadline) continue;
		const key = {
			userId: reviewer.id,
			reminderType: "REVIEWER_REMINDER" as const,
			entityId: id,
		};
		const sent = await remindersSentBefore(key);
		if (
			!isReminderDue(settings.daysBefore, deadline, now, sent[0]?.sentAt, zone)
		)
			continue;

		if (
			await sendReminderOnce(key, sent, reviewer.email, {
				reviewerName: recipientName(reviewer),
				submissionTitle: submission.title,
				deadline: formatDate(zonedDayForPattern(deadline, zone), dateFormat),
				daysRemaining: String(calendarDaysBetween(now, deadline, zone)),
				reviewUrl: `${env.APP_BASE_URL}/reviews/${id}`,
			})
		)
			sentCount++;
	}

	logger.info(`[reminders] sent ${sentCount} reviewer reminders`);
	return sentCount;
}

export async function sendRevisionReminders(): Promise<number> {
	const settings = await getSetting("REMINDER_REVISION_SETTINGS");
	if (!settings.enabled) {
		logger.debug("[reminders] revision reminders disabled, skipping");
		return 0;
	}

	const now = new Date();

	const submissions = await prisma.submission.findMany({
		where: { status: "REVISE_REQUIRED" },
		include: {
			user: {
				select: { id: true, email: true, firstName: true, lastName: true },
			},
			activityLog: {
				where: {
					type: "SUBMISSION_STATUS_CHANGED",
					detail: { path: ["toStatus"], equals: "REVISE_REQUIRED" },
				},
				orderBy: { createdAt: "desc" },
				take: 1,
			},
		},
	});

	let sentCount = 0;

	for (const submission of submissions) {
		const requestedAt = submission.activityLog[0]?.createdAt;
		if (!requestedAt) continue;
		const key = {
			userId: submission.user.id,
			reminderType: "REVISION_REMINDER" as const,
			entityId: submission.id,
		};
		const sent = await remindersSentBefore(key);
		const sentThisRound = sent.filter((r) => r.sentAt >= requestedAt);
		if (sentThisRound.length >= settings.maxCount) continue;

		const daysSinceReference = differenceInCalendarDays(
			now,
			sentThisRound[0]?.sentAt ?? requestedAt,
		);
		if (daysSinceReference < settings.intervalDays) continue;

		if (
			await sendReminderOnce(key, sent, submission.user.email, {
				authorName: recipientName(submission.user),
				submissionTitle: submission.title,
				submissionUrl: `${env.APP_BASE_URL}/submissions/${submission.id}`,
			})
		)
			sentCount++;
	}

	logger.info(`[reminders] sent ${sentCount} revision reminders`);
	return sentCount;
}

export async function sendDeadlineReminders(): Promise<number> {
	const settings = await getSetting("REMINDER_DEADLINE_SETTINGS");
	if (!settings.enabled || settings.daysBefore.length === 0) {
		logger.debug("[reminders] deadline reminders disabled, skipping");
		return 0;
	}

	const [deadlineStr, dateFormat, timezone] = await Promise.all([
		getSetting("SUBMISSION_DEADLINE"),
		getSetting("DATE_FORMAT"),
		getSetting("CONFERENCE_TIMEZONE"),
	]);
	if (!deadlineStr) return 0;

	const now = new Date();
	if (isDeadlinePassed(deadlineStr, timezone, now)) return 0;

	const isDue = (lastSentAt?: Date) =>
		isReminderDue(settings.daysBefore, deadlineStr, now, lastSentAt, timezone);
	if (!isDue()) return 0;

	const submissions = await prisma.submission.findMany({
		where: { status: { in: ["DRAFT", "REVISE_REQUIRED"] } },
		include: {
			user: {
				select: { id: true, email: true, firstName: true, lastName: true },
			},
		},
	});

	let sentCount = 0;

	for (const submission of submissions) {
		const key = {
			userId: submission.user.id,
			reminderType: "DEADLINE_APPROACHING" as const,
			entityId: submission.id,
		};
		const sent = await remindersSentBefore(key);
		if (!isDue(sent[0]?.sentAt)) continue;

		if (
			await sendReminderOnce(key, sent, submission.user.email, {
				recipientName: recipientName(submission.user),
				submissionTitle: submission.title,
				deadline: formatDate(dateForPattern(deadlineStr), dateFormat),
				daysRemaining: String(calendarDaysBetween(now, deadlineStr, timezone)),
				submissionUrl: `${env.APP_BASE_URL}/submissions/${submission.id}`,
			})
		)
			sentCount++;
	}

	logger.info(`[reminders] sent ${sentCount} deadline reminders`);
	return sentCount;
}
