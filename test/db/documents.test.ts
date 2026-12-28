import { expect, it } from "vitest";
import { resolvePlaceholders } from "@/features/documents/server/resolve";
import { createSubmission, createUser } from "./fixtures";

it("a certificate names only the holder's own accepted work", async () => {
	const admin = await createUser("ADMIN");
	await createSubmission(admin.id, {
		type: "INVITED",
		status: "ACCEPTED",
		title: "Someone else's keynote",
	});

	const { missing } = await resolvePlaceholders(admin.id);

	expect(missing).toContain("abstractTitle");
});
