import type { EmailEventType } from "@/generated/prisma/enums";
import { extractTokens, unknownTokens } from "@/shared/lib/placeholders";

/** What automatic e-mails can be filled with. An example starting with "/" is a path in this app. */
export const EMAIL_PLACEHOLDERS = {
	authorName: { description: "Author's full name", example: "Ada Lovelace" },
	submissionTitle: {
		description: "Title of the submission",
		example: "Example Submission Title",
	},
	submissionUrl: {
		description: "Link to view the submission",
		example: "/submissions/example",
	},
	firstName: { description: "User's first name", example: "Ada" },
	lastName: { description: "User's last name", example: "Lovelace" },
	affiliation: {
		description: "User's affiliation",
		example: "Example University",
	},
	email: {
		description: "User's e-mail address, used to log in",
		example: "ada@example.com",
	},
	authors: {
		description: "Names of all authors",
		example: "Ada Lovelace, Charles Babbage",
	},
	verificationUrl: {
		description: "Email verification link",
		example: "/verify?token=example",
	},
	conferenceName: {
		description: "Name of the conference",
		example: "Example Conference",
	},
	resetUrl: {
		description: "Password reset link",
		example: "/reset?token=example",
	},
	loginUrl: { description: "Sign-in page", example: "/login" },
	setPasswordUrl: {
		description: "Link to set the first password",
		example: "/reset-password?token=example",
	},
	change: {
		description: "What changed on the account",
		example: "The password was changed.",
	},
	reviewerName: {
		description: "Reviewer's full name",
		example: "Ada Lovelace",
	},
	deadline: { description: "Deadline date", example: "2026-03-15" },
	daysRemaining: { description: "Days left until the deadline", example: "3" },
	reviewUrl: {
		description: "Link to review the submission",
		example: "/reviews/example",
	},
	note: {
		description: "Warning shown when reviewers disagree, otherwise empty",
		example: "Reviewers disagree: an editor decision is needed.",
	},
	letterToAuthor: {
		description: "Editor's decision letter text",
		example: "Dear author, thank you for your submission.",
	},
	previousDecision: {
		description: "Decision before the change",
		example: "ACCEPTED",
	},
	versionNumber: { description: "Revision version number", example: "2" },
	recipientName: { description: "Recipient's name", example: "Ada Lovelace" },
	roleName: { description: "Assigned role name", example: "Reviewer" },
	registrationUrl: {
		description: "Registration link",
		example: "/register?token=example",
	},
	expiresAt: {
		description: "Invitation expiration date",
		example: "2026-04-01",
	},
	companyName: {
		description: "Exhibitor's company name",
		example: "Example Company",
	},
	reason: {
		description: "Reason given by the organizer",
		example: "Thank you for your application.",
	},
	documentName: {
		description: "Name of the document",
		example: "Certificate of Attendance",
	},
	documentsUrl: {
		description: "Link to the user's documents",
		example: "/documents",
	},
} satisfies Record<string, { description: string; example: string }>;

export type EmailPlaceholder = keyof typeof EMAIL_PLACEHOLDERS;

/** The variables each event passes to sendEmail. */
export const EMAIL_EVENT_PLACEHOLDERS = {
	SUBMISSION_RECEIVED: ["authorName", "submissionTitle", "submissionUrl"],
	EMAIL_VERIFICATION: ["firstName", "verificationUrl", "conferenceName"],
	REGISTRATION_LINK: ["registrationUrl", "conferenceName"],
	REGISTRATION_EXISTING_ACCOUNT: [
		"firstName",
		"loginUrl",
		"resetUrl",
		"conferenceName",
	],
	PASSWORD_RESET: ["firstName", "resetUrl", "conferenceName"],
	ACCOUNT_SECURITY_NOTICE: [
		"firstName",
		"change",
		"resetUrl",
		"conferenceName",
	],
	SUBMISSION_WITHDRAWN: ["authorName", "submissionTitle", "submissionUrl"],
	REVIEWER_ASSIGNED: [
		"reviewerName",
		"submissionTitle",
		"deadline",
		"reviewUrl",
	],
	REVIEWER_REMINDER: [
		"reviewerName",
		"submissionTitle",
		"deadline",
		"reviewUrl",
		"daysRemaining",
	],
	REVIEW_SUBMITTED: ["submissionTitle", "reviewerName", "submissionUrl"],
	ALL_REVIEWS_COMPLETE: ["submissionTitle", "submissionUrl", "note"],
	DECISION_ACCEPTED: [
		"authorName",
		"submissionTitle",
		"letterToAuthor",
		"submissionUrl",
	],
	DECISION_CONDITIONALLY_ACCEPTED: [
		"authorName",
		"submissionTitle",
		"letterToAuthor",
		"submissionUrl",
	],
	DECISION_REVISE_REQUIRED: [
		"authorName",
		"submissionTitle",
		"letterToAuthor",
		"submissionUrl",
	],
	DECISION_REJECTED: [
		"authorName",
		"submissionTitle",
		"letterToAuthor",
		"submissionUrl",
	],
	DECISION_OVERRIDDEN: [
		"authorName",
		"submissionTitle",
		"previousDecision",
		"submissionUrl",
	],
	REVISION_RECEIVED: [
		"submissionTitle",
		"authorName",
		"versionNumber",
		"submissionUrl",
	],
	REVISION_REMINDER: ["authorName", "submissionTitle", "submissionUrl"],
	DEADLINE_APPROACHING: [
		"recipientName",
		"submissionTitle",
		"deadline",
		"submissionUrl",
		"daysRemaining",
	],
	INVITATION: ["conferenceName", "roleName", "registrationUrl", "expiresAt"],
	ACCOUNT_CREATED: ["firstName", "conferenceName"],
	ACCOUNT_CREATED_BY_ADMIN: [
		"firstName",
		"email",
		"setPasswordUrl",
		"conferenceName",
	],
	NEW_REGISTRATION_NOTIFY: ["firstName", "lastName", "affiliation"],
	NEW_SUBMISSION_NOTIFY: ["submissionTitle", "authors", "submissionUrl"],
	EXHIBITOR_APPROVED: ["firstName", "companyName", "reason", "conferenceName"],
	EXHIBITOR_REJECTED: ["firstName", "companyName", "reason", "conferenceName"],
	DOCUMENT_GENERATED: [
		"firstName",
		"documentName",
		"documentsUrl",
		"conferenceName",
	],
} satisfies Record<EmailEventType, EmailPlaceholder[]>;

export function unknownEmailPlaceholders(
	eventType: EmailEventType,
	text: string,
): string[] {
	return unknownTokens(
		extractTokens(text),
		EMAIL_EVENT_PLACEHOLDERS[eventType],
	);
}
