// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ChairsSection } from "./chairs-section";

const addChair = vi.fn();

vi.mock("./session-editor-context", () => ({
	useSessionEditor: () => ({
		session: { chairs: [] },
		users: [
			{
				id: "u1",
				firstName: "Anna",
				lastName: "Nowak",
				email: "head.office@test.local",
			},
			{ id: "u2", firstName: "Jan", lastName: "Kowal", email: "jk@test.local" },
		],
		mutations: { addChair },
	}),
}));

afterEach(cleanup);

it("finds a chair by an e-mail that does not resemble the name", async () => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	Element.prototype.scrollIntoView = () => {};
	const view = render(<ChairsSection />);
	fireEvent.click(view.getByTestId("session-editor-add-chair"));
	fireEvent.change(
		await view.findByPlaceholderText("Search by name or email..."),
		{ target: { value: "head.office" } },
	);

	expect(view.queryByText("Jan Kowal")).toBeNull();
	fireEvent.click(view.getByText("Anna Nowak"));
	expect(addChair).toHaveBeenCalledWith("u1");
});
