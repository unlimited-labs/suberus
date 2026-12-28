import { describe, expect, it, vi } from "vitest";
import { saveExhibitorApplication } from "@/features/exhibitors/server/exhibitors";
import {
	DEFAULT_EXHIBITOR_CONFIG,
	DEFAULT_FULL_PAPER_CONFIG,
	DEFAULT_ORAL_PRESENTATION_CONFIG,
} from "@/features/settings/defaults";
import { SUBMISSION_TYPE_TO_KEY } from "@/features/settings/types";
import { submitDraftOnBehalf } from "@/features/submissions/server/create-for-user";
import { createSubmissionOfFormat } from "@/features/submissions/server/create-submission";
import { submitRevision } from "@/features/submissions/server/revisions";
import {
	submitDraft,
	updateDraftSubmission,
} from "@/features/submissions/server/submissions";
import type { SubmissionType } from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import { deleteFile, uploadFile } from "@/shared/server/storage";
import {
	addCompletedReview,
	createSubmission,
	createUser,
	sentEmails,
	statusOf,
} from "./fixtures";

const author = {
	firstName: "Pat",
	lastName: "Presenter",
	email: "presenter@test.local",
	affiliationId: null,
	affiliationName: "AGH",
	isPresenter: true,
};
const content = {
	title: "Dendrites in cooling melts",
	content: "x".repeat(600),
	authors: [author],
	keywords: ["one", "two", "three"],
};
const pdf = () => new File(["%PDF-1.4\n%%EOF"], "paper.pdf");
const activeType = { ...DEFAULT_ORAL_PRESENTATION_CONFIG, isActive: true };
const filePaper = {
	...DEFAULT_FULL_PAPER_CONFIG,
	contentFormat: "FILE",
	allowedExtensions: ["pdf"],
};
const configure = (type: SubmissionType, value: object) =>
	prisma.appSetting.create({
		data: { key: SUBMISSION_TYPE_TO_KEY[type], value: { ...value } },
	});

describe("submitting a draft", () => {
	it("refuses one the organizer's rules would not accept", async () => {
		await configure("ABSTRACT", activeType);
		const user = await createUser();
		const { id } = await createSubmission(user.id, {
			status: "DRAFT",
			content: "",
		});

		const result = await submitDraft(id, user.id);

		expect(result.error).toContain("Content must be at least 500 characters");
		expect(result.error).toContain("keywords are required");
		expect(await statusOf(id)).toBe("DRAFT");
	});

	it("of a switched-off type is left to an organizer", async () => {
		await configure("ABSTRACT", { ...activeType, isActive: false });
		const [owner, admin] = [await createUser(), await createUser("ADMIN")];
		const result = await createSubmissionOfFormat(
			{ ...content, type: "ABSTRACT", contentFormat: "TEXT", isDraft: true },
			owner.id,
		);
		if (!result.success) throw new Error(result.error);

		expect((await submitDraft(result.id, owner.id)).error).toContain(
			"no longer accepts new submissions",
		);
		expect(await statusOf(result.id)).toBe("DRAFT");

		expect(await submitDraftOnBehalf(result.id, admin.id)).toEqual({
			success: true,
		});
	});

	it("lets an organizer add a file past the author's limit", async () => {
		await configure("FULL_PAPER", {
			...filePaper,
			maxSubmissionsPerUser: 1,
		});
		const [owner, admin] = [await createUser(), await createUser("ADMIN")];
		await createSubmission(owner.id, { type: "FULL_PAPER" });

		// contentFormat is the caller's claim; the type's settings decide.
		const result = await createSubmissionOfFormat(
			{ ...content, type: "FULL_PAPER", contentFormat: "TEXT", file: pdf() },
			owner.id,
			admin.id,
		);

		if (!result.success) throw new Error(result.error);
		expect(await statusOf(result.id)).toBe("SUBMITTED");
		expect(
			await prisma.activityLog.count({
				where: { submissionId: result.id, performedBy: owner.id },
			}),
		).toBe(0);
	});
});

describe("a revision", () => {
	const toRevise = async (type: SubmissionType = "ABSTRACT") => {
		const owner = await createUser();
		const submission = await createSubmission(owner.id, {
			type,
			status: "REVISE_REQUIRED",
		});
		return { owner, id: submission.id };
	};

	it("keeps to the organizer's limits", async () => {
		const { owner, id } = await toRevise();
		const result = await submitRevision(id, owner.id, "REVISE_REQUIRED", {
			...content,
			content: "short",
		});
		expect(result.success).toBe(false);
		expect(await statusOf(id)).toBe("REVISE_REQUIRED");
	});

	it("can be repeated after the file store failed", async () => {
		await configure("FULL_PAPER", filePaper);
		const { owner, id } = await toRevise("FULL_PAPER");
		const attempt = () =>
			submitRevision(id, owner.id, "REVISE_REQUIRED", {
				...content,
				file: pdf(),
			});

		vi.mocked(uploadFile).mockRejectedValueOnce(new Error("store is down"));
		await expect(attempt()).rejects.toThrow("store is down");
		expect(await statusOf(id)).toBe("REVISE_REQUIRED");
		expect(sentEmails()).toEqual([]);

		expect(await attempt()).toEqual({ success: true, versionNumber: 2 });
		const { currentVersion } = await prisma.submission.findUniqueOrThrow({
			where: { id },
			include: { currentVersion: true },
		});
		expect(currentVersion?.fileId).not.toBeNull();
	});

	it("removes the stored file when the submission is no longer revisable", async () => {
		await configure("FULL_PAPER", filePaper);
		const { owner, id } = await toRevise("FULL_PAPER");
		await prisma.submission.update({
			where: { id },
			data: { status: "WITHDRAWN" },
		});

		const result = await submitRevision(id, owner.id, "REVISE_REQUIRED", {
			...content,
			file: pdf(),
		});

		expect(result.success).toBe(false);
		expect(deleteFile).toHaveBeenCalledTimes(1);
		expect(await prisma.file.count()).toBe(0);
	});

	it("goes back to the same reviewers though their editor is gone", async () => {
		const { owner, id } = await toRevise();
		const { reviewer } = await addCompletedReview(id, "REVISE_AND_RESUBMIT");

		await submitRevision(id, owner.id, "REVISE_REQUIRED", content);

		expect(
			await prisma.reviewAssignment.findFirst({ where: { round: 2 } }),
		).toMatchObject({ reviewerId: reviewer.id, assignedBy: null });
	});
});

describe("author links to accounts", () => {
	const linked = (submissionId: string) =>
		prisma.submissionAuthor.findMany({
			where: { submissionId },
			select: { email: true, userId: true },
		});

	it("survive an edit after the account changed its address", async () => {
		const owner = await createUser();
		const coauthor = await createUser("AUTHOR", "new@test.local");
		const { id } = await createSubmission(owner.id, { status: "DRAFT" });
		await prisma.submissionAuthor.updateMany({
			where: { submissionId: id },
			data: { userId: coauthor.id },
		});

		await updateDraftSubmission(id, owner.id, {
			...content,
			type: "ABSTRACT",
			contentFormat: "TEXT",
		});

		expect(await linked(id)).toEqual([
			{ email: author.email, userId: coauthor.id },
		]);
	});

	it("exist for a speaker of an exhibitor's presentation", async () => {
		await configure("EXHIBITOR", {
			...DEFAULT_EXHIBITOR_CONFIG,
			isActive: true,
			allowExhibitorPresentation: true,
		});
		const company = await createUser("EXHIBITOR");
		const speaker = await createUser("AUTHOR", author.email);
		await prisma.exhibitor.create({ data: { userId: company.id } });

		await saveExhibitorApplication(company.id, {
			companyName: "ACME",
			presentation: {
				title: content.title,
				content: content.content,
				authors: content.authors,
			},
		});

		const submission = await prisma.submission.findFirstOrThrow();
		expect(await linked(submission.id)).toEqual([
			{ email: author.email, userId: speaker.id },
		]);
	});
});
