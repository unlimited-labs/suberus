import { expect, it } from "vitest";
import { DEFAULT_FULL_PAPER_CONFIG } from "@/features/settings/defaults";
import { SUBMISSION_TYPE_TO_KEY } from "@/features/settings/types";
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

it("keeps the file rules of a type that was switched off, for its revisions", async () => {
	const author = await createUser();
	await prisma.appSetting.create({
		data: {
			key: SUBMISSION_TYPE_TO_KEY.FULL_PAPER,
			value: {
				...DEFAULT_FULL_PAPER_CONFIG,
				isActive: false,
				contentFormat: "FILE",
				allowedExtensions: ["docx"],
				maxFileSizeMb: 25,
			},
		},
	});
	const { id } = await createSubmission(author.id, {
		type: "FULL_PAPER",
		status: "REVISE_REQUIRED",
	});

	expect((await getSubmissionById(id, author.id))?.typeConfig).toEqual({
		contentFormat: "FILE",
		allowedExtensions: ["docx"],
		maxFileSizeMb: 25,
	});
});
