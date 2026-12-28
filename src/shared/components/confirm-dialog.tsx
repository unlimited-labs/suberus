import type { ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/shared/ui/dialog";

interface ConfirmDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: ReactNode;
	description: ReactNode;
	confirmLabel?: string;
	busyLabel?: string;
	variant?: "destructive" | "default";
	busy?: boolean;
	confirmDisabled?: boolean;
	testId?: string;
	confirmTestId?: string;
	onConfirm: () => void;
	children?: ReactNode;
}

/** Cannot be closed while `busy`, so nobody loses sight of a running action. */
export function ConfirmDialog({
	open,
	onOpenChange,
	title,
	description,
	confirmLabel = "Delete",
	busyLabel = "Deleting...",
	variant = "destructive",
	busy = false,
	confirmDisabled = false,
	testId,
	confirmTestId,
	onConfirm,
	children,
}: ConfirmDialogProps) {
	return (
		<Dialog
			onOpenChange={(o) => {
				if (!busy) onOpenChange(o);
			}}
			open={open}
		>
			<DialogContent data-testid={testId}>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">{title}</DialogTitle>
					<DialogDescription>{description}</DialogDescription>
				</DialogHeader>
				{children}
				<DialogFooter>
					<Button
						disabled={busy}
						onClick={() => onOpenChange(false)}
						variant="outline"
					>
						Cancel
					</Button>
					<Button
						data-testid={confirmTestId}
						disabled={busy || confirmDisabled}
						onClick={onConfirm}
						variant={variant}
					>
						{busy ? busyLabel : confirmLabel}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
