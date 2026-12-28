import { expect, it } from "vitest";
import { GENERIC_ERROR_MESSAGE } from "@/shared/errors/sanitize";
import { getErrorMessage, orThrow } from "./error-message";

it("turns a refusal into an error with the server's reason", async () => {
	const done = { success: true, id: "s1" };
	expect(await orThrow(Promise.resolve(done))).toBe(done);
	await expect(
		orThrow(Promise.resolve({ success: false, error: "Not a draft" })),
	).rejects.toThrow("Not a draft");
});

it("says what failed instead of the browser's or the server's jargon", () => {
	expect(
		getErrorMessage(new TypeError("Failed to fetch"), "Failed to save"),
	).toBe("Failed to save. Check your connection and try again.");

	const internal = Object.assign(new Error(GENERIC_ERROR_MESSAGE), {
		requestId: "r1",
	});
	expect(getErrorMessage(internal, "Failed to save")).toBe(
		"Failed to save (Reference: r1)",
	);
});
