import { describe, expect, it } from "vitest";
import { movePresentation } from "@/features/planner/server/presentations";
import { prisma } from "@/shared/server/db.server";
import { createSession, createSubmission, createUser } from "./fixtures";

async function createSlot(
	sessionId: string,
	data: { order?: number; durationMin?: number; cancelled?: boolean } = {},
	submissionData: Parameters<typeof createSubmission>[1] = {},
) {
	const user = await createUser();
	const submission = await createSubmission(user.id, {
		status: "ACCEPTED",
		...submissionData,
	});
	return prisma.presentationSlot.create({
		data: {
			sessionId,
			submissionId: submission.id,
			order: 0,
			durationMin: 15,
			...data,
		},
	});
}

async function addFavorite(slotId: string) {
	const user = await createUser();
	await prisma.presentationFavorite.create({
		data: { slotId, userId: user.id },
	});
}

const slotWithFavorites = (id: string) =>
	prisma.presentationSlot.findUniqueOrThrow({
		where: { id },
		include: { favorites: true },
	});

describe("movePresentation", () => {
	it("keeps favourites, length and cancellation", async () => {
		const [from, to] = [await createSession(), await createSession()];
		await createSlot(to.id, { order: 3 });
		const slot = await createSlot(from.id, {
			durationMin: 25,
			cancelled: true,
		});
		await addFavorite(slot.id);

		await movePresentation(slot.id, to.id);

		expect(await slotWithFavorites(slot.id)).toMatchObject({
			sessionId: to.id,
			order: 4,
			durationMin: 25,
			cancelled: true,
			favorites: [{ slotId: slot.id }],
		});
	});

	it("leaves the talk where it was when the target is full", async () => {
		const [from, to] = [await createSession(), await createSession()];
		await createSlot(to.id, { durationMin: 110 });
		const slot = await createSlot(from.id);

		await expect(movePresentation(slot.id, to.id)).rejects.toThrow(
			"Session is full",
		);
		expect((await slotWithFavorites(slot.id)).sessionId).toBe(from.id);
	});
});
