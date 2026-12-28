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
