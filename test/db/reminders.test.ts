import { addDays, subDays } from "date-fns";
import { describe, expect, it } from "vitest";
import {
	sendDeadlineReminders,
	sendReviewerReminders,
	sendRevisionReminders,
} from "@/features/submissions/server/reminders";
import type { EmailEventType } from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import { createSubmission, createUser, sentEmails } from "./fixtures";

const now = new Date();
const setting = (key: string, value: object | string) =>
	prisma.appSetting.upsert({
		where: { key },
		update: { value },
		create: { key, value },
	});
const deadlineIn = (days: number) =>
	setting("SUBMISSION_DEADLINE", addDays(now, days).toISOString().slice(0, 10));

/** Rows as earlier versions stored them: the index is a position in the settings list. */
const alreadySent = (
	key: { userId: string; entityId: string; reminderType: EmailEventType },
	...sentAt: Date[]
) =>
	prisma.sentReminder.createMany({
		data: sentAt.map((at, i) => ({ ...key, reminderIndex: i, sentAt: at })),
	});

describe("submission deadline", () => {
	async function draft() {
		await setting("CONFERENCE_TIMEZONE", "UTC");
		await setting("REMINDER_DEADLINE_SETTINGS", {
			enabled: true,
			daysBefore: [7, 3, 1],
		});
		const user = await createUser();
		const { id } = await createSubmission(user.id, { status: "DRAFT" });
		return {
			userId: user.id,
			entityId: id,
			reminderType: "DEADLINE_APPROACHING" as const,
		};
	}

	it("sends one mail when several thresholds have passed at once", async () => {
		await draft();
		await deadlineIn(1);

		expect(await sendDeadlineReminders()).toBe(1);
		expect(await sendDeadlineReminders()).toBe(0);
		expect(sentEmails()).toHaveLength(1);
	});

	it("reminds again at the next threshold", async () => {
		const key = await draft();
		await deadlineIn(3);
		await alreadySent(key, subDays(now, 4));

		expect(await sendDeadlineReminders()).toBe(1);
	});

	it("does not repeat a reminder sent before the upgrade", async () => {
		const key = await draft();
		await deadlineIn(2);
		await alreadySent(key, subDays(now, 5), subDays(now, 1));

		expect(await sendDeadlineReminders()).toBe(0);
	});

	it("starts over when the deadline is moved", async () => {
		const key = await draft();
		await deadlineIn(1);
		await alreadySent(
			key,
			subDays(now, 20),
			subDays(now, 16),
			subDays(now, 14),
		);

		expect(await sendDeadlineReminders()).toBe(1);
	});
});

it("reviewers get one mail per run and new ones for a moved deadline", async () => {
	await setting("REMINDER_REVIEWER_SETTINGS", {
		enabled: true,
		daysBefore: [3, 1],
	});
	const [author, reviewer] = [await createUser(), await createUser("REVIEWER")];
	const submission = await createSubmission(author.id);
	const { id } = await prisma.reviewAssignment.create({
		data: {
			submissionId: submission.id,
			reviewerId: reviewer.id,
			deadline: addDays(now, 1),
		},
	});

	expect(await sendReviewerReminders()).toBe(1);
	expect(await sendReviewerReminders()).toBe(0);

	await prisma.sentReminder.updateMany({ data: { sentAt: subDays(now, 10) } });
	expect(await sendReviewerReminders()).toBe(1);
	expect(await prisma.sentReminder.count({ where: { entityId: id } })).toBe(2);
});

describe("revision", () => {
	async function reviseRequested(...daysAgo: number[]) {
		await setting("REMINDER_REVISION_SETTINGS", {
			enabled: true,
			intervalDays: 7,
			maxCount: 2,
		});
		const user = await createUser();
		const { id } = await createSubmission(user.id, {
			status: "REVISE_REQUIRED",
		});
		await prisma.activityLog.createMany({
			data: daysAgo.map((days) => ({
				type: "SUBMISSION_STATUS_CHANGED" as const,
				submissionId: id,
				detail: { toStatus: "REVISE_REQUIRED" },
				createdAt: subDays(now, days),
			})),
		});
		return {
			userId: user.id,
			entityId: id,
			reminderType: "REVISION_REMINDER" as const,
		};
	}

	it("counts reminders of the second round from zero", async () => {
		const key = await reviseRequested(60, 8);
		await alreadySent(key, subDays(now, 50), subDays(now, 40));

		expect(await sendRevisionReminders()).toBe(1);
		expect(await sendRevisionReminders()).toBe(0);
	});

	it("waits a full interval after the second request", async () => {
		const key = await reviseRequested(60, 1);
		await alreadySent(key, subDays(now, 40));

		expect(await sendRevisionReminders()).toBe(0);
	});
});
