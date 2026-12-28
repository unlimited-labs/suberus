import {
	BILLING_AUDIT_LABELS as LABELS,
	billingColumnsToForm,
} from "@/features/settings/billing-details-rules";
import { formatSurveyAnswerValue } from "@/features/survey/labels";
import {
	formatSubmissionRoles,
	vatIdStatusLabels,
} from "@/features/users/labels";
import type { SurveyQuestionType } from "@/generated/prisma/enums";
import type { AdminUser } from "./users";
import type { VatIdConsultationSummary } from "./vat-id-consultations";

export type ExportUser = Pick<
	AdminUser,
	| "firstName"
	| "lastName"
	| "email"
	| "title"
	| "affiliation"
	| "role"
	| "submissionRoles"
	| "isActive"
	| "fee"
	| "needInvoice"
	| "billingText"
	| "billingOrganization"
	| "billingStreet"
	| "billingPostalCode"
	| "billingCity"
	| "vatId"
	| "vatIdCheck"
	| "country"
	| "createdAt"
	| "lastLoginAt"
	| "surveyAnswers"
> & { latestVatIdConsultation: VatIdConsultationSummary | null };

export interface ExportQuestion {
	id: string;
	fieldName: string | null;
	label: string;
	type: SurveyQuestionType;
}

export type FormatExportDate = (date: Date | null | undefined) => string;

function freeColumnName(name: string, taken: ReadonlySet<string>): string {
	let free = name;
	for (let n = 2; taken.has(free); n++) free = `${name} (${n})`;
	return free;
}

function buildSurveyColumns(
	surveyAnswers: ExportUser["surveyAnswers"],
	questions: ExportQuestion[],
	fixedNames: string[],
): Record<string, string> {
	const answerByQuestion = new Map(
		surveyAnswers.map((a) => [a.questionId, a.value]),
	);
	const taken = new Set(fixedNames);
	const columns: Record<string, string> = {};
	for (const q of questions) {
		const name = freeColumnName(q.fieldName ?? q.label, taken);
		taken.add(name);
		columns[name] = formatSurveyAnswerValue(
			q.type,
			answerByQuestion.get(q.id) ?? "",
		);
	}
	// oxlint-disable-next-line anti-slop/no-known-value-widening -- survey questions name these columns at runtime
	return columns;
}

function billingColumns(user: ExportUser) {
	const billing = billingColumnsToForm(user);
	return {
		"Need Invoice": user.needInvoice ? "True" : "False",
		"Billing details (text)": billing.billingText,
		[LABELS.billingOrganization]: billing.billingOrganization,
		[LABELS.billingStreet]: billing.billingStreet,
		[LABELS.billingPostalCode]: billing.billingPostalCode,
		[LABELS.billingCity]: billing.billingCity,
		[LABELS.country]: user.country ?? "",
		[LABELS.vatId]: billing.vatId,
	};
}

function vatIdCheckColumns(
	check: ExportUser["vatIdCheck"],
	fmtDate: FormatExportDate,
) {
	return {
		"VAT ID status": check ? vatIdStatusLabels[check.status] : "",
		"VAT ID checked at": fmtDate(check?.checkedAt),
		"Registry name": check?.registryName ?? "",
	};
}

function vatIdConsultationColumns(
	consultation: ExportUser["latestVatIdConsultation"],
	fmtDate: FormatExportDate,
) {
	return {
		"VAT ID consultation number": consultation?.requestIdentifier ?? "",
		"VAT ID consultation date": fmtDate(consultation?.checkedAt),
		"VAT ID consultation status": consultation
			? vatIdStatusLabels[consultation.status]
			: "",
	};
}

export function buildUserExportRow(
	user: ExportUser,
	questions: ExportQuestion[],
	fmtDate: FormatExportDate,
) {
	const fixed = {
		"First Name": user.firstName ?? "",
		"Last Name": user.lastName ?? "",
		Email: user.email,
		Title: user.title ?? "",
		Affiliation: user.affiliation ?? "",
		Role: user.role,
		Submissions: formatSubmissionRoles(user.submissionRoles),
		Status: user.isActive ? "Active" : "Inactive",
		"Fee Status": user.fee?.paid ? "Paid" : "Unpaid",
		"Fee Type": user.fee?.type ?? "",
		"Fee Paid At": fmtDate(user.fee?.paidAt),
		...billingColumns(user),
		...vatIdCheckColumns(user.vatIdCheck, fmtDate),
		...vatIdConsultationColumns(user.latestVatIdConsultation, fmtDate),
		"Registration Date": fmtDate(user.createdAt),
		"Last Login": fmtDate(user.lastLoginAt),
	};
	return {
		...fixed,
		...buildSurveyColumns(user.surveyAnswers, questions, Object.keys(fixed)),
	};
}
