import {
	grossAmount,
	netAmount,
	parseAmount,
	subtractMoney,
	sumGross,
	sumNet,
} from "@/features/finances/calc";
import type { FeeSummary, FinanceEntryDto } from "./finances";

const round2 = (n: number) => subtractMoney(n, 0);

const withReadableAmount = (entry: FinanceEntryDto): FinanceEntryDto =>
	parseAmount(entry.amountExpr) === null
		? {
				...entry,
				amountExpr: String(entry.amount),
				label: `${entry.label} (check the amount: “${entry.amountExpr}”)`,
			}
		: entry;

export function buildFinanceExportRows(
	storedEntries: FinanceEntryDto[],
	feeSummary: FeeSummary,
): Array<Record<string, number | string>> {
	const entries = storedEntries.map(withReadableAmount);
	const income = entries.filter((e) => e.kind === "INCOME");
	const expenses = entries.filter((e) => e.kind === "EXPENSE");
	const totalIncome = feeSummary.collectedTotal + sumNet(income);
	const totalExpenses = sumGross(expenses);
	const currency = feeSummary.currency;

	const line = (
		type: string,
		item: string,
		contractor: string,
		net: number,
		vatRate: number | null,
		gross: number,
		ordered: string | boolean = "",
		paid: string | boolean = "",
		due: string = "",
	) => ({
		Type: type,
		Item: item,
		Contractor: contractor,
		Net: round2(net),
		"VAT %": vatRate ?? "",
		VAT: subtractMoney(gross, net),
		Gross: round2(gross),
		Ordered: ordered === true ? "yes" : ordered === false ? "no" : "",
		Paid: paid === true ? "yes" : paid === false ? "no" : "",
		Due: due,
		Currency: currency,
	});
	const blank = {
		Type: "",
		Item: "",
		Contractor: "",
		Net: "",
		"VAT %": "",
		VAT: "",
		Gross: "",
		Ordered: "",
		Paid: "",
		Due: "",
		Currency: "",
	};

	return [
		line(
			"Income",
			"Registration fees",
			"",
			feeSummary.collectedTotal,
			null,
			feeSummary.collectedTotal,
		),
		...income.map((e) =>
			line("Income", e.label, "", netAmount(e), null, grossAmount(e)),
		),
		...expenses.map((e) =>
			line(
				"Expense",
				e.label,
				e.contractor ?? "",
				netAmount(e),
				e.vatRate,
				grossAmount(e),
				e.ordered,
				e.paid,
				e.dueDate,
			),
		),
		blank,
		line("Total", "Income", "", totalIncome, null, totalIncome),
		{
			...blank,
			Type: "Total",
			Item: "Expenses",
			Gross: totalExpenses,
		},
		{
			...blank,
			Type: "Total",
			Item: "Net",
			Gross: subtractMoney(totalIncome, totalExpenses),
		},
	];
}
