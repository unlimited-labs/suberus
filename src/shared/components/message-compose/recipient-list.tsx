import { IconMail } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";

interface Recipient {
	id: string;
	email: string;
	firstName: string | null;
	lastName: string | null;
}

interface RecipientListProps<Row extends Recipient> {
	/** Capped preview list (see RECIPIENT_PREVIEW_LIMIT), not necessarily all. */
	recipients: Row[];
	/** True recipient count (may exceed `recipients.length`). */
	totalRecipients: number;
	summary: ReactNode;
	badge: (row: Row) => ReactNode;
}

function initials(r: Recipient): string {
	const fromName = `${r.firstName?.[0] ?? ""}${r.lastName?.[0] ?? ""}`;
	return (fromName || r.email[0] || "?").toUpperCase();
}

function displayName(r: Recipient): string {
	return [r.firstName, r.lastName].filter(Boolean).join(" ") || r.email;
}

export function RecipientList<Row extends Recipient>({
	recipients,
	totalRecipients,
	summary,
	badge,
}: RecipientListProps<Row>) {
	const hiddenCount = totalRecipients - recipients.length;

	return (
		<div className="space-y-3 text-sm" data-testid="recipient-summary">
			<p>
				<span
					className="font-medium tabular-nums"
					data-testid="recipient-count"
				>
					{totalRecipients}
				</span>{" "}
				<span className="text-muted-foreground">
					{totalRecipients === 1 ? "recipient" : "recipients"}
				</span>
				{summary}
			</p>

			<ul className="-mx-1 max-h-64 space-y-0.5 overflow-auto px-1">
				{recipients.map((r) => (
					<li className="flex items-center gap-2.5 rounded-md py-1" key={r.id}>
						<Avatar size="sm">
							<AvatarFallback className="text-[10px] font-medium">
								{initials(r)}
							</AvatarFallback>
						</Avatar>
						<div className="min-w-0 flex-1 leading-tight">
							<p className="truncate text-sm">{displayName(r)}</p>
							<p className="text-muted-foreground truncate text-xs">
								{r.email}
							</p>
						</div>
						{badge(r)}
					</li>
				))}
				{hiddenCount > 0 ? (
					<li className="text-muted-foreground px-1 pt-1.5 text-xs">
						+ {hiddenCount} more not shown
					</li>
				) : null}
			</ul>
		</div>
	);
}

interface PreviewBadgeProps {
	status: string;
	label: string;
	variant: "default" | "secondary";
	onPreview: () => void;
}

export function PreviewBadge({
	status,
	label,
	variant,
	onPreview,
}: PreviewBadgeProps) {
	return (
		<Badge asChild className="shrink-0 text-[10px]" variant={variant}>
			<button
				aria-label={label}
				data-testid="recipient-preview-trigger"
				onClick={onPreview}
				type="button"
			>
				<span className="group-hover/badge:hidden">{status}</span>
				<IconMail className="hidden group-hover/badge:block" />
			</button>
		</Badge>
	);
}
