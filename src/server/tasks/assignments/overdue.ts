import { defineTask } from "nitro/task";
import { markOverdueAssignments } from "@/features/reviews/server/assignments";
import { completeStalledReviews } from "@/features/workflow/server/workflow";
import { logger } from "@/logger";

export default defineTask({
	meta: {
		name: "assignments:overdue",
		description: "Mark overdue review assignments",
	},
	async run() {
		logger.info("[task:assignments:overdue] started");
		const overdue = await markOverdueAssignments();
		const unblocked = await completeStalledReviews();
		logger.info(
			`[task:assignments:overdue] done, marked ${overdue}, unblocked ${unblocked}`,
		);
		return { result: { overdue, unblocked } };
	},
});
