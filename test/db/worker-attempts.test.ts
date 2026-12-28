import type { JobWithMetadata } from "pg-boss";
import { describe, expect, it, vi } from "vitest";
import { processDocumentGeneration } from "@/features/documents/server/generate";
import {
	type DocumentGenerateJobData,
	handleDocumentGenerateJob,
} from "@/features/documents/server/workers/generate";
import { prisma } from "@/shared/server/db.server";
import { SharedServiceBusyError } from "@/shared/server/sidecar-http";
import { createUser } from "./fixtures";

vi.mock("@/features/documents/server/generate", () => ({
	DOCUMENT_GENERATE_QUEUE: "document-generate",
	processDocumentGeneration: vi.fn(),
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
