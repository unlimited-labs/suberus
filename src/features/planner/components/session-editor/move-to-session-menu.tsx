import { IconArrowRight } from "@tabler/icons-react";
import { formatDayLabel } from "@/features/planner/tz-datetime";
import { formatClockTime } from "@/shared/lib/zoned";
import { Button } from "@/shared/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import type { PlannerSession } from "../types";
import { useSessionEditor } from "./session-editor-context";

export function MoveToSessionMenu({
	presentation,
}: {
	presentation: PlannerSession["presentations"][number];
}) {
	const { otherSessions, tz, mutations } = useSessionEditor();
	if (otherSessions.length === 0) return null;

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					aria-label={`Move ${presentation.submissionTitle} to another session`}
					data-testid={`presentation-move-${presentation.id}`}
					size="xs"
					variant="ghost"
				>
					<IconArrowRight size={12} />
					Move to session
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="start"
				className="max-h-64 w-80 overflow-y-auto"
			>
				{otherSessions.map((s) => {
					const startAt = new Date(s.startAt);
					return (
						<DropdownMenuItem
							className="text-xs"
							data-testid={`presentation-move-target-${s.id}`}
							key={s.id}
							onClick={() => mutations.movePresentation(presentation.id, s)}
						>
							<span className="text-muted-foreground shrink-0 tabular-nums">
								{formatDayLabel(startAt, tz)} {formatClockTime(startAt, tz)}
							</span>
							<span className="line-clamp-1">{s.title}</span>
						</DropdownMenuItem>
					);
				})}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
