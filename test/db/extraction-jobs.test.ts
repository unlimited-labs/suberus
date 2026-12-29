import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	type ExtractionRequester,
	enqueueExtractionJob,
	getExtractionJob,
	purgeOldExtractionJobs,
} from "@/features/extraction/server/extraction-queue";
import { setSetting } from "@/features/settings/server/settings";
import type { UserRole } from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";
import { ensureQueueAndSend } from "@/shared/server/queue";
import { allowRequestFor } from "@/shared/server/rate-limit";
import { uploadFile } from "@/shared/server/storage";
import { createUser } from "./fixtures";

vi.mock("@/shared/server/rate-limit", async (original) => ({
	...(await original<typeof import("@/shared/server/rate-limit")>()),
	allowRequestFor: vi.fn(() => true),
}));

const docx = readFileSync("e2e/submissions/fixtures/extraction-sample.docx");
const enqueue = (user: ExtractionRequester) =>
	enqueueExtractionJob(docx, "paper.docx", user);
const refusal = (user: ExtractionRequester) =>
	enqueue(user).then(
		() => "accepted",
		(error) => (error instanceof Response ? error.status : error),
	);

beforeEach(async () => {
	vi.mocked(allowRequestFor).mockReturnValue(true);
	await setSetting("EXTRACTION_ENABLED", true);
});

describe("reading a file", () => {
	async function expectNoTrace() {
		expect(await prisma.jobProgress.count()).toBe(0);
		expect(uploadFile).not.toHaveBeenCalled();
		expect(ensureQueueAndSend).not.toHaveBeenCalled();
	}

	it("starts for an author with a confirmed address", async () => {
		const user = await createUser();
		const { jobId } = await enqueue(user);
		expect(await getExtractionJob(jobId, user.id)).toMatchObject({
			notFound: false,
			status: "pending",
		});
		expect(allowRequestFor).toHaveBeenCalledWith(
			`extraction:${user.id}`,
			20,
			3_600_000,
		);
	});

	it("is refused while extraction is switched off", async () => {
		await setSetting("EXTRACTION_ENABLED", false);
		expect(await refusal(await createUser("ADMIN"))).toBe(403);
		await expectNoTrace();
	});

	it("is refused until the address is confirmed", async () => {
		const user = await createUser();
		expect(await refusal({ ...user, emailVerified: false })).toBe(403);
		await expectNoTrace();
	});

	it("is refused over the hourly limit, except to staff", async () => {
		vi.mocked(allowRequestFor).mockReturnValue(false);
		expect(await refusal(await createUser())).toBe(429);
		await expectNoTrace();
		for (const role of ["EDITOR", "ADMIN"] satisfies UserRole[]) {
			expect(await refusal(await createUser(role))).toBe("accepted");
		}
	});
});

it("only the person who sent the file reads the result, and only of an extraction", async () => {
	const [owner, other, admin] = [
		await createUser(),
		await createUser(),
		await createUser("ADMIN"),
	];
	const done = (queue: string) =>
		prisma.jobProgress.create({
			data: {
				queue,
				status: "done",
				createdById: owner.id,
				result: { title: "Unpublished" },
			},
		});
	const [extraction, autoplan] = [
		await done("extraction"),
		await done("autoplan"),
	];

	expect(await getExtractionJob(extraction.id, owner.id)).toMatchObject({
		result: { title: "Unpublished" },
	});
	for (const { id } of [other, admin]) {
		expect(await getExtractionJob(extraction.id, id)).toEqual({
			notFound: true,
		});
	}
	expect(await getExtractionJob(autoplan.id, owner.id)).toEqual({
		notFound: true,
	});
});

it("results go after a day, fresh ones and other jobs stay", async () => {
	const at = (queue: string, hoursAgo: number) =>
		prisma.jobProgress.create({
			data: {
				queue,
				status: "done",
				updatedAt: new Date(Date.now() - hoursAgo * 3_600_000),
			},
		});
	await at("extraction", 25);
	const kept = [await at("extraction", 23), await at("autoplan", 1000)];

	expect(await purgeOldExtractionJobs()).toBe(1);
	const left = await prisma.jobProgress.findMany({ select: { id: true } });
	expect(left.map(({ id }) => id).toSorted()).toEqual(
		kept.map(({ id }) => id).toSorted(),
	);
});
