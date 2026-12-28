import { IconSend } from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
	adminSubmissionsQueryOptions,
	adminSubmitDraftFn,
	editorSubmissionQueryOptions,
} from "@/features/submissions/api/admin-submissions";
import { ConfirmDialog } from "@/shared/components/confirm-dialog";
import { orThrow } from "@/shared/lib/error-message";

interface SubmitDraftDialogProps {
	submissionId: string;
	submissionTitle: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSubmitted: () => void;
}

export function SubmitDraftDialog({
	submissionId,
	submissionTitle,
	open,
	onOpenChange,
	onSubmitted,
}: SubmitDraftDialogProps) {
	const queryClient = useQueryClient();

	const mutation = useMutation({
		mutationFn: () => orThrow(adminSubmitDraftFn({ data: { submissionId } })),
		onSuccess: () => {
			queryClient.invalidateQueries({
				queryKey: adminSubmissionsQueryOptions().queryKey,
			});
			queryClient.invalidateQueries({
				queryKey: editorSubmissionQueryOptions(submissionId).queryKey,
			});
			onOpenChange(false);
			onSubmitted();
			toast.success("Draft submitted");
		},
	});

	return (
		<ConfirmDialog
			busy={mutation.isPending}
			busyLabel="Submitting..."
			confirmLabel="Submit Draft"
			description="Send this draft into review on the author's behalf:"
			onConfirm={() => mutation.mutate()}
			onOpenChange={onOpenChange}
			open={open}
			title={
				<>
					<IconSend className="size-5" />
					Submit Draft
				</>
			}
			variant="default"
		>
			<div className="space-y-3 py-2">
				<p className="font-medium">{submissionTitle}</p>
				<p className="text-muted-foreground text-sm">
					The presenting author receives the usual submission confirmation
					e-mail. This cannot be undone.
				</p>
			</div>
		</ConfirmDialog>
	);
}
