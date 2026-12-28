// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { useAppForm } from "@/shared/hooks/use-app-form";

afterEach(cleanup);

const schema = z.object({
	size: z.string().min(1, "Size is required"),
	minutes: z.number(),
	isActive: z.boolean(),
});

function TypeForm({ prefix }: { prefix: string }) {
	const form = useAppForm({
		defaultValues: { size: "5", minutes: 15, isActive: false },
		validators: { onChange: schema },
	});
	return (
		<section aria-label={prefix}>
			<form.AppField name="size">
				{(field) => (
					<field.InputField
						id={`${prefix}-size`}
						label={`${prefix} size`}
						max={100}
						min={1}
						type="number"
					/>
				)}
			</form.AppField>
			<form.AppField name="minutes">
				{(field) => (
					<field.InputField
						id={`${prefix}-minutes`}
						label={`${prefix} minutes`}
						parse={(text) => Math.max(1, Number(text))}
						type="number"
					/>
				)}
			</form.AppField>
			<form.AppField name="isActive">
				{(field) => (
					<field.SwitchField
						description="Shown to authors"
						id={`${prefix}-isActive`}
						label={`${prefix} active`}
						switchPosition="end"
					/>
				)}
			</form.AppField>
			<form.Subscribe selector={(s) => s.values}>
				{(values) => <output>{JSON.stringify(values)}</output>}
			</form.Subscribe>
		</section>
	);
}

function renderTwoForms() {
	return render(
		<>
			<TypeForm prefix="Poster" />
			<TypeForm prefix="Paper" />
		</>,
	);
}

describe("form fields with their own ids", () => {
	it("keeps two forms with the same field names apart", () => {
		const { getByRole } = renderTwoForms();
		const poster = getByRole("switch", { name: "Poster active" });
		const paper = getByRole("switch", { name: "Paper active" });

		fireEvent.click(paper);

		expect(poster.getAttribute("aria-checked")).toBe("false");
		expect(paper.getAttribute("aria-checked")).toBe("true");
		expect(paper.getAttribute("aria-describedby")).toBe(
			"Paper-isActive-description",
		);
	});

	it("points the input at its own error", () => {
		const { getByLabelText, getByRole } = renderTwoForms();
		const input = getByLabelText("Paper size");
		fireEvent.change(input, { target: { value: "" } });
		fireEvent.blur(input);

		expect(getByRole("alert").id).toBe("Paper-size-error");
		expect(input.getAttribute("aria-describedby")).toBe("Paper-size-error");
	});

	it("stores a parsed number, not the typed text", () => {
		const { getByLabelText, getByText } = render(<TypeForm prefix="Poster" />);
		fireEvent.change(getByLabelText("Poster minutes"), {
			target: { value: "0" },
		});

		expect(getByText(/"minutes":1,/)).toBeTruthy();
	});
});
