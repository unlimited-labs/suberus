// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ Link: "a" }));

vi.mock("@/shared/hooks/use-unsaved-guard", () => ({
	useUnsavedGuard: vi.fn(),
}));

import { useUnsavedGuard } from "@/shared/hooks/use-unsaved-guard";
import { ReviewForm } from "./review-form";

afterEach(cleanup);

const onSubmit = vi.fn(async () => {});

function renderForm(props: Partial<ComponentProps<typeof ReviewForm>> = {}) {
	render(
		<ReviewForm
			assignmentId="a1"
			onSubmit={onSubmit}
			reviewMode="OPEN"
			scoringCriteria={[{ name: "Clarity vs. rigour", description: "" }]}
			submission={{ title: "Dendrites", type: "ABSTRACT", authors: [] }}
			{...props}
		/>,
	);
}

const asksBeforeLeaving = () => vi.mocked(useUnsavedGuard).mock.lastCall?.[0]();

const submitButton = () =>
	screen.getByRole<HTMLButtonElement>("button", { name: "Submit Review" });

function choose(group: string, name: string | RegExp) {
	const option = within(screen.getByRole("group", { name: group })).getByRole(
		"button",
		{ name },
	);
	fireEvent.click(option);
	expect(option.getAttribute("aria-pressed")).toBe("true");
}

describe("ReviewForm", () => {
	it("can be sent only after every choice is made", async () => {
		renderForm();
		expect(submitButton().disabled).toBe(true);
		expect(screen.queryAllByRole("button", { pressed: true })).toEqual([]);

		choose("Decision", /^Reject/);
		choose("Clarity vs. rigour", "4");
		expect(submitButton().disabled).toBe(true);
		choose("Confidence level", "2");
		expect(submitButton().disabled).toBe(false);

		fireEvent.click(submitButton());
		await waitFor(() =>
			expect(onSubmit).toHaveBeenCalledWith({
				decision: "REJECT",
				scores: { "Clarity vs. rigour": 4 },
				confidenceLevel: 2,
				comments: "",
				privateNotes: "",
			}),
		);
	});

	it("guards typed text until the review is submitted", () => {
		renderForm();
		expect(asksBeforeLeaving()).toBe(false);

		fireEvent.change(screen.getByLabelText("Review Comments"), {
			target: { value: "An hour of work" },
		});
		expect(asksBeforeLeaving()).toBe(true);

		cleanup();
		renderForm({ readOnly: true });
		expect(asksBeforeLeaving()).toBe(false);
	});

	it("lets a submitted review without an attachment still get one", () => {
		const onAttachmentUpload = vi.fn();
		renderForm({
			readOnly: true,
			enableReviewAttachment: true,
			onAttachmentUpload,
		});
		const file = new File(["notes"], "notes.pdf");

		fireEvent.change(screen.getByLabelText("Upload file"), {
			target: { files: [file] },
		});
		fireEvent.click(screen.getByRole("button", { name: "Upload attachment" }));

		expect(onAttachmentUpload).toHaveBeenCalledWith(file);
	});
});
