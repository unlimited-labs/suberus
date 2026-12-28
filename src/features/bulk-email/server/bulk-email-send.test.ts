import { describe, expect, it } from "vitest";
import { renderEmailContent } from "./bulk-email-render";
import { buildRecipientMail } from "./bulk-email-send";

const recipient = {
	email: "ann@x.com",
	firstName: "Ann",
	lastName: "Lee",
	titles: "Paper A, Paper B",
	data: {},
};

describe("buildRecipientMail", () => {
	it("substitutes placeholders into an HTML body (escaping values)", () => {
		const mail = buildRecipientMail(
			{ subject: "Hi {{firstName}}", body: "<p>{{title}}</p>", isHtml: true },
			{ ...recipient, titles: "<b>X</b>" },
		);
		expect(mail.to).toBe("ann@x.com");
		expect(mail.subject).toBe("Hi Ann");
		expect(mail.html).toBe("<p>&lt;b&gt;X&lt;/b&gt;</p>");
		expect(mail.text).toBeUndefined();
	});

	it("routes a plain body to text without escaping", () => {
		const mail = buildRecipientMail(
			{ subject: "Hello", body: "Titles: {{title}}", isHtml: false },
			recipient,
		);
		expect(mail.text).toBe("Titles: Paper A, Paper B");
		expect(mail.html).toBeUndefined();
	});

	it("substitutes a custom placeholder from the recipient's sheet data", () => {
		const mail = buildRecipientMail(
			{ subject: "Hi", body: "Room at {{hotel}}.", isHtml: false },
			{ ...recipient, data: { hotel: "Riverside Hotel" } },
		);
		expect(mail.text).toBe("Room at Riverside Hotel.");
	});

	it("leaves no {{title}} token when the recipient has no submissions", () => {
		const mail = buildRecipientMail(
			{ subject: "Hi", body: "Your work: {{title}}.", isHtml: false },
			{ ...recipient, titles: "" },
		);
		expect(mail.text).toBe("Your work: .");
		expect(mail.text).not.toContain("{{title}}");
	});

	async function sendMarkdown(source: string, data: Record<string, string>) {
		const { body, isHtml } = await renderEmailContent("MARKDOWN", source);
		return buildRecipientMail(
			{ subject: "Hi", body, isHtml },
			{ ...recipient, data },
		).html;
	}

	it.each([
		["[form]({{link}})", 'href="https://x.org/?a=1&amp;b=2"'],
		["[form](https://y.org/{{code}}?a=1&b={{code}})", "y.org/K7?a=1&amp;b=K7"],
		["https://y.org/{{code}}", '<a href="https://y.org/K7">https://y.org/K7'],
		["[mail](mailto:{{address}})", 'href="mailto:a@b.org"'],
		["![logo]({{link}})", 'src="https://x.org/?a=1&amp;b=2"'],
	])("fills a placeholder in a Markdown address: %s", async (source, html) => {
		expect(
			await sendMarkdown(source, {
				link: " https://x.org/?a=1&b=2",
				code: "K7",
				address: "a@b.org",
			}),
		).toContain(html);
	});

	it.each(["javascript:alert(1)", "&#106;avascript:alert(1)", "data:x", ""])(
		"drops the address, not the text, when the value is %j",
		async (link) => {
			expect(await sendMarkdown("[form]({{link}})", { link })).toBe(
				"<p><a>form</a></p>\n",
			);
		},
	);
});
