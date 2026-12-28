// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSettingsSave } from "./use-settings-save";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

function setup() {
	const queryClient = new QueryClient();
	const invalidate = vi.spyOn(queryClient, "invalidateQueries");
	const { result } = renderHook(() => useSettingsSave([["branding"]]), {
		wrapper: ({ children }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		),
	});
	return { save: result.current, invalidate };
}

it("refreshes the saved setting and says so", async () => {
	const { save, invalidate } = setup();

	expect(await save(async () => {}, "Logo uploaded")).toBe(true);
	expect(invalidate).toHaveBeenCalledExactlyOnceWith({
		queryKey: ["branding"],
	});
	expect(toast.success).toHaveBeenCalledExactlyOnceWith("Logo uploaded");
});

it("reports a failed save and claims nothing", async () => {
	const { save, invalidate } = setup();

	expect(
		await save(
			() => Promise.reject(new Error("The file is not an image")),
			"Logo uploaded",
		),
	).toBe(false);
	expect(toast.success).not.toHaveBeenCalled();
	expect(invalidate).not.toHaveBeenCalled();
});
