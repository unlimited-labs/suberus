import { describe, expect, it } from "vitest";
import { EmailEventType } from "@/generated/prisma/enums";
import { DEFAULT_EMAIL_TEMPLATES } from "../../../prisma/default-email-templates";
import { unknownEmailPlaceholders } from "./email-placeholders";

describe("default e-mail templates", () => {
	it.each(Object.values(EmailEventType))(
		"%s has one, using only variables its event passes",
		(eventType) => {
			const templates = DEFAULT_EMAIL_TEMPLATES.filter(
				(t) => t.eventType === eventType,
			);
			expect(templates).toHaveLength(1);
			const [{ subject, body }] = templates;
			expect(
				unknownEmailPlaceholders(eventType, `${subject}\n${body}`),
			).toEqual([]);
		},
	);
});

it("reports a misspelled placeholder and one of another event", () => {
	expect(
		unknownEmailPlaceholders(
			"SUBMISSION_RECEIVED",
			"{{authorName}} {{autorName}} {{reviewUrl}}",
		),
	).toEqual(["autorName", "reviewUrl"]);
});
