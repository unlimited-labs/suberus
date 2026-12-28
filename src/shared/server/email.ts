import { convert } from "html-to-text";
import nodemailer, { type NodemailerError } from "nodemailer";
import { z } from "zod";
import { env } from "@/env.ts";
import type { EmailEventType } from "@/generated/prisma/enums";
import { logger } from "@/logger.ts";
import { applyPlaceholders, escapeHtml } from "@/shared/lib/placeholders";
import { prisma } from "@/shared/server/db.server";
import { ensureQueueAndSend } from "@/shared/server/queue";

/** Reads a string app-setting straight from the shared KV table; null means the
 * row is unset, an empty string means an admin deliberately cleared it.
 * Deliberately stateless: the bundler emits more than one copy of this module,
 * so any module-level provider registered at startup is null in the other copy
 * (which is what actually sends most mail). */
async function emailSetting(key: string): Promise<string | null> {
	const row = await prisma.appSetting.findUnique({ where: { key } });
	return z.string().safeParse(row?.value).data ?? null;
}

const SENDER = { name: env.SMTP_FROM_NAME, address: env.SMTP_FROM_EMAIL };

/** `from` is a no-reply relay, so replies need steering to a real mailbox. */
async function resolveReplyTo(): Promise<string | null> {
	return (await emailSetting("CONTACT_EMAIL")) || null;
}

// ponytail: mirrors APP_SETTINGS_DEFAULTS — shared/ may not import the settings feature.
const DEFAULT_EMAIL_FOOTER = "Best regards,\n{{conferenceName}}";
const DEFAULT_CONFERENCE_NAME = "Conference Name";

async function resolveEmailFooter(): Promise<string> {
	const footer =
		(await emailSetting("EMAIL_FOOTER_TEXT")) ?? DEFAULT_EMAIL_FOOTER;
	if (!footer) return "";
	const conferenceName =
		(await emailSetting("CONFERENCE_NAME")) || DEFAULT_CONFERENCE_NAME;
	return footer.replace(/\{\{conferenceName\}\}/g, conferenceName);
}

const SMTP_OPTIONS = {
	host: env.SMTP_HOST,
	port: env.SMTP_PORT,
	secure: env.SMTP_SECURE,
	// Gate on auth presence so plaintext-only relays (dev/Mailpit) still work.
	requireTLS: !env.SMTP_SECURE && Boolean(env.SMTP_USER && env.SMTP_PASSWORD),
	connectionTimeout: 10_000,
	greetingTimeout: 10_000,
	// A server scanning 25 MB of attachments stays silent for minutes before it confirms.
	socketTimeout: 5 * 60_000,
	auth:
		env.SMTP_USER && env.SMTP_PASSWORD
			? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
			: undefined,
};

const transporter = nodemailer.createTransport({
	...SMTP_OPTIONS,
	pool: true,
	maxConnections: 5,
});

function textAlternative(html: string): string {
	return convert(html, { wordwrap: false });
}

/** The open connection went silent or dropped, so the server may have taken the mail. */
function lostAfterConnecting(error: Partial<NodemailerError>): boolean {
	if (error.responseCode) return false;
	return (
		error.timeoutType === "SOCKET_TIMEOUT" ||
		(error.code === "ECONNECTION" && error.command === "CONN") ||
		error.syscall === "read" ||
		error.syscall === "write"
	);
}

/** `refused`: this mail will never be taken. `deferred`: this one may be taken later. `uncertain`: it may be out, never repeat it unasked. `unavailable`: it did not go out, the server cannot be used now. */
export type MailFailure = "refused" | "deferred" | "uncertain" | "unavailable";

export function classifyMailFailure(cause: unknown): MailFailure {
	// SAFETY: probing for nodemailer's markers, all of which may be absent.
	const error = cause as Partial<NodemailerError>;
	if (error.code === "EENVELOPE" || error.code === "EMESSAGE") {
		return error.permanent === false ? "deferred" : "refused";
	}
	return lostAfterConnecting(error) ? "uncertain" : "unavailable";
}

export function describeMailFailure(cause: unknown): string {
	if (classifyMailFailure(cause) === "uncertain") {
		return "The mail server did not confirm this e-mail, it may have arrived";
	}
	// A refused connection is an AggregateError with an empty message.
	return (
		(cause instanceof Error && cause.message) ||
		"The mail server did not answer"
	);
}

async function sendWithRetry<T>(send: () => Promise<T>): Promise<void> {
	try {
		await send();
	} catch (err) {
		const failure = classifyMailFailure(err);
		if (failure === "refused" || failure === "uncertain") throw err;
		logger.warn("[smtp] transient send error, retrying:", err);
		await new Promise((r) => setTimeout(r, 2_000));
		await send();
	}
}

/** In E2E mode, tag mail to `*-<runId>@e2e.local` so Mailpit can isolate per run. */
function e2eHeaders(to: string): Record<string, string> | undefined {
	if (!env.E2E) return undefined;
	const testRunIdMatch = to.match(/^[^-]+-([^@]+)@e2e\.local$/);
	return testRunIdMatch?.[1]
		? { "X-Test-Run-Id": testRunIdMatch[1] }
		: undefined;
}

export interface RawEmail {
	to: string;
	subject: string;
	html?: string;
	text?: string;
	cc?: string[];
	bcc?: string[];
	replyTo?: string;
	attachments?: { filename: string; content: Buffer }[];
}

/**
 * Low-level send over the pooled transport. Unlike {@link sendEmail}, this
 * THROWS on failure so callers (e.g. the bulk-email worker) can record
 * per-recipient status. The caller owns subject/body rendering.
 */
export async function sendRawEmail(mail: RawEmail): Promise<void> {
	const headers = e2eHeaders(mail.to);
	const text =
		mail.text ?? (mail.html ? textAlternative(mail.html) : undefined);
	const replyTo = mail.replyTo || (await resolveReplyTo());
	await transporter.sendMail({
		from: SENDER,
		to: mail.to,
		cc: mail.cc?.length ? mail.cc : undefined,
		bcc: mail.bcc?.length ? mail.bcc : undefined,
		replyTo: replyTo || undefined,
		subject: mail.subject,
		html: mail.html,
		text,
		attachments: mail.attachments?.length ? mail.attachments : undefined,
		headers,
	});
}

async function fillTemplate(
	template: { subject: string; body: string; isHtml: boolean },
	variables: Record<string, string>,
): Promise<Pick<RawEmail, "subject" | "html" | "text">> {
	const subject = applyPlaceholders(template.subject, variables, false);
	const body = applyPlaceholders(template.body, variables, template.isHtml);
	const footer = await resolveEmailFooter();
	if (template.isHtml) {
		return {
			subject,
			html: footer ? `${body}<hr><p>${escapeHtml(footer)}</p>` : body,
		};
	}
	return { subject, text: footer ? `${body}\n\n---\n${footer}` : body };
}

async function renderTemplateEmail(
	eventType: EmailEventType,
	to: string,
	variables: Record<string, string>,
): Promise<RawEmail | null> {
	const template = await prisma.emailTemplate.findUnique({
		where: { eventType },
	});
	if (!template) {
		logger.warn(`[email] no template for ${eventType}, nothing sent to ${to}`);
		return null;
	}
	if (!template.isEnabled) return null;
	return {
		to,
		cc: template.ccEmails,
		bcc: template.bccEmails,
		...(await fillTemplate(template, variables)),
	};
}

// Their links are secrets that must not lie in job data, or the caller acts on the result.
const SENT_DIRECTLY: ReadonlySet<EmailEventType> = new Set<EmailEventType>([
	"PASSWORD_RESET",
	"EMAIL_VERIFICATION",
	"ACCOUNT_CREATED",
	"ACCOUNT_CREATED_BY_ADMIN",
	"INVITATION",
	"REVIEWER_REMINDER",
	"REVISION_REMINDER",
	"DEADLINE_APPROACHING",
]);

export const EMAIL_QUEUE = "email";

/** Backs off from half a minute to half an hour, about three hours in all. */
export const MAIL_OUTAGE_RETRY = {
	retryLimit: 10,
	retryDelay: 30,
	retryBackoff: true,
	retryDelayMax: 1800,
} as const;

export interface EmailJobData {
	eventType: EmailEventType;
	mail: RawEmail;
}

async function queueEmail(data: EmailJobData): Promise<boolean> {
	try {
		const jobId = await ensureQueueAndSend(
			EMAIL_QUEUE,
			data,
			MAIL_OUTAGE_RETRY,
		);
		return jobId !== null;
	} catch (error) {
		logger.warn("[email] queue unreachable, sending directly:", error);
		return false;
	}
}

/** Never throws (most callers are fire-and-forget notifications); returns
 * whether the mail was queued or, for the {@link SENT_DIRECTLY} events, reached
 * the transport, for callers that report to a user. */
export async function sendEmail(
	eventType: EmailEventType,
	to: string,
	variables: Record<string, string>,
): Promise<boolean> {
	try {
		const mail = await renderTemplateEmail(eventType, to, variables);
		if (!mail) return false;
		if (
			!SENT_DIRECTLY.has(eventType) &&
			(await queueEmail({ eventType, mail }))
		)
			return true;
		await sendWithRetry(() => sendRawEmail(mail));
		logger.info(`[email] sent ${eventType} to ${to}`);
		return true;
	} catch (error) {
		logger.error(`Failed to send email (${eventType}):`, error);
		return false;
	}
}

export interface SmtpHealthResult {
	status: "healthy" | "error";
	host: string;
	port: number;
	message: string;
}

export async function checkSmtpHealth(): Promise<SmtpHealthResult> {
	const host = env.SMTP_HOST ?? "localhost";
	const port = env.SMTP_PORT;

	try {
		await Promise.race([
			transporter.verify(),
			new Promise((_, reject) =>
				setTimeout(
					() => reject(new Error("SMTP health check timed out")),
					5000,
				),
			),
		]);
		return {
			status: "healthy",
			host,
			port,
			message: "SMTP server is reachable",
		};
	} catch (err) {
		const message = err instanceof Error ? err.message : "Unknown SMTP error";
		logger.warn(`[smtp] health check failed: ${message}`);
		return {
			status: "error",
			host,
			port,
			message,
		};
	}
}

export async function sendTestEmail(
	to: string,
	subject: string,
	body: string,
	isHtml: boolean,
	placeholders: Record<string, string>,
): Promise<void> {
	const { subject: filledSubject, ...content } = await fillTemplate(
		{ subject, body, isHtml },
		placeholders,
	);
	const replyTo = await resolveReplyTo();

	const mailOptions = {
		from: SENDER,
		to,
		replyTo: replyTo || undefined,
		subject: `[TEST] ${filledSubject}`,
		text: content.html && textAlternative(content.html),
		...content,
	};

	// Use a direct transport with retry for one-off test emails
	// to avoid contention with the pooled connection
	const send = async () => {
		const direct = nodemailer.createTransport(SMTP_OPTIONS);
		try {
			await direct.sendMail(mailOptions);
		} finally {
			direct.close();
		}
	};

	try {
		await sendWithRetry(send);
		logger.info(`[email] test sent to ${to}`);
	} catch (err) {
		logger.error("[email] test email failed:", err);
		throw err;
	}
}
