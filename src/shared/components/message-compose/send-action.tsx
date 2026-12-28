import { IconCalendarClock, IconSend } from "@tabler/icons-react";
import { useState } from "react";
import { ScheduleField } from "@/shared/components/schedule-field";
import type { ScheduleControl } from "@/shared/hooks/use-schedule";
import { Button } from "@/shared/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/shared/ui/dialog";

interface SendActionProps {
	schedule: ScheduleControl;
	canSend: boolean;
	isPending: boolean;
	label: string;
	title: string;
	description: string;
	onConfirm: () => void;
	testIds: { schedule: string; button: string; confirm: string };
}

/** The now-or-later choice and the send button, which asks before it acts. */
export function SendAction({
	schedule,
	canSend,
	isPending,
	label,
	title,
	description,
	onConfirm,
	testIds,
}: SendActionProps) {
	const [open, setOpen] = useState(false);
	const Icon = schedule.iso ? IconCalendarClock : IconSend;

	return (
		<>
			<ScheduleField
				control={schedule}
				label="Schedule for later"
				testId={testIds.schedule}
			/>
			<Button
				className="w-full"
				data-testid={testIds.button}
				disabled={isPending || !canSend}
				onClick={() => setOpen(true)}
			>
				<Icon className="mr-2 size-4" />
				{label}
			</Button>
			<Dialog onOpenChange={setOpen} open={open}>
				<DialogContent data-testid={`${testIds.confirm}-dialog`}>
					<DialogHeader>
						<DialogTitle>{title}</DialogTitle>
						<DialogDescription>{description}</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							onClick={() => setOpen(false)}
							type="button"
							variant="outline"
						>
							Cancel
						</Button>
						<Button
							data-testid={`${testIds.confirm}-btn`}
							disabled={isPending}
							onClick={() => {
								setOpen(false);
								onConfirm();
							}}
							type="button"
						>
							<IconSend className="mr-2 size-4" />
							{label}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
