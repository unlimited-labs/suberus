import { expect, it } from "vitest";
import { deletePresentation } from "@/features/planner/server/presentations";
import { prisma } from "@/shared/server/db.server";
import { createSession, createSubmission, createUser } from "./fixtures";

it("removes a talk after a later one was edited", async () => {
	const user = await createUser();
	const session = await createSession();
	const slots: { id: string }[] = [];
	for (const order of [0, 1, 2, 3]) {
		const submission = await createSubmission(user.id, { status: "ACCEPTED" });
		slots.push(
			await prisma.presentationSlot.create({
				data: {
					sessionId: session.id,
					submissionId: submission.id,
					order,
					durationMin: 15,
				},
			}),
		);
	}
	await prisma.presentationSlot.update({
		where: { id: slots[1].id },
		data: { durationMin: 20 },
	});
	// Without statistics Postgres walks the index in order and hides the clash.
	await prisma.$executeRaw`ANALYZE presentation_slots`;

	await deletePresentation(slots[0].id);

	const left = await prisma.presentationSlot.findMany({
		where: { sessionId: session.id },
		orderBy: { order: "asc" },
	});
	expect(left.map((s) => s.id)).toEqual(slots.slice(1).map((s) => s.id));
});
