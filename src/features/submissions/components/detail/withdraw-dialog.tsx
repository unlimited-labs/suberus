import { IconAlertTriangle, IconLoader2 } from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { invalidateSubmissionCaches } from "@/features/submissions/api/submissions";
import { withdrawSubmissionFn } from "@/features/workflow/api/workflow";
import { orThrow } from "@/shared/lib/error-message";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/shared/ui/dialog";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";

interface WithdrawDialogProps {
	submissionId: string;
	submissionTitle: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function WithdrawDialog({
	submissionId,
	submissionTitle,
	open,
	onOpenChange,
}: WithdrawDialogProps) {
	const queryClient = useQueryClient();
	const [reason, setReason] = useState("");

	const withdraw = useMutation({
		mutationFn: () =>
			orThrow(
				withdrawSubmissionFn({
					data: { submissionId, reason: reason.trim() || undefined },
				}),
			),
		onSuccess: async () => {
			toast.success("Submission withdrawn");
			onOpenChange(false);
			setReason("");
			await invalidateSubmissionCaches(queryClient, submissionId);
		},
	});

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Withdraw Submission</DialogTitle>
					<DialogDescription className="truncate">
						{submissionTitle}
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-4 py-4">
					<Alert variant="destructive">
						<IconAlertTriangle className="size-4" />
						<AlertDescription>
							This will withdraw your submission from the conference. All
							pending reviewer assignments will be cancelled, and a scheduled
							presentation will be marked as cancelled in the program. This
							action cannot be undone.
						</AlertDescription>
					</Alert>

					<div className="space-y-2">
						<Label htmlFor="withdraw-reason">Reason (optional)</Label>
						<Textarea
							id="withdraw-reason"
							onChange={(e) => setReason(e.target.value)}
							placeholder="e.g., Submitting to a different venue, major revision needed..."
							rows={3}
							value={reason}
						/>
						<p className="text-muted-foreground text-xs">
							This reason will be recorded in the activity log.
						</p>
					</div>
				</div>

				<DialogFooter>
					<Button
						disabled={withdraw.isPending}
						onClick={() => onOpenChange(false)}
						variant="outline"
					>
						Cancel
					</Button>
					<Button
						disabled={withdraw.isPending}
						onClick={() => withdraw.mutate()}
						variant="destructive"
					>
						{withdraw.isPending && (
							<IconLoader2 className="mr-2 size-4 animate-spin" />
						)}
						Withdraw Submission
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
