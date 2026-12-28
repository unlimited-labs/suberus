// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAffiliation } from "@/shared/server/affiliations-fn";
import { AffiliationSelect } from "./affiliation-select";

vi.mock("@/shared/server/affiliations-fn", () => ({
	createAffiliation: vi.fn(async ({ data }: { data: { name: string } }) => ({
		id: `id-${data.name}`,
		name: data.name,
	})),
	getAffiliationById: vi.fn(async () => null),
	getAffiliations: vi.fn(async () => []),
}));

let saved: { id: string | null; name: string };

function Harness() {
	const [state, setState] = useState<typeof saved>({ id: "agh", name: "AGH" });
	saved = state;
	return (
		<AffiliationSelect
			displayValue={state.name}
			onChange={(id, name) => setState({ id, name })}
			value={state.id}
		/>
	);
}

const input = () => screen.getByRole<HTMLInputElement>("combobox");
const type = (text: string) =>
	fireEvent.change(input(), { target: { value: text } });
const settle = () => act(() => vi.advanceTimersByTimeAsync(250));

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

it("typing over a chosen affiliation drops its id at once", () => {
	render(<Harness />);
	type("Jagiellonian University");
	expect(saved).toEqual({ id: null, name: "Jagiellonian University" });
});

it("leaving the field saves the typed affiliation, every time", async () => {
	render(<Harness />);
	for (const name of ["Jagiellonian University", "ETH"]) {
		type(name);
		fireEvent.blur(input());
		await settle();
		expect(saved).toEqual({ id: `id-${name}`, name });
		expect(input().value).toBe(name);
	}
});

it("leaving the field untouched saves nothing", async () => {
	render(<Harness />);
	fireEvent.focus(input());
	fireEvent.blur(input());
	await settle();
	expect(createAffiliation).not.toHaveBeenCalled();
	expect(saved).toEqual({ id: "agh", name: "AGH" });
});

it("a slow answer for earlier text does not replace what was typed since", async () => {
	let answer = (_: { id: string; name: string }) => {};
	vi.mocked(createAffiliation).mockReturnValueOnce(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	render(<Harness />);
	type("ETH");
	fireEvent.blur(input());
	await settle();
	type("ETH Zurich");
	await act(async () => answer({ id: "eth", name: "ETH" }));

	expect(input().value).toBe("ETH Zurich");
	expect(saved).toEqual({ id: null, name: "ETH Zurich" });
});
