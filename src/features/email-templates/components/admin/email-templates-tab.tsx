import { IconLoader2, IconMail, IconSignature } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
	emailFooterQueryOptions,
	updateEmailFooterFn,
} from "@/features/settings/api/settings";
import { SettingsSection } from "@/features/settings/components/settings-section";
import type { EmailEventType } from "@/generated/prisma/enums";
import {
	EMAIL_EVENT_PLACEHOLDERS,
	type EmailPlaceholder,
} from "@/shared/lib/email-placeholders";
import { getErrorMessage } from "@/shared/lib/error-message";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { EmailTemplateCard } from "./email-template-card";
import { EmailTemplateDialog } from "./email-template-dialog";

export interface EmailTemplateUI {
	id: string;
	eventType: EmailEventType;
	name: string;
	subject: string;
	body: string;
	cc: string;
	bcc: string;
	isEnabled: boolean;
	placeholders: EmailPlaceholder[];
}

const eventTypeLabels = {
	SUBMISSION_RECEIVED: "Submission Received",
	SUBMISSION_WITHDRAWN: "Submission Withdrawn",
	REVIEWER_ASSIGNED: "Reviewer Assigned",
	REVIEWER_REMINDER: "Reviewer Reminder",
	REVIEW_SUBMITTED: "Review Submitted",
	ALL_REVIEWS_COMPLETE: "All Reviews Complete",
	DECISION_ACCEPTED: "Decision - Accepted",
	DECISION_CONDITIONALLY_ACCEPTED: "Decision - Conditionally Accepted",
	DECISION_REVISE_REQUIRED: "Decision - Revision Required",
	DECISION_REJECTED: "Decision - Rejected",
	REVISION_REMINDER: "Revision Reminder",
	REVISION_RECEIVED: "Revision Received",
	DEADLINE_APPROACHING: "Deadline Approaching",
	ACCOUNT_CREATED: "Account Created",
	ACCOUNT_CREATED_BY_ADMIN: "Account Created by Organizer",
	PASSWORD_RESET: "Password Reset",
	ACCOUNT_SECURITY_NOTICE: "Account Security Notice",
	EMAIL_VERIFICATION: "Email Verification",
	REGISTRATION_LINK: "Registration Link",
	REGISTRATION_EXISTING_ACCOUNT: "Registration - Account Already Exists",
	INVITATION: "Invitation",
	DECISION_OVERRIDDEN: "Decision Overridden",
	NEW_REGISTRATION_NOTIFY: "New Registration (Admin)",
	NEW_SUBMISSION_NOTIFY: "New Submission (Admin)",
	EXHIBITOR_APPROVED: "Exhibitor Approved",
	EXHIBITOR_REJECTED: "Exhibitor Rejected",
	DOCUMENT_GENERATED: "Document Generated",
} satisfies Record<EmailEventType, string>;

export function toEmailTemplateUI(t: {
	id: string;
	eventType: EmailEventType;
	subject: string;
	body: string;
	ccEmails: string[];
	bccEmails: string[];
	isEnabled: boolean;
	description: string | null;
}): EmailTemplateUI {
	return {
		id: t.id,
		eventType: t.eventType,
		name: t.description ?? eventTypeLabels[t.eventType] ?? t.eventType,
		subject: t.subject,
		body: t.body,
		cc: t.ccEmails.join(", "),
		bcc: t.bccEmails.join(", "),
		isEnabled: t.isEnabled,
		placeholders: EMAIL_EVENT_PLACEHOLDERS[t.eventType],
	};
}

interface EmailTemplatesTabProps {
	initialData: EmailTemplateUI[];
	initialFooter?: string;
}

export function EmailTemplatesTab({
	initialData,
	initialFooter,
}: EmailTemplatesTabProps) {
	const queryClient = useQueryClient();
	const [templates, setTemplates] = useState(initialData);
	const [editingTemplate, setEditingTemplate] =
		useState<EmailTemplateUI | null>(null);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [footer, setFooter] = useState(initialFooter ?? "");
	const [isSavingFooter, setIsSavingFooter] = useState(false);

	const handleEdit = (template: EmailTemplateUI) => {
		setEditingTemplate(template);
		setDialogOpen(true);
	};

	const handleSave = (updated: EmailTemplateUI) => {
		setTemplates((prev) =>
			prev.map((t) => (t.eventType === updated.eventType ? updated : t)),
		);
	};

	const handleSaveFooter = async () => {
		setIsSavingFooter(true);
		try {
			await updateEmailFooterFn({ data: { value: footer } });
			await queryClient.invalidateQueries({
				queryKey: emailFooterQueryOptions().queryKey,
			});
			toast.success("Email footer saved");
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to save footer"));
		}
		setIsSavingFooter(false);
	};

	return (
		<>
			<SettingsSection
				description="This text is appended to all outgoing emails"
				icon={IconSignature}
				title="Email Signature / Footer"
			>
				<div className="space-y-3">
					<div className="space-y-2">
						<Label htmlFor="emailFooter">Footer text</Label>
						<Textarea
							className="text-sm"
							id="emailFooter"
							onChange={(e) => setFooter(e.target.value)}
							placeholder="Best regards,&#10;Conference Committee"
							rows={4}
							value={footer}
						/>
						<p className="text-muted-foreground text-xs">
							Leave empty to disable. Appended to all outgoing emails. Use{" "}
							<code className="bg-muted rounded px-1">
								{"{{conferenceName}}"}
							</code>{" "}
							to insert the conference name.
						</p>
					</div>
					<div className="flex justify-end">
						<Button
							disabled={isSavingFooter}
							onClick={handleSaveFooter}
							size="sm"
						>
							{isSavingFooter && (
								<IconLoader2 className="mr-2 size-4 animate-spin" />
							)}
							Save Footer
						</Button>
					</div>
				</div>
			</SettingsSection>

			<div className="mt-6" />

			<SettingsSection
				description="Manage email notification templates"
				icon={IconMail}
				title="Email Templates"
			>
				<div className="space-y-3">
					{templates.map((template) => (
						<EmailTemplateCard
							key={template.eventType}
							onEdit={() => handleEdit(template)}
							template={template}
						/>
					))}
				</div>
			</SettingsSection>

			<EmailTemplateDialog
				key={editingTemplate?.eventType ?? "none"}
				onOpenChange={setDialogOpen}
				onSave={handleSave}
				open={dialogOpen}
				template={editingTemplate}
			/>
		</>
	);
}
