import { useState } from "react";
import type { getAnnouncementById } from "@/features/announcements/api/announcements";
import {
	PreviewBadge,
	RecipientList,
} from "@/shared/components/message-compose/recipient-list";
import { DeliveredAnnouncementDialog } from "./delivered-announcement-dialog";

type Announcement = Awaited<ReturnType<typeof getAnnouncementById>>;

interface RecipientSummaryProps {
	recipients: Announcement["recipients"];
	totalRecipients: number;
	readCount: number;
}

export function RecipientSummary({
	recipients,
	totalRecipients,
	readCount,
}: RecipientSummaryProps) {
	const [previewId, setPreviewId] = useState<string | null>(null);

	return (
		<>
			<RecipientList
				badge={(r) =>
					r.hasArchive ? (
						<PreviewBadge
							label={`Preview what ${r.email} sees`}
							onPreview={() => setPreviewId(r.id)}
							status={r.readAt ? "READ" : "UNREAD"}
							variant={r.readAt ? "default" : "secondary"}
						/>
					) : null
				}
				recipients={recipients}
				summary={
					readCount > 0 ? (
						<span className="text-muted-foreground"> · {readCount} read</span>
					) : null
				}
				totalRecipients={totalRecipients}
			/>
			<DeliveredAnnouncementDialog
				onClose={() => setPreviewId(null)}
				recipientId={previewId}
			/>
		</>
	);
}
