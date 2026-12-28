import { expect, it } from "vitest";
import { buildFinanceExportRows } from "./finance-export-rows";
import type { FinanceEntryDto } from "./finances";

const entry = (over: Partial<FinanceEntryDto>): FinanceEntryDto => ({
	id: "e",
	kind: "EXPENSE",
	label: "Venue",
	amount: 0,
	amountExpr: "10.10",
	contractor: null,
	vatRate: 23,
	amountIsGross: false,
	dueDate: "",
	paid: false,
	ordered: false,
	...over,
});

it("totals equal the sum of the exported rows, like on the board", () => {
	const rows = buildFinanceExportRows(
		[
			entry({}),
			entry({}),
			entry({}),
			entry({ kind: "INCOME", amountExpr: "1 200", vatRate: null }),
		],
		{ collectedTotal: 0.1, currency: "EUR", types: [] },
	);

	const expenses = rows.filter((r) => r.Type === "Expense");
	expect(expenses.map((r) => [r.Net, r.VAT, r.Gross])).toEqual(
		Array.from({ length: 3 }, () => [10.1, 2.32, 12.42]),
	);
	const total = (item: string) =>
		rows.find((r) => r.Type === "Total" && r.Item === item)?.Gross;
	expect(total("Expenses")).toBe(37.26);
	expect(total("Income")).toBe(1200.1);
	expect(total("Net")).toBe(1162.84);
});

it("an amount that can no longer be read keeps the recorded one and is pointed out", () => {
	const rows = buildFinanceExportRows(
		[
			entry({ amountExpr: "813.0081", amount: 813.01 }),
			entry({ amountExpr: "12.345", amount: 12.35, vatRate: null }),
		],
		{ collectedTotal: 0, currency: "EUR", types: [] },
	);

	expect(
		rows
			.filter((r) => r.Type === "Expense")
			.map((r) => [r.Item, r.Net, r.Gross]),
	).toEqual([
		["Venue", 813.01, 1000],
		["Venue (check the amount: “12.345”)", 12.35, 12.35],
	]);
	expect(rows.find((r) => r.Item === "Expenses")?.Gross).toBe(1012.35);
});
