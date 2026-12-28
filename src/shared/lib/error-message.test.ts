import { expect, it } from "vitest";
import { orThrow } from "./error-message";

it("turns a refusal into an error with the server's reason", async () => {
	const done = { success: true, id: "s1" };
	expect(await orThrow(Promise.resolve(done))).toBe(done);
	await expect(
		orThrow(Promise.resolve({ success: false, error: "Not a draft" })),
	).rejects.toThrow("Not a draft");
});
