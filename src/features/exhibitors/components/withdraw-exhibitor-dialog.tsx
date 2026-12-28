import { IconAlertTriangle } from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
	myExhibitorQueryOptions,
	withdrawMyExhibitorFn,
} from "@/features/exhibitors/api/exhibitors";
import { ConfirmDialog } from "@/shared/components/confirm-dialog";
import { Alert, AlertDescription } from "@/shared/ui/alert";

interface WithdrawExhibitorDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	hasPresentation: boolean;
}

export function WithdrawExhibitorDialog({
	open,
	onOpenChange,
	hasPresentation,
}: WithdrawExhibitorDialogProps) {
	const queryClient = useQueryClient();

	const withdraw = useMutation({
		mutationFn: () => withdrawMyExhibitorFn(),
		onSuccess: async () => {
			toast.success("Application withdrawn");
			onOpenChange(false);
			await queryClient.invalidateQueries({
				queryKey: myExhibitorQueryOptions().queryKey,
			});
		},
	});

	return (
		<ConfirmDialog
			busy={withdraw.isPending}
			busyLabel="Withdrawing..."
			confirmLabel="Withdraw application"
			confirmTestId="exhibitor-withdraw-confirm"
			description="Withdraw your exhibitor application from the conference"
			onConfirm={() => withdraw.mutate()}
			onOpenChange={onOpenChange}
			open={open}
			title="Withdraw Application"
		>
			<Alert variant="destructive">
				<IconAlertTriangle className="size-4" />
				<AlertDescription>
					This will withdraw your exhibitor application.
					{hasPresentation &&
						" Your company presentation will also be withdrawn."}{" "}
					This action cannot be undone — contact the organizer if you change
					your mind.
				</AlertDescription>
			</Alert>
		</ConfirmDialog>
	);
}
