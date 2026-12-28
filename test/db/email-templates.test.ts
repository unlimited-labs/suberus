import { expect, it } from "vitest";
import { prisma } from "@/shared/server/db.server";
import { updateEmailTemplate } from "@/shared/server/email-templates";

it("switches off a template with an unknown placeholder but never on", async () => {
	await prisma.emailTemplate.create({
		data: { eventType: "REVIEWER_REMINDER", subject: "Hi", body: "{{nmae}}" },
	});
	const save = (isEnabled: boolean) =>
		updateEmailTemplate("REVIEWER_REMINDER", {
			subject: "Hi",
			body: "{{nmae}}",
			ccEmails: [],
			bccEmails: [],
			isEnabled,
		});

	expect(await save(false)).toMatchObject({ isEnabled: false });
	await expect(save(true)).rejects.toMatchObject({ status: 400 });
});
