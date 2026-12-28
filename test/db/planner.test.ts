import { describe, expect, it, vi } from "vitest";
import {
	applyAutoPlan,
	loadAutoplanInputs,
} from "@/features/planner/server/autoplan";
import type { AutoPlanProposal } from "@/features/planner/server/autoplan-types";
import {
	createPresentation,
	deletePresentation,
	movePresentation,
} from "@/features/planner/server/presentations";
import { clearPlan, publishSchedule } from "@/features/planner/server/schedule";
import { deleteSession } from "@/features/planner/server/sessions";
import { getDefaultSetting } from "@/features/settings/defaults";
import { prisma } from "@/shared/server/db.server";
import { deleteFile } from "@/shared/server/storage";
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

describe("slot length", () => {
	const createHourSession = (slotMin?: number) =>
		prisma.programSession.create({
			data: {
				title: "Session",
				startAt: new Date("2027-06-01T10:00:00Z"),
				endAt: new Date("2027-06-01T11:00:00Z"),
				slotMin,
			},
		});
	const drop = async (sessionId: string) => {
		const user = await createUser();
		const talk = await createSubmission(user.id, { status: "ACCEPTED" });
		const { id } = await createPresentation({
			sessionId,
			submissionId: talk.id,
		});
		return slotWithFavorites(id);
	};

	it("gives dropped talks the length chosen for the session", async () => {
		const session = await createHourSession(10);
		for (let i = 0; i < 6; i++) {
			expect((await drop(session.id)).durationMin).toBe(10);
		}
		await expect(drop(session.id)).rejects.toThrow("Session is full");
	});

	it("falls back to the conference default", async () => {
		const session = await createHourSession();
		expect((await drop(session.id)).durationMin).toBe(
			getDefaultSetting("CONFERENCE_DEFAULT_PRESENTATION_MIN"),
		);
	});
});

const createJob = () =>
	prisma.jobProgress.create({ data: { queue: "autoplan", status: "done" } });

async function createProposal(plan: Record<string, string[]>) {
	const job = await createJob();
	const data: AutoPlanProposal = {
		sessions: Object.entries(plan).map(([sessionId, submissionIds]) => ({
			sessionId,
			originalTitle: "Session",
			proposedTitle: "Renamed",
			roomName: null,
			startAt: "2027-06-01T10:00:00.000Z",
			endAt: "2027-06-01T12:00:00.000Z",
			presentations: submissionIds.map((submissionId) => ({
				submissionId,
				title: "Talk",
			})),
		})),
		stats: {
			submissionCount: 0,
			sessionCount: 0,
			targetPerSession: 0,
			sizeMin: 0,
			sizeMax: 0,
		},
	};
	await prisma.autoplanProposal.create({ data: { jobId: job.id, data } });
	return job.id;
}

describe("autoplan", () => {
	it("plans only sessions that hold nothing but plannable talks", async () => {
		const [empty, abstracts, poster, conditional] = await Promise.all(
			Array.from({ length: 4 }, createSession),
		);
		const planned = await createSlot(abstracts.id);
		await createSlot(abstracts.id, { order: 1 });
		await createSlot(poster.id, {}, { type: "POSTER" });
		await createSlot(conditional.id, {}, { status: "CONDITIONALLY_ACCEPTED" });
		await createSlot(poster.id, { order: 1 });

		const job = await createJob();
		const inputs = await loadAutoplanInputs(job.id);

		expect(inputs.sessions.map((s) => s.id).sort()).toEqual(
			[empty.id, abstracts.id].sort(),
		);
		expect(inputs.submissions).toHaveLength(2);
		expect(inputs.submissions.map((s) => s.id)).toContain(planned.submissionId);
	});

	it("keeps favourites and cancellation of the talks it moves", async () => {
		const [a, b] = [await createSession(), await createSession()];
		const first = await createSlot(a.id, { order: 0 });
		const second = await createSlot(a.id, { order: 1, cancelled: true });
		await addFavorite(first.id);
		await addFavorite(second.id);
		const fresh = await createSubmission((await createUser()).id, {
			status: "ACCEPTED",
		});

		await applyAutoPlan(
			await createProposal({
				[a.id]: [second.submissionId, fresh.id],
				[b.id]: [first.submissionId],
			}),
		);

		expect(await slotWithFavorites(first.id)).toMatchObject({
			sessionId: b.id,
			order: 0,
			durationMin: 120,
			favorites: [{ slotId: first.id }],
		});
		expect(await slotWithFavorites(second.id)).toMatchObject({
			sessionId: a.id,
			order: 0,
			durationMin: 60,
			cancelled: true,
			favorites: [{ slotId: second.id }],
		});
		expect(await prisma.presentationSlot.count()).toBe(3);
	});

	it("refuses to overwrite a talk added since the proposal", async () => {
		const session = await createSession();
		const slot = await createSlot(session.id);
		const jobId = await createProposal({ [session.id]: [slot.submissionId] });
		const poster = await createSlot(
			session.id,
			{ order: 1 },
			{ type: "POSTER" },
		);

		await expect(applyAutoPlan(jobId)).rejects.toThrow("not in the plan");
		expect(
			await prisma.presentationSlot.count({ where: { id: poster.id } }),
		).toBe(1);
	});

	it("refuses to schedule a submission withdrawn since the proposal", async () => {
		const session = await createSession();
		const slot = await createSlot(session.id);
		const jobId = await createProposal({ [session.id]: [slot.submissionId] });
		await prisma.submission.update({
			where: { id: slot.submissionId },
			data: { status: "WITHDRAWN" },
		});

		await expect(applyAutoPlan(jobId)).rejects.toThrow("no longer accepted");
	});

	it("is refused on a published program", async () => {
		const session = await createSession();
		const slot = await createSlot(session.id);
		const jobId = await createProposal({ [session.id]: [slot.submissionId] });
		await publishSchedule(slot.submissionId);

		await expect(applyAutoPlan(jobId)).rejects.toThrow("Unpublish the program");
	});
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

describe("deleting an invited talk", () => {
	const createTalk = async (
		sessionId: string,
		type: "INVITED" | "ABSTRACT",
		order: number,
	) => {
		const slot = await createSlot(sessionId, { order }, { type });
		const file = await prisma.file.create({
			data: {
				entityType: "SUBMISSION",
				entityId: slot.submissionId,
				type: "CAMERA_READY",
				storageKey: `camera-ready/${type}.pdf`,
				fileName: "talk.pdf",
				originalName: "talk.pdf",
				mimeType: "application/pdf",
				size: 1,
			},
		});
		await prisma.submission.update({
			where: { id: slot.submissionId },
			data: { cameraReadyFileId: file.id },
		});
		return slot;
	};

	it.each<[string, (slot: { id: string; sessionId: string }) => Promise<void>]>(
		[
			["on its own", (slot) => deletePresentation(slot.id)],
			["with its session", (slot) => deleteSession(slot.sessionId)],
			["with the whole plan", () => clearPlan()],
		],
	)("removes its camera-ready file %s", async (_name, remove) => {
		const session = await createSession();
		const abstract = await createTalk(session.id, "ABSTRACT", 0);
		const invited = await createTalk(session.id, "INVITED", 1);

		await remove(invited);

		expect(await prisma.submission.findMany({ select: { id: true } })).toEqual([
			{ id: abstract.submissionId },
		]);
		expect(
			await prisma.file.findMany({ select: { storageKey: true } }),
		).toEqual([{ storageKey: "camera-ready/ABSTRACT.pdf" }]);
		expect(vi.mocked(deleteFile).mock.calls).toEqual([
			["camera-ready/INVITED.pdf"],
		]);
	});
});
