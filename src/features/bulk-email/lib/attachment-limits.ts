import { UploadValidationError } from "@/shared/server/validate-upload";

/** Only formats with a magic number: the signature validator cannot recognise text files. */
export const EMAIL_ATTACHMENT_EXTENSIONS = [
	"pdf",
	"docx",
	"xlsx",
	"pptx",
	"png",
	"jpg",
	"gif",
	"webp",
	"zip",
] as const;

export const EMAIL_ATTACHMENT_ACCEPT_ATTRIBUTE =
	EMAIL_ATTACHMENT_EXTENSIONS.map((ext) => `.${ext}`).join(",");

export const MAX_ATTACHMENT_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_CAMPAIGN_ATTACHMENTS_BYTES = 25 * 1024 * 1024;

export function assertTotalWithinCap(
	existingBytes: number,
	newBytes: number,
): void {
	if (existingBytes + newBytes > MAX_CAMPAIGN_ATTACHMENTS_BYTES) {
		const maxMb = Math.round(MAX_CAMPAIGN_ATTACHMENTS_BYTES / (1024 * 1024));
		throw new UploadValidationError(
			`Attachments exceed the ${maxMb}MB total limit for one campaign.`,
		);
	}
}
