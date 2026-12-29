import type { JobWithMetadata } from "pg-boss";
import { describe, expect, it, vi } from "vitest";
import { processDocumentGeneration } from "@/features/documents/server/generate";
import {
	type DocumentGenerateJobData,
	handleDocumentGenerateJob,
} from "@/features/documents/server/workers/generate";
import {
	type ExtractionJobData,
	handleExtraction,
} from "@/features/extraction/server/workers/extraction";
import { runAutoPlan } from "@/features/planner/server/autoplan";
import {
	type AutoplanJobData,
	handleAutoplanJob,
} from "@/features/planner/server/workers/autoplan";
import { prisma } from "@/shared/server/db.server";
import { SharedServiceBusyError } from "@/shared/server/sidecar-http";
import { deleteFile, getFileBuffer } from "@/shared/server/storage";
import { createUser } from "./fixtures";

vi.mock("@/features/documents/server/generate", () => ({
	DOCUMENT_GENERATE_QUEUE: "document-generate",
	processDocumentGeneration: vi.fn(),
}));
vi.mock("@/features/planner/server/autoplan", () => ({ runAutoPlan: vi.fn() }));
vi.mock("@/shared/server/storage", () => ({
	getFileBuffer: vi.fn(),
	deleteFile: vi.fn(async () => {}),
}));

function jobAt<T>(data: T, retryCount: number) {
	// SAFETY: the handlers read only these fields.
	return { data, retryCount, retryLimit: 2 } as JobWithMetadata<T>;
}

describe("document generation", () => {
	async function statusAfter(error: Error, retryCount: number) {
		const user = await createUser();
		const { id } = await prisma.generatedDocument.create({
			data: { userId: user.id, name: "Certificate" },
		});
		vi.mocked(processDocumentGeneration).mockRejectedValueOnce(error);
		await expect(
			handleDocumentGenerateJob([
				jobAt<DocumentGenerateJobData>({ documentId: id }, retryCount),
			]),
		).rejects.toThrow(error.message);
		const doc = await prisma.generatedDocument.findUniqueOrThrow({
			where: { id },
		});
		return doc.status;
	}

	it("keeps waiting for a busy service until the last attempt", async () => {
		expect(await statusAfter(new SharedServiceBusyError(), 1)).toBe("PENDING");
		expect(await statusAfter(new SharedServiceBusyError(), 2)).toBe("FAILED");
	});

	it("shows a failure waiting cannot fix right away", async () => {
		expect(await statusAfter(new Error("Missing data"), 0)).toBe("FAILED");
	});
});

describe("jobs somebody is watching", () => {
	const startJob = (queue: string) =>
		prisma.jobProgress.create({ data: { queue, status: "running" } });
	const progressOf = (id: string) =>
		prisma.jobProgress.findUniqueOrThrow({ where: { id } });

	it("extraction reports an error only after the last attempt", async () => {
		const { id } = await startJob("extraction");
		const data: ExtractionJobData = {
			jobId: id,
			storageKey: "k",
			fileName: "a.pdf",
			fileExt: "pdf",
			heuristic: true,
			ai: false,
		};
		vi.mocked(getFileBuffer).mockRejectedValue(new Error("Storage is busy"));

		await expect(handleExtraction([jobAt(data, 1)])).rejects.toThrow("busy");
		expect(await progressOf(id)).toMatchObject({ status: "running" });
		expect(deleteFile).not.toHaveBeenCalled();

		await expect(handleExtraction([jobAt(data, 2)])).rejects.toThrow("busy");
		expect(await progressOf(id)).toMatchObject({
			status: "error",
			error: "Storage is busy",
		});
		expect(deleteFile).toHaveBeenCalledWith("k");
	});

	it("autoplan reports an error only after the last attempt", async () => {
		const { id } = await startJob("autoplan");
		const data: AutoplanJobData = { jobId: id };
		vi.mocked(runAutoPlan).mockRejectedValue(new Error("Planner is busy"));

		await expect(handleAutoplanJob([jobAt(data, 1)])).rejects.toThrow("busy");
		expect(await progressOf(id)).toMatchObject({ status: "running" });

		await expect(handleAutoplanJob([jobAt(data, 2)])).rejects.toThrow("busy");
		expect(await progressOf(id)).toMatchObject({ status: "error" });
	});
});
