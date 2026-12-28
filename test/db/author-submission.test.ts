import { expect, it } from "vitest";
import { DEFAULT_FULL_PAPER_CONFIG } from "@/features/settings/defaults";
import { SUBMISSION_TYPE_TO_KEY } from "@/features/settings/types";
import { getSubmissionById } from "@/features/submissions/server/submissions";
import { withdrawSubmission } from "@/features/workflow/server/workflow";
import type {
	EditorDecisionType,
	SubmissionStatus,
} from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import { addCompletedReview, createSubmission, createUser } from "./fixtures";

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

	expect((await getSubmissionById(id, author.id))?.typeConfig).toMatchObject({
		isActive: false,
		contentFormat: "FILE",
		allowedExtensions: ["docx"],
		maxFileSizeMb: 25,
	});
});

it.each<[string, EditorDecisionType, SubmissionStatus, number, boolean]>([
	["stands", "REJECT", "REJECTED", 1, true],
	["was withdrawn by an override", "REJECT", "AWAITING_DECISION", 1, false],
	["was settled by a revision", "REVISE_AND_RESUBMIT", "ACCEPTED", 2, false],
	[
		"is about an earlier round",
		"REVISE_AND_RESUBMIT",
		"REVISE_REQUIRED",
		2,
		false,
	],
])(
	"an editor's decision that %s: shown only while it applies",
	async (_, decision, status, currentRound, shown) => {
		const author = await createUser();
		const editor = await createUser("EDITOR");
		const { id } = await createSubmission(author.id, { status, currentRound });
		await prisma.editorDecision.create({
			data: { submissionId: id, editorId: editor.id, round: 1, decision },
		});

		expect((await getSubmissionById(id, author.id))?.decision?.decision).toBe(
			shown ? decision : undefined,
		);
	},
);

it.each<[SubmissionStatus, boolean]>([
	["SUBMITTED", false],
	["RESUBMITTED", false],
	["UNDER_REVIEW", false],
	["REVIEWS_COMPLETE", false],
	["AWAITING_DECISION", false],
	["CONDITIONALLY_ACCEPTED", true],
	["ACCEPTED", true],
])(
	"the author of a work in %s sees its current review: %s, also after withdrawing it",
	async (status, shown) => {
		const author = await createUser();
		const { id } = await createSubmission(author.id, { status });
		await addCompletedReview(id, "ACCEPT");
		const seen = async () =>
			(await getSubmissionById(id, author.id))?.reviews.length;

		expect(await seen()).toBe(shown ? 1 : 0);
		await withdrawSubmission(id, author.id);
		expect(await seen()).toBe(shown ? 1 : 0);
	},
);
