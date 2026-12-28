import { toast } from "sonner";
import { expect, it, vi } from "vitest";
import { useMutationRun } from "./use-mutation-run";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

it("reports success only after the refresh", async () => {
	const refresh = vi.fn(async () => {
		expect(toast.success).not.toHaveBeenCalled();
	});
	const run = useMutationRun(refresh);

	expect(await run(async () => 7, "Failed", "Saved")).toBe(7);
	expect(refresh).toHaveBeenCalledOnce();
	expect(toast.success).toHaveBeenCalledExactlyOnceWith("Saved");
});

it("shows a readable reason and skips the refresh on failure", async () => {
	const refresh = vi.fn();
	const run = useMutationRun(refresh);
	const invalid = JSON.stringify([{ message: "Required", path: ["title"] }]);

	expect(
		await run(() => Promise.reject(new Error(invalid)), "Failed"),
	).toBeNull();
	expect(refresh).not.toHaveBeenCalled();
	expect(toast.error).toHaveBeenCalledExactlyOnceWith("Title: Required");
});
