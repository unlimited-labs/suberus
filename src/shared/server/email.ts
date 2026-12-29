import { convert } from "html-to-text";
import nodemailer, {
	type NodemailerError,
	type SendMailOptions,
	type Transporter,
} from "nodemailer";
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
reportBodyStart(transporter);

function textAlternative(html: string): string {
	return convert(html, { wordwrap: false });
}

interface TrackedMail extends SendMailOptions {
	progress?: { started: boolean };
}

/** The body starts flowing only once the server has accepted the recipient and DATA. */
function reportBodyStart(transport: Pick<Transporter, "use">): void {
	transport.use("stream", (mail, done) => {
		// SAFETY: set by `deliver`, passed through sendMail's options.
		const { progress } = mail.data as TrackedMail;
		mail.message.processFunc((body) =>
			body.once("resume", () => {
				if (progress) progress.started = true;
			}),
		);
		done();
	});
}

interface MailError extends NodemailerError {
	/** The text was already on its way, so the server may have taken the mail. */
	bodyStarted?: boolean;
}

/** `refused`: this mail will never be taken. `deferred`: this one may be taken later. `uncertain`: it may be out, never repeat it unasked. `unavailable`: it did not go out, the server cannot be used now. */
export type MailFailure = "refused" | "deferred" | "uncertain" | "unavailable";

export function classifyMailFailure(cause: unknown): MailFailure {
	// SAFETY: probing for nodemailer's markers, all of which may be absent.
	const error = cause as Partial<MailError>;
	if (error.code === "EENVELOPE" || error.code === "EMESSAGE") {
		return error.permanent === false ? "deferred" : "refused";
	}
	if (error.responseCode) return "unavailable";
	return error.bodyStarted ? "uncertain" : "unavailable";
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

async function deliver(
	transport: Pick<Transporter, "sendMail">,
	mail: SendMailOptions,
): Promise<void> {
	const progress = { started: false };
	const tracked: TrackedMail = { ...mail, progress };
	try {
		await transport.sendMail(tracked);
	} catch (error) {
		if (progress.started && error instanceof Error) {
			Object.assign(error, { bodyStarted: true });
		}
		throw error;
	}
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
	await deliver(transporter, {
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
	"REGISTRATION_LINK",
	"REGISTRATION_EXISTING_ACCOUNT",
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
 * the server, for callers that report to a user. An unconfirmed mail counts as
 * sent, so that nobody repeats it. */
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
		return classifyMailFailure(error) === "uncertain";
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
		reportBodyStart(direct);
		try {
			await deliver(direct, mailOptions);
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
