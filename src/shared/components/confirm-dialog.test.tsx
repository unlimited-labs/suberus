// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./confirm-dialog";

afterEach(cleanup);

function renderDialog(busy: boolean) {
	const onOpenChange = vi.fn();
	const onConfirm = vi.fn();
	render(
		<ConfirmDialog
			busy={busy}
			description="It is gone for good."
			onConfirm={onConfirm}
			onOpenChange={onOpenChange}
			open
			title="Delete document?"
		/>,
	);
	return { onOpenChange, onConfirm };
}

describe("ConfirmDialog", () => {
	it("confirms and closes when idle", () => {
		const { onOpenChange, onConfirm } = renderDialog(false);
		fireEvent.click(screen.getByRole("button", { name: "Delete" }));
		fireEvent.click(screen.getByRole("button", { name: "Close" }));

		expect(onConfirm).toHaveBeenCalledOnce();
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("stays open and says what is happening while busy", () => {
		const { onOpenChange, onConfirm } = renderDialog(true);
		fireEvent.click(screen.getByRole("button", { name: "Deleting..." }));
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		fireEvent.click(screen.getByRole("button", { name: "Close" }));

		expect(onConfirm).not.toHaveBeenCalled();
		expect(onOpenChange).not.toHaveBeenCalled();
	});
});
