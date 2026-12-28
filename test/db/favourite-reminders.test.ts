import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sendNotification } from "web-push";
import { sendFavouriteReminders } from "@/features/planner/server/reminders";
import { setSetting } from "@/features/settings/server/settings";
import { prisma } from "@/shared/server/db.server";
import { createSession, createSubmission, createUser } from "./fixtures";

vi.mock("web-push", () => ({
	setVapidDetails: vi.fn(),
	sendNotification: vi.fn(async () => ({})),
}));
vi.mock("@/env", async (original) => ({
	env: {
		...(await original<typeof import("@/env")>()).env,
		VITE_VAPID_PUBLIC_KEY: "public",
		VAPID_PRIVATE_KEY: "private",
		VAPID_SUBJECT: "mailto:test@test.local",
	},
}));

beforeEach(async () => {
	// The session starts at 10:00 UTC, its second talk at 10:15.
	vi.useFakeTimers({
		toFake: ["Date"],
		now: new Date("2027-06-01T10:12:00Z"),
	});
	await setSetting("SCHEDULE_STATE", { status: "PUBLISHED" });
	await setSetting("CONFERENCE_TIMEZONE", "Europe/Warsaw");
});

afterEach(() => vi.useRealTimers());

async function favouriteSecondTalk(cancelled: boolean) {
	const user = await createUser();
	const session = await createSession();
	const slots = [];
	for (const order of [0, 1]) {
		const submission = await createSubmission(user.id, { status: "ACCEPTED" });
		slots.push(
			await prisma.presentationSlot.create({
				data: {
					sessionId: session.id,
					submissionId: submission.id,
					order,
					durationMin: 15,
					cancelled: cancelled && order === 1,
				},
			}),
		);
	}
	await prisma.pushSubscription.create({
		data: {
			userId: user.id,
			endpoint: "https://push.test/1",
			p256dh: "key",
			auth: "auth",
		},
	});
	await prisma.presentationFavorite.create({
		data: { slotId: slots[1].id, userId: user.id },
	});
}

it("sends a reminder that expires when the talk starts", async () => {
	await favouriteSecondTalk(false);

	expect(await sendFavouriteReminders()).toBe(1);

	const [, payload, options] = vi.mocked(sendNotification).mock.calls[0];
	expect(JSON.parse(String(payload)).title).toBe("Starts at 12:15");
	expect(options?.TTL).toBe(180);
});

it("stays silent about a cancelled talk", async () => {
	await favouriteSecondTalk(true);

	expect(await sendFavouriteReminders()).toBe(0);
	expect(sendNotification).not.toHaveBeenCalled();
});
