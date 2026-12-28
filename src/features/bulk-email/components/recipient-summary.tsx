import { useState } from "react";
import type { getBulkEmailCampaign } from "@/features/bulk-email/api/bulk-email";
import {
	PreviewBadge,
	RecipientList,
} from "@/shared/components/message-compose/recipient-list";
import { Badge } from "@/shared/ui/badge";
import { SentEmailDialog } from "./sent-email-dialog";

type Campaign = Awaited<ReturnType<typeof getBulkEmailCampaign>>;
type RecipientRow = Campaign["recipients"][number];

interface RecipientSummaryProps {
	recipients: RecipientRow[];
	totalRecipients: number;
	sentCount: number;
	failedCount: number;
}

function DeliveryBadge({
	row,
	onPreview,
}: {
	row: RecipientRow;
	onPreview: () => void;
}) {
	switch (row.delivery.kind) {
		case "PENDING":
			return null;
		case "FAILED":
			return (
				<Badge
					className="shrink-0 text-[10px]"
					title={row.delivery.error}
					variant="destructive"
				>
					FAILED
				</Badge>
			);
		case "SENT":
			// Only a SENT row can carry an archive, so the preview cannot be offered
			// on a failed one — that combination no longer type-checks.
			return row.delivery.hasArchive ? (
				<PreviewBadge
					label={`Preview the email sent to ${row.email}`}
					onPreview={onPreview}
					status="SENT"
					variant="default"
				/>
			) : (
				<Badge className="shrink-0 text-[10px]" variant="default">
					SENT
				</Badge>
			);
		default: {
			const _exhaustive: never = row.delivery;
			throw new Error(`Unsupported delivery: ${JSON.stringify(_exhaustive)}`);
		}
	}
}

export function RecipientSummary({
	recipients,
	totalRecipients,
	sentCount,
	failedCount,
}: RecipientSummaryProps) {
	const [previewId, setPreviewId] = useState<string | null>(null);

	return (
		<>
			<RecipientList
				badge={(r) => (
					<DeliveryBadge onPreview={() => setPreviewId(r.id)} row={r} />
				)}
				recipients={recipients}
				summary={
					<>
						{sentCount > 0 ? (
							<span className="text-muted-foreground"> · {sentCount} sent</span>
						) : null}
						{failedCount > 0 ? (
							<span className="text-destructive"> · {failedCount} failed</span>
						) : null}
					</>
				}
				totalRecipients={totalRecipients}
			/>
			<SentEmailDialog
				onClose={() => setPreviewId(null)}
				recipientId={previewId}
			/>
		</>
	);
}
