import { expect, it } from "vitest";
import { getSubmissionById } from "@/features/submissions/server/submissions";
import { prisma } from "@/shared/server/db.server";
import { createSubmission, createUser } from "./fixtures";

it("gives the author's edit form the chosen track, which its save writes back", async () => {
	const author = await createUser();
	const track = await prisma.conferenceTrack.create({ data: { name: "AI" } });
	const { id } = await createSubmission(author.id, {
		status: "DRAFT",
		trackId: track.id,
	});

	const detail = await getSubmissionById(id, author.id);
	expect(detail?.submission.trackId).toBe(track.id);
});
