import type { JobWithMetadata } from "pg-boss";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleEmail } from "@/features/email-templates/server/workers/email";
import { logger } from "@/logger.ts";
import { prisma } from "@/shared/server/db.server";
import type { EmailJobData } from "@/shared/server/email";
import { ensureQueueAndSend } from "@/shared/server/queue";
import { DEFAULT_EMAIL_TEMPLATES } from "../../prisma/default-email-templates";

const smtp = vi.hoisted(() => ({
	use: vi.fn(),
	sendMail: vi.fn(async (_mail: { progress: { started: boolean } }) => ({})),
}));
vi.mock("nodemailer", () => ({ default: { createTransport: () => smtp } }));
vi.unmock("@/shared/server/email");
const { sendEmail } = await import("@/shared/server/email");

const decision = {
	authorName: "Pat",
	submissionTitle: "Dendrites",
	letterToAuthor: "Well done {{submissionTitle}}",
	submissionUrl: "https://x.org/submissions/1",
};

beforeEach(async () => {
	await prisma.emailTemplate.createMany({ data: DEFAULT_EMAIL_TEMPLATES });
});

describe("sendEmail", () => {
	it("queues a rendered decision instead of sending it once", async () => {
		expect(await sendEmail("DECISION_ACCEPTED", "pat@x.org", decision)).toBe(
			true,
		);

		expect(smtp.sendMail).not.toHaveBeenCalled();
		expect(ensureQueueAndSend).toHaveBeenCalledWith(
			"email",
			{
				eventType: "DECISION_ACCEPTED",
				mail: expect.objectContaining({
					to: "pat@x.org",
					subject: "Submission Accepted: Dendrites",
					text: expect.stringContaining("Well done {{submissionTitle}}"),
				}),
			},
			expect.objectContaining({ retryBackoff: true }),
		);
	});

	it.each([
		"PASSWORD_RESET",
		"EMAIL_VERIFICATION",
		"INVITATION",
		"ACCOUNT_CREATED_BY_ADMIN",
	] as const)("keeps the %s link out of the queue", async (event) => {
		expect(await sendEmail(event, "pat@x.org", {})).toBe(true);

		expect(ensureQueueAndSend).not.toHaveBeenCalled();
		expect(smtp.sendMail).toHaveBeenCalledOnce();
	});

	it("warns when the event has no template", async () => {
		const warn = vi.spyOn(logger, "warn");
		await prisma.emailTemplate.deleteMany();

		expect(await sendEmail("DECISION_OVERRIDDEN", "pat@x.org", {})).toBe(false);
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining("no template for DECISION_OVERRIDDEN"),
		);
	});

	it("sends directly when the queue is unreachable", async () => {
		vi.mocked(ensureQueueAndSend).mockRejectedValueOnce(new Error("down"));

		expect(await sendEmail("DECISION_ACCEPTED", "pat@x.org", decision)).toBe(
			true,
		);
		expect(smtp.sendMail).toHaveBeenCalledOnce();
	});
});

describe("the e-mail worker", () => {
	const job = (retryCount: number) =>
		// SAFETY: the handler reads only these fields.
		({
			data: {
				eventType: "DECISION_ACCEPTED",
				mail: { to: "pat@x.org", subject: "Accepted", text: "Hi" },
			},
			retryCount,
			retryLimit: 10,
		}) as JobWithMetadata<EmailJobData>;
	const failures = () =>
		prisma.activityLog.findMany({
			where: { type: "EMAIL_FAILED" },
			select: { detail: true },
		});
	const outage = Object.assign(new Error("connect ECONNREFUSED"), {
		code: "ESOCKET",
	});

	it("hands a failure back for another attempt while some remain", async () => {
		smtp.sendMail.mockRejectedValueOnce(outage);

		await expect(handleEmail([job(9)])).rejects.toThrow("ECONNREFUSED");
		expect(await failures()).toEqual([]);
	});

	it("records the failure once the attempts are used up", async () => {
		smtp.sendMail.mockRejectedValueOnce(new AggregateError([outage]));

		await handleEmail([job(10)]);
		expect(await failures()).toEqual([
			{
				detail: expect.objectContaining({
					email: "pat@x.org",
					subject: "Accepted",
					reason: "The mail server did not answer",
				}),
			},
		]);
	});

	it("does not repeat a mail the server may have taken", async () => {
		smtp.sendMail.mockRejectedValueOnce(
			Object.assign(new Error("Timeout"), {
				code: "ETIMEDOUT",
				bodyStarted: true,
			}),
		);

		await handleEmail([job(0)]);
		expect(await failures()).toEqual([
			{
				detail: expect.objectContaining({
					reason: expect.stringContaining("may have arrived"),
				}),
			},
		]);
	});

	it("does not repeat a mail the server refused for good", async () => {
		smtp.sendMail.mockRejectedValueOnce(
			Object.assign(new Error("550 no such user"), {
				code: "EENVELOPE",
				permanent: true,
			}),
		);

		await handleEmail([job(0)]);
		expect(await failures()).toHaveLength(1);
	});

	it("counts an unconfirmed reminder as sent, so it is not repeated daily", async () => {
		const remind = () => sendEmail("DEADLINE_APPROACHING", "pat@x.org", {});

		smtp.sendMail.mockImplementationOnce(async ({ progress }) => {
			progress.started = true;
			throw new Error("Timeout");
		});
		expect(await remind()).toBe(true);

		smtp.sendMail.mockRejectedValueOnce(
			Object.assign(new Error("no such user"), { code: "EENVELOPE" }),
		);
		expect(await remind()).toBe(false);
	});
});
