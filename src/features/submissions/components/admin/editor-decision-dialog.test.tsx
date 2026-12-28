// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EditorDecisionDialog } from "./editor-decision-dialog";

vi.mock("use-webmcp-tool", () => ({ useWebMCP: vi.fn() }));
vi.mock("@/features/workflow/api/workflow", () => ({
	submitEditorDecisionFn: vi.fn(),
}));

const queryClient = new QueryClient();
const onOpenChange = vi.fn();
const dialog = (open: boolean) => (
	<QueryClientProvider client={queryClient}>
		<EditorDecisionDialog
			canDecide
			onOpenChange={onOpenChange}
			open={open}
			submissionId="s1"
			submissionTitle="Dendrites"
		/>
	</QueryClientProvider>
);
const letter = () => screen.getByLabelText<HTMLTextAreaElement>(/^Letter/);

afterEach(cleanup);

it("keeps the letter through a click outside and a closed dialog", async () => {
	const { rerender } = render(dialog(true));
	fireEvent.change(letter(), { target: { value: "Dear author" } });

	fireEvent.pointerDown(document.body);
	fireEvent.mouseDown(document.body);
	fireEvent.click(document.body);
	expect(onOpenChange).not.toHaveBeenCalled();

	fireEvent.keyDown(letter(), { key: "Escape" });
	expect(onOpenChange.mock.lastCall?.[0]).toBe(false);
	rerender(dialog(false));
	rerender(dialog(true));
	expect(letter().value).toBe("Dear author");
});

it("says which decision is chosen", () => {
	render(dialog(true));
	const group = within(screen.getByRole("group", { name: "Your Decision" }));
	fireEvent.click(group.getByRole("button", { name: /^Reject/ }));

	expect(
		group.getAllByRole("button", { pressed: true }).map((b) => b.textContent),
	).toEqual([expect.stringContaining("Reject")]);
});
