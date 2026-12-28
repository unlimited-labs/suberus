import { expect, it } from "vitest";
import { deliverCampaignAnnouncement } from "@/features/announcements/server/campaign-delivery";
import { createCampaignAnnouncement } from "@/features/announcements/server/from-campaign";
import { prisma } from "@/shared/server/db.server";
import { createUser } from "./fixtures";

it("keeps the copies already delivered when the campaign is sent again", async () => {
	const [served, waiting] = [await createUser(), await createUser()];
	const { id: campaignId } = await prisma.emailCampaign.create({ data: {} });
	const save = (subject: string) =>
		createCampaignAnnouncement({
			campaignId,
			createdById: served.id,
			subject,
			bodySource: "Hi",
			renderedBodyTemplate: "Hi",
			dataColumns: {},
			userIds: [served.id, waiting.id],
		});
	const announcementId = (await save("First")) ?? "";
	await deliverCampaignAnnouncement({
		announcementId,
		userId: served.id,
		subject: "First",
		bodyTemplate: "Hi",
		values: {},
	});

	await save("Second");

	const copies = await prisma.announcementRecipient.findMany({
		where: { announcementId },
		select: { userId: true, renderedSubject: true },
	});
	expect(copies).toHaveLength(2);
	expect(copies).toEqual(
		expect.arrayContaining([
			{ userId: served.id, renderedSubject: "First" },
			{ userId: waiting.id, renderedSubject: null },
		]),
	);
});
