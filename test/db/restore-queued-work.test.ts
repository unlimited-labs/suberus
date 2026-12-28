import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { prisma } from "@/shared/server/db.server";
import { createUser } from "./fixtures";

const release = () =>
	prisma.$executeRawUnsafe(
		readFileSync("scripts/backup/release-queued-work.sql", "utf8"),
	);

it("gives work whose queued job is gone back to the organizer", async () => {
	const scheduledAt = new Date("2030-01-01T08:00:00Z");
	await prisma.emailCampaign.createMany({
		data: (["SCHEDULED", "QUEUED", "SENDING", "SENT"] as const).map(
			(status) => ({
				subject: status,
				status,
				scheduledAt,
				renderedHtml: "x",
			}),
		),
	});
	await prisma.announcement.createMany({
		data: (["SCHEDULED", "PUBLISHING", "PUBLISHED"] as const).map((status) => ({
			subject: status,
			status,
			scheduledAt,
			renderedHtml: "x",
		})),
	});
	const user = await createUser();
	await prisma.generatedDocument.create({
		data: { userId: user.id, name: "Certificate", status: "PENDING" },
	});

	await release();

	const draft = { status: "DRAFT", scheduledAt: null, renderedHtml: null };
	expect(
		await prisma.emailCampaign.findMany({ orderBy: { subject: "asc" } }),
	).toMatchObject([
		{ subject: "QUEUED", ...draft },
		{ subject: "SCHEDULED", ...draft },
		{ subject: "SENDING", ...draft },
		{ subject: "SENT", status: "SENT", scheduledAt },
	]);
	expect(
		await prisma.announcement.findMany({ orderBy: { subject: "asc" } }),
	).toMatchObject([
		{ subject: "PUBLISHED", status: "PUBLISHED", scheduledAt },
		{ subject: "PUBLISHING", ...draft },
		{ subject: "SCHEDULED", ...draft },
	]);
	expect(await prisma.generatedDocument.findFirst()).toMatchObject({
		status: "FAILED",
		error: expect.stringContaining("Generate it again"),
	});
});
