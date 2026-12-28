import { expect, it } from "vitest";
import {
	bulkAssignReviewer,
	bulkChangeStatus,
} from "@/features/submissions/server/admin-submissions";
import { createSubmission, createUser, statusOf } from "./fixtures";

it("a bulk change names the submissions it could not change", async () => {
	const admin = await createUser("ADMIN");
	const ready = await createSubmission(admin.id, {
		status: "AWAITING_DECISION",
	});
	const early = await createSubmission(admin.id, { title: "Too early" });

	const result = await bulkChangeStatus(
		[ready.id, early.id],
		"ACCEPTED",
		admin.id,
	);

	expect(result.updated).toBe(1);
	expect(result.errors).toEqual([expect.stringMatching(/^"Too early": ./)]);
	expect(await statusOf(ready.id)).toBe("ACCEPTED");
});

it("a bulk assignment names the submissions that got no reviewer", async () => {
	const admin = await createUser("ADMIN");
	const reviewer = await createUser("REVIEWER");
	const { id } = await createSubmission(admin.id);
	await bulkAssignReviewer([id], reviewer.id, admin.id);

	const again = await bulkAssignReviewer([id], reviewer.id, admin.id);

	expect(again.assigned).toBe(0);
	expect(again.errors).toEqual([expect.stringMatching(/^"Dendrites": ./)]);
});
