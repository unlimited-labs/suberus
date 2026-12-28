import {
	IconAlertTriangle,
	IconCircleCheck,
	IconClock,
} from "@tabler/icons-react";
import { differenceInCalendarDays } from "date-fns";
import { isAssignmentOverdue } from "@/features/workflow/guards";

type DeadlineVariant = "completed" | "overdue" | "urgent" | "normal";

export const DEADLINE_PRESENTATION = {
	completed: {
		Icon: IconCircleCheck,
		iconClassName: "size-4 shrink-0 text-primary-ink",
		textClassName: "text-sm text-muted-foreground",
	},
	overdue: {
		Icon: IconAlertTriangle,
		iconClassName: "size-4 shrink-0 text-destructive",
		textClassName: "text-sm font-semibold text-destructive",
	},
	urgent: {
		Icon: IconClock,
		iconClassName: "size-4 shrink-0 text-destructive animate-pulse",
		textClassName: "text-sm font-semibold text-destructive",
	},
	normal: {
		Icon: IconClock,
		iconClassName: "size-4 shrink-0 text-muted-foreground",
		textClassName: "text-sm text-muted-foreground",
	},
} satisfies Record<
	DeadlineVariant,
	{ Icon: typeof IconClock; iconClassName: string; textClassName: string }
>;

interface DeadlineDisplay {
	variant: DeadlineVariant;
	/** Null once nothing is owed any more. */
	remaining: string | null;
}

export function getDeadlineDisplay(
	status: string,
	deadline: Date,
	now = new Date(),
): DeadlineDisplay {
	if (status === "COMPLETED") return { variant: "completed", remaining: null };
	if (status === "CANCELLED") return { variant: "normal", remaining: null };

	const days = Math.abs(differenceInCalendarDays(deadline, now));
	if (isAssignmentOverdue({ status, deadline }, now)) {
		return { variant: "overdue", remaining: `${days}d overdue` };
	}
	return {
		variant: days <= 3 ? "urgent" : "normal",
		remaining: `${days}d left`,
	};
}
