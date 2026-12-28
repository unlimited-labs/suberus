import { beforeEach, describe, expect, it } from "vitest";
import { getPresentationDetail } from "@/features/planner/server/favorites";
import { findPublicCameraReadyFile } from "@/features/planner/server/public-content";
import { getDefaultSetting } from "@/features/settings/defaults";
import { setSetting } from "@/features/settings/server/settings";
import type { SubmissionStatus } from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import { createSession, createSubmission, createUser } from "./fixtures";

beforeEach(async () => {
	await setSetting("SCHEDULE_STATE", { status: "PUBLISHED" });
	await setSetting("SUBMISSION_TYPE_ORAL_PRESENTATION", {
		...getDefaultSetting("SUBMISSION_TYPE_ORAL_PRESENTATION"),
		contentFormat: "FILE",
	});
});

async function scheduleTalk(status: SubmissionStatus, cancelled = false) {
	const user = await createUser();
	const submission = await createSubmission(user.id, {
		status,
		content: "Dendrites grow",
		acknowledgment: "Thanks",
	});
	const file = await prisma.file.create({
		data: {
			entityType: "SUBMISSION",
			entityId: submission.id,
			type: "CAMERA_READY",
			fileName: "talk.pdf",
			originalName: "talk.pdf",
			storageKey: `camera-ready/${submission.id}.pdf`,
			mimeType: "application/pdf",
			size: 1,
			uploadedById: user.id,
		},
	});
	await prisma.submission.update({
		where: { id: submission.id },
		data: {
			cameraReadyFileId: file.id,
			keywords: { create: { keyword: { create: { name: "steel" } } } },
		},
	});
	const session = await createSession();
	const slot = await prisma.presentationSlot.create({
		data: {
			sessionId: session.id,
			submissionId: submission.id,
			order: 0,
			durationMin: 15,
			cancelled,
		},
	});
	return { slotId: slot.id, sequentialNumber: submission.sequentialNumber };
}

describe("public content of a scheduled talk", () => {
	it.each(["ACCEPTED", "CONDITIONALLY_ACCEPTED"] as const)(
		"is open while the talk is %s",
		async (status) => {
			const { slotId, sequentialNumber } = await scheduleTalk(status);

			expect(await getPresentationDetail(slotId)).toMatchObject({
				content: "Dendrites grow",
				acknowledgment: "Thanks",
				keywords: ["steel"],
				cameraReadyUrl: `/api/program/camera-ready/${slotId}`,
			});
			expect(await findPublicCameraReadyFile({ id: slotId })).toMatchObject({
				originalName: "talk.pdf",
			});
			expect(
				await findPublicCameraReadyFile({ submission: { sequentialNumber } }),
			).not.toBeNull();
		},
	);

	it.each([
		["cancelled", "ACCEPTED", true],
		["withdrawn", "WITHDRAWN", false],
		["rejected", "REJECTED", false],
	] as const)(
		"is hidden for a %s talk, apart from its authors",
		async (_label, status, cancelled) => {
			const { slotId, sequentialNumber } = await scheduleTalk(
				status,
				cancelled,
			);

			expect(await getPresentationDetail(slotId)).toMatchObject({
				content: "",
				acknowledgment: null,
				keywords: [],
				cameraReadyUrl: null,
				authors: [{ firstName: "Pat", lastName: "Presenter" }],
			});
			expect(await findPublicCameraReadyFile({ id: slotId })).toBeNull();
			expect(
				await findPublicCameraReadyFile({ submission: { sequentialNumber } }),
			).toBeNull();
		},
	);
});
