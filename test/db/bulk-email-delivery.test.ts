import type { JobWithMetadata } from "pg-boss";
import { expect, it, vi } from "vitest";
import { getCampaign } from "@/features/bulk-email/server/bulk-email";
import { retryFailedRecipients } from "@/features/bulk-email/server/campaign-job";
import {
	type BulkEmailJobData,
	handleBulkEmail,
} from "@/features/bulk-email/server/workers/bulk-email";
import { prisma } from "@/shared/server/db.server";
import { sendRawEmail } from "@/shared/server/email";
import { ensureQueueAndSend } from "@/shared/server/queue";
import { createUser } from "./fixtures";

const smtpError = (code: string, permanent?: boolean) =>
	Object.assign(new Error(`${code} from the server`), { code, permanent });
const DOWN = smtpError("ESOCKET");
const REFUSED = smtpError("EENVELOPE", true);
const PUT_OFF = smtpError("EENVELOPE", false);

/** The mail server fails for these addresses only. */
function failFor(errors: Record<string, Error>) {
	vi.mocked(sendRawEmail).mockImplementation(async ({ to }) => {
		if (errors[to]) throw errors[to];
	});
}

async function queuedCampaign() {
	const jobProgress = await prisma.jobProgress.create({
		data: { queue: "bulk-email" },
	});
	return prisma.emailCampaign.create({
		data: {
			subject: "Hi",
			format: "PLAIN",
			bodySource: "Hi",
			renderedHtml: "Hi",
			status: "QUEUED",
			totalRecipients: 3,
			jobProgressId: jobProgress.id,
			recipients: {
				create: ["a@x.org", "b@x.org", "c@x.org"].map((email) => ({ email })),
			},
		},
	});
}

const attempt = (campaignId: string, retryCount = 0) =>
	handleBulkEmail([
		// SAFETY: the handler reads only these fields.
		{
			data: { campaignId },
			retryCount,
			retryLimit: 10,
		} as JobWithMetadata<BulkEmailJobData>,
	]);

async function stateOf(id: string) {
	const campaign = await prisma.emailCampaign.findUniqueOrThrow({
		where: { id },
		include: { recipients: { orderBy: { email: "asc" } } },
	});
	return {
		status: campaign.status,
		failed: campaign.failedCount,
		recipients: campaign.recipients.map((r) => r.status),
	};
}

it("keeps the rest pending through a mail server outage and resumes", async () => {
	const { id } = await queuedCampaign();
	failFor({ "b@x.org": DOWN });

	await expect(attempt(id)).rejects.toThrow("ESOCKET");
	expect(await stateOf(id)).toEqual({
		status: "SENDING",
		failed: 0,
		recipients: ["SENT", "PENDING", "PENDING"],
	});

	failFor({});
	vi.mocked(sendRawEmail).mockClear();
	await attempt(id, 1);
	expect(await stateOf(id)).toMatchObject({
		status: "SENT",
		recipients: ["SENT", "SENT", "SENT"],
	});
	expect(vi.mocked(sendRawEmail).mock.calls.map(([mail]) => mail.to)).toEqual([
		"b@x.org",
		"c@x.org",
	]);
});

it("does not let one mailbox put off for later hold up the others", async () => {
	const { id } = await queuedCampaign();
	failFor({ "a@x.org": PUT_OFF });

	await expect(attempt(id)).rejects.toThrow("put off 1");
	expect((await stateOf(id)).recipients).toEqual(["PENDING", "SENT", "SENT"]);

	await attempt(id, 10);
	expect(await stateOf(id)).toEqual({
		status: "SENT",
		failed: 1,
		recipients: ["FAILED", "SENT", "SENT"],
	});
});

it("ends as FAILED with a message when the attempts run out", async () => {
	const { id, jobProgressId } = await queuedCampaign();
	failFor({ "b@x.org": DOWN });

	await expect(attempt(id, 10)).rejects.toThrow("ESOCKET");

	expect(await stateOf(id)).toMatchObject({
		status: "FAILED",
		recipients: ["SENT", "PENDING", "PENDING"],
	});
	expect(
		await prisma.jobProgress.findUnique({ where: { id: jobProgressId ?? "" } }),
	).toMatchObject({
		status: "error",
		error: expect.stringContaining("Retry failed"),
	});
});

it("retries only the recipients who did not get the mail", async () => {
	const admin = await createUser("ADMIN");
	const { id } = await queuedCampaign();
	failFor({ "b@x.org": REFUSED });
	await attempt(id);
	expect(await stateOf(id)).toMatchObject({ status: "SENT", failed: 1 });
	expect((await getCampaign(id)).recipients[0]).toMatchObject({
		email: "b@x.org",
		delivery: { kind: "FAILED" },
	});

	await retryFailedRecipients(id, admin.id);
	expect(ensureQueueAndSend).toHaveBeenCalledWith(
		"bulk-email",
		{ campaignId: id, scheduledAt: null },
		expect.objectContaining({ retryBackoff: true }),
	);
	await expect(retryFailedRecipients(id, admin.id)).rejects.toMatchObject({
		status: 409,
	});

	failFor({});
	vi.mocked(sendRawEmail).mockClear();
	await attempt(id);
	expect(vi.mocked(sendRawEmail).mock.calls.map(([mail]) => mail.to)).toEqual([
		"b@x.org",
	]);
	expect(await stateOf(id)).toEqual({
		status: "SENT",
		failed: 0,
		recipients: ["SENT", "SENT", "SENT"],
	});
	await expect(retryFailedRecipients(id, admin.id)).rejects.toMatchObject({
		status: 409,
	});
});
