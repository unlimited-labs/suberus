import { z } from "zod";
import {
	createCampaignFromSheet,
	cancelScheduledSend,
	createDraftCampaign,
	finalizeAndEnqueue,
	getCampaign,
	listCampaigns,
	placeholderIssues,
	saveDraft,
	sendCampaignTest,
} from "@/features/bulk-email/server/bulk-email";
import {
	campaignCheckInput,
	campaignCreateInput,
	campaignDraftInput,
	campaignIdInput,
	campaignSendInput,
	sheetCampaignCreateInput,
} from "@/features/bulk-email/validations";
import { MCP_SCOPE_EMAIL_SEND } from "@/shared/lib/mcp-scopes";
import { sheetMatchInput } from "@/shared/lib/sheet-mapping";
import {
	ADMIN_AND_EDITOR,
	defineTool,
	type McpTool,
} from "@/shared/server/mcp/define-tool";
import { matchSheetRows } from "@/shared/server/sheet-match";

const createDraft = defineTool({
	name: "email_draft_create",
	title: "Create email draft",
	description:
		"Start an email campaign addressed to the given user ids (get them from users_list). Recipient names and submission titles are snapshotted now, so later profile edits don't change the send. Ids that no longer exist are dropped silently — check the returned totalRecipients against what you asked for. Fill the campaign in with email_draft_update.",
	input: campaignCreateInput,
	roles: ADMIN_AND_EDITOR,
	scope: MCP_SCOPE_EMAIL_SEND,
	async handler(input, actor) {
		return createDraftCampaign(input.userIds, actor.id);
	},
});

const updateDraft = defineTool({
	name: "email_draft_update",
	title: "Update email draft",
	description:
		"Set subject, body and format of a draft campaign. Format is PLAIN, MARKDOWN or MJML. The body may use the placeholders {{firstName}}, {{lastName}} and {{title}}, plus any key the campaign carries from an imported spreadsheet (email_campaign_get returns dataColumns, mapping each key to the spreadsheet heading it came from), filled per recipient. A token that matches no key blocks sending, so check with email_draft_check. Set saveToProfile to also leave the message on each recipient's dashboard as an announcement (MJML degrades to plain text there). Every field is overwritten, including replyTo and saveToProfile when omitted, so send the whole draft. Only works while the campaign is still a draft.",
	input: campaignDraftInput,
	roles: ADMIN_AND_EDITOR,
	scope: MCP_SCOPE_EMAIL_SEND,
	destructive: true,
	async handler(input) {
		const { id, ...draft } = input;
		await saveDraft(id, draft);
		return { success: true };
	},
});

const sendTest = defineTool({
	name: "email_draft_test",
	title: "Send test email",
	description:
		"Send a single [TEST] copy of the draft to your own account address, with placeholders filled from a random recipient. Use it before email_send.",
	input: campaignIdInput,
	roles: ADMIN_AND_EDITOR,
	scope: MCP_SCOPE_EMAIL_SEND,
	async handler(input, actor) {
		await sendCampaignTest(input.id, actor.email);
		return { sentTo: actor.email };
	},
});

const sendCampaign = defineTool({
	name: "email_send",
	title: "Send email campaign",
	description:
		"Queue the campaign for delivery to every recipient. Irreversible once it goes out — confirm the recipient count with email_campaign_get and preview with email_draft_test first. Pass scheduledAt (an ISO instant in the future) to delay the send; a scheduled campaign stays cancellable with email_send_cancel until it fires.",
	input: campaignSendInput,
	roles: ADMIN_AND_EDITOR,
	scope: MCP_SCOPE_EMAIL_SEND,
	destructive: true,
	async handler(input, actor) {
		return finalizeAndEnqueue(input.id, actor.id, input.scheduledAt);
	},
});

const cancelSchedule = defineTool({
	name: "email_send_cancel",
	title: "Cancel scheduled send",
	description:
		"Call off a campaign that is SCHEDULED but has not fired yet, returning it to an editable draft. Fails with 409 once the send has started.",
	input: campaignIdInput,
	roles: ADMIN_AND_EDITOR,
	scope: MCP_SCOPE_EMAIL_SEND,
	async handler(input) {
		await cancelScheduledSend(input.id);
		return { success: true };
	},
});

const getCampaignTool = defineTool({
	name: "email_campaign_get",
	title: "Get email campaign",
	description:
		"Fetch one campaign: subject, body, status, sent/failed counts and up to 200 recipient rows, failed ones first, with their per-recipient delivery status.",
	input: campaignIdInput,
	roles: ADMIN_AND_EDITOR,
	scope: MCP_SCOPE_EMAIL_SEND,
	readOnly: true,
	async handler(input) {
		const { renderedHtml, ...campaign } = await getCampaign(input.id);
		return campaign;
	},
});

const listCampaignsTool = defineTool({
	name: "email_campaign_list",
	title: "List email campaigns",
	description:
		"List the 100 most recent email campaigns with their status and delivery counts.",
	input: z.object({}),
	roles: ADMIN_AND_EDITOR,
	scope: MCP_SCOPE_EMAIL_SEND,
	readOnly: true,
	async handler() {
		return listCampaigns();
	},
});

const matchSheet = defineTool({
	name: "email_sheet_match",
	title: "Match spreadsheet rows to accounts",
	description:
		"Check a spreadsheet of recipients against the accounts in Suberus. Read the file yourself and pass its header row as columns and the data rows as rows, one string per column, plus the index of the column holding the email address. Returns each row as matched or unknown, the problems that block an import (a malformed address, the same address twice) and the columns with empty cells. Nothing is written.",
	input: sheetMatchInput,
	roles: ADMIN_AND_EDITOR,
	scope: MCP_SCOPE_EMAIL_SEND,
	readOnly: true,
	async handler(input) {
		return matchSheetRows(input);
	},
});

const createDraftFromSheet = defineTool({
	name: "email_draft_create_from_sheet",
	title: "Create email draft from a spreadsheet",
	description:
		"Start a campaign from spreadsheet rows, mapping columns to placeholders. Pass the same sheet and emailColumn you gave email_sheet_match. Each mapping entry names a column and a target: {kind:'data', key} makes the cell available as {{key}} in the body, {kind:'builtin', field} fills the recipient's first or last name and only applies to people without an account. Unlisted columns are ignored. unmatched decides what happens to addresses with no account: add them or leave them out. Refuses to run while the sheet still has problems.",
	input: sheetCampaignCreateInput,
	roles: ADMIN_AND_EDITOR,
	scope: MCP_SCOPE_EMAIL_SEND,
	async handler(input, actor) {
		return createCampaignFromSheet(input, actor.id);
	},
});

const checkDraft = defineTool({
	name: "email_draft_check",
	title: "Check placeholders against recipients",
	description:
		"Check the placeholders you intend to use before sending. Pass the campaign id and the token names from your subject and body, without braces. Returns unknown, the tokens that match no key and would block the send, and missing, the known tokens that are empty for some recipients, with a count and a few example addresses.",
	input: campaignCheckInput,
	roles: ADMIN_AND_EDITOR,
	scope: MCP_SCOPE_EMAIL_SEND,
	readOnly: true,
	async handler(input) {
		return placeholderIssues(input.id, input.tokens);
	},
});

export const bulkEmailMcpTools: readonly McpTool[] = [
	matchSheet,
	createDraftFromSheet,
	checkDraft,
	createDraft,
	updateDraft,
	sendTest,
	sendCampaign,
	cancelSchedule,
	getCampaignTool,
	listCampaignsTool,
];
