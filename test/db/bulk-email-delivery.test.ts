import { type JobWithMetadata, PgBoss } from "pg-boss";
import { describe, expect, it, vi } from "vitest";
import { env } from "@/env.ts";
import { getCampaign } from "@/features/bulk-email/server/bulk-email";
import {
	retryFailedRecipients,
	stopOrphanedCampaigns,
} from "@/features/bulk-email/server/campaign-job";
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
const UNCONFIRMED = Object.assign(smtpError("ETIMEDOUT"), {
	timeoutType: "SOCKET_TIMEOUT",
});

/** The mail server fails for these addresses only. */
function failFor(errors: Record<string, Error>) {
	vi.mocked(sendRawEmail).mockImplementation(async ({ to }) => {
		if (errors[to]) throw errors[to];
	});
}

const THREE = ["a@x.org", "b@x.org", "c@x.org"];

async function queuedCampaign(emails = THREE) {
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
			totalRecipients: emails.length,
			jobProgressId: jobProgress.id,
			recipients: {
				create: emails.map((email) => ({ email })),
			},
		},
	});
}

const attempt = (
	campaignId: string,
	retryCount = 0,
	signal = new AbortController().signal,
) =>
	handleBulkEmail([
		// SAFETY: the handler reads only these fields.
		{
			data: { campaignId },
			retryCount,
			retryLimit: 10,
			signal,
		} as JobWithMetadata<BulkEmailJobData>,
	]);

const sentTo = () =>
	vi.mocked(sendRawEmail).mock.calls.map(([mail]) => mail.to);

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
	const { id } = await queuedCampaign([...THREE, "d@x.org", "e@x.org"]);
	failFor({ "b@x.org": DOWN, "c@x.org": DOWN, "d@x.org": DOWN });

	await expect(attempt(id)).rejects.toThrow("left 4");
	expect(await stateOf(id)).toEqual({
		status: "SENDING",
		failed: 0,
		recipients: ["SENT", "PENDING", "PENDING", "PENDING", "PENDING"],
	});

	failFor({});
	vi.mocked(sendRawEmail).mockClear();
	await attempt(id, 1);
	expect(await stateOf(id)).toMatchObject({
		status: "SENT",
		recipients: ["SENT", "SENT", "SENT", "SENT", "SENT"],
	});
	expect(sentTo()).toEqual(["b@x.org", "c@x.org", "d@x.org", "e@x.org"]);
});

it("never repeats a mail the server took but did not confirm", async () => {
	const { id } = await queuedCampaign();
	failFor({ "a@x.org": UNCONFIRMED });

	await attempt(id);

	expect(await stateOf(id)).toEqual({
		status: "SENT",
		failed: 1,
		recipients: ["FAILED", "SENT", "SENT"],
	});
	expect(sentTo()).toEqual(THREE);
	expect((await getCampaign(id)).recipients[0]?.delivery).toEqual({
		kind: "FAILED",
		error: expect.stringContaining("may have arrived"),
	});
});

it("stops when its job is taken away from it", async () => {
	const { id } = await queuedCampaign();

	await expect(attempt(id, 0, AbortSignal.abort())).rejects.toThrow();

	expect(sendRawEmail).not.toHaveBeenCalled();
});

it("does not let one mailbox put off for later hold up the others", async () => {
	const { id } = await queuedCampaign();
	failFor({ "a@x.org": PUT_OFF });

	await expect(attempt(id)).rejects.toThrow("left 1");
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

	await expect(attempt(id, 10)).rejects.toThrow("left 1");

	expect(await stateOf(id)).toMatchObject({
		status: "FAILED",
		recipients: ["SENT", "PENDING", "SENT"],
	});
	expect((await getCampaign(id)).recipients[0]?.email).toBe("b@x.org");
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
	expect(sentTo()).toEqual(["b@x.org"]);
	expect(await stateOf(id)).toEqual({
		status: "SENT",
		failed: 0,
		recipients: ["SENT", "SENT", "SENT"],
	});
	await expect(retryFailedRecipients(id, admin.id)).rejects.toMatchObject({
		status: 409,
	});
});

describe("a campaign nobody will send any more", () => {
	const LONG_AGO = new Date(Date.now() - 60 * 60_000);

	it("ends as FAILED unless its job is alive or on its way", async () => {
		const boss = new PgBoss({ connectionString: env.DATABASE_URL });
		await boss.start();
		try {
			await boss.createQueue("bulk-email");
			const [waiting, orphaned, justQueued] = await Promise.all([
				queuedCampaign(),
				queuedCampaign(),
				queuedCampaign(),
			]);
			await prisma.jobProgress.updateMany({
				where: { id: { not: justQueued.jobProgressId ?? "" } },
				data: { createdAt: LONG_AGO },
			});
			const beforeProgressExisted = await prisma.emailCampaign.create({
				data: { status: "SENDING", renderedHtml: "Hi" },
			});
			await boss.send("bulk-email", { campaignId: waiting.id });
			await boss.send(
				"bulk-email",
				{ campaignId: orphaned.id },
				{ retryLimit: 0 },
			);
			const jobs = await boss.findJobs("bulk-email", {
				where: { data: { campaignId: orphaned.id } },
			});
			await boss.cancel("bulk-email", jobs[0]?.id ?? "");

			await stopOrphanedCampaigns(boss);

			const statusOf = async ({ id }: { id: string }) =>
				(await stateOf(id)).status;
			expect(await statusOf(waiting)).toBe("QUEUED");
			expect(await statusOf(justQueued)).toBe("QUEUED");
			expect(await statusOf(orphaned)).toBe("FAILED");
			expect(await statusOf(beforeProgressExisted)).toBe("FAILED");
		} finally {
			await boss.stop({ graceful: false });
		}
	});
});
