import { type MutationOptions, onlineManager } from "@tanstack/react-query";
import { toast } from "sonner";
import { beforeEach, expect, it, vi } from "vitest";
import { getContext } from "./root-provider";

vi.mock("@/features/planner/offline", () => ({ setupOfflineProgram: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

beforeEach(() => {
	vi.clearAllMocks();
	onlineManager.setOnline(true);
});

async function fail(options: MutationOptions, message = "You cannot do that") {
	const { queryClient } = getContext();
	await queryClient
		.getMutationCache()
		.build(queryClient, {
			mutationFn: () => Promise.reject(new Error(message)),
			...options,
		})
		.execute(undefined)
		.catch(() => {});
}

it("shows the server's reason when a mutation does not handle its error", async () => {
	await fail({});
	expect(toast.error).toHaveBeenCalledExactlyOnceWith("You cannot do that");
});

it("falls back to the mutation's own text when the error has none", async () => {
	const meta = { errorMessage: "Failed to delete" };
	await fail({ meta });
	await fail({ meta }, "");
	expect(vi.mocked(toast.error).mock.calls).toEqual([
		["You cannot do that"],
		["Failed to delete"],
	]);
});

it("fails at once when offline instead of waiting for the network", async () => {
	onlineManager.setOnline(false);
	await fail({});
	expect(toast.error).toHaveBeenCalledOnce();
});

it.each([
	["its own onError", { onError: () => {} }],
	["an inline error", { meta: { showsOwnError: true } }],
])("stays quiet for a mutation with %s", async (_name, options) => {
	await fail(options);
	expect(toast.error).not.toHaveBeenCalled();
});
