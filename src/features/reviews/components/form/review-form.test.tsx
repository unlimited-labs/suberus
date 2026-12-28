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

const submitButton = () =>
	screen.getByRole<HTMLButtonElement>("button", { name: "Submit Review" });

describe("ReviewForm", () => {
	it("can be sent only after every choice is made", async () => {
		renderForm();
		expect(submitButton().disabled).toBe(true);

		fireEvent.click(screen.getByRole("button", { name: /^Reject/ }));
		fireEvent.click(
			within(screen.getByTestId("scoring-criterion")).getByText("4"),
		);
		expect(submitButton().disabled).toBe(true);
		fireEvent.click(
			within(screen.getByTestId("confidence-field")).getByText("2"),
		);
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
});
