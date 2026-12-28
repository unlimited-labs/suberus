// @vitest-environment jsdom
import { redirect } from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { errorSanitizeMiddleware } from "./error-middleware";

vi.mock("@/logger", () => ({ logger: { error: vi.fn() } }));

const callFailingWith = (cause: unknown) =>
	// SAFETY: only `next` is read.
	errorSanitizeMiddleware.options.client?.({
		next: () => Promise.reject(cause),
	} as never);

it("hands the browser the reason of a refusal as an error message", async () => {
	const refusal = new Response("You cannot change your own role", {
		status: 403,
	});
	await expect(callFailingWith(refusal)).rejects.toThrow(
		new Error("You cannot change your own role"),
	);
});

it("lets redirects through", async () => {
	const toLogin = redirect({ to: "/login" });
	await expect(callFailingWith(toLogin)).rejects.toBe(toLogin);
});
