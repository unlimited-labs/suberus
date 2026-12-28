import { compareAsc } from "date-fns";
import { isAssignmentOverdue } from "@/features/workflow/guards";
import type { AssignmentStatus } from "@/generated/prisma/enums";

interface AssignmentUrgency {
	status: AssignmentStatus;
	deadline: Date | null;
}

export function compareAssignmentUrgency(
	a: AssignmentUrgency,
	b: AssignmentUrgency,
	now: Date,
): number {
	const aCompleted = a.status === "COMPLETED";
	const bCompleted = b.status === "COMPLETED";
	if (aCompleted !== bCompleted) return aCompleted ? 1 : -1;

	const aOverdue = isAssignmentOverdue(a, now);
	const bOverdue = isAssignmentOverdue(b, now);
	if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;

	if (!a.deadline && !b.deadline) return 0;
	if (!a.deadline) return 1;
	if (!b.deadline) return -1;
	return compareAsc(a.deadline, b.deadline);
}
