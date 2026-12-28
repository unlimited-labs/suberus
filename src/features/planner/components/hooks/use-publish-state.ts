import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
	publishScheduleDraftFn,
	publishScheduleFn,
	scheduleIssuesQueryOptions,
	scheduleStateQueryOptions,
	unpublishScheduleFn,
} from "@/features/planner/api/schedule";
import { useInvalidatePlannerQueries } from "./use-invalidate-planner-queries";

export type PublishAction = "draft" | "public" | "unpublish";

const ACTIONS = {
	draft: {
		run: publishScheduleDraftFn,
		done: "Draft shared with admins and editors",
	},
	public: { run: publishScheduleFn, done: "Program published" },
	unpublish: { run: unpublishScheduleFn, done: "Program unpublished" },
} satisfies Record<PublishAction, { run: () => Promise<void>; done: string }>;

export function usePublishState() {
	const invalidate = useInvalidatePlannerQueries();
	const { data: state } = useSuspenseQuery(scheduleStateQueryOptions());
	const [dialogOpen, setDialogOpen] = useState(false);

	const {
		data: issues,
		isLoading: issuesLoading,
		isError: issuesFailed,
		refetch: retryIssues,
	} = useQuery({
		...scheduleIssuesQueryOptions(),
		enabled: dialogOpen,
	});

	const status = state.status;

	const change = useMutation({
		mutationFn: (action: PublishAction) => ACTIONS[action].run(),
		onSuccess: (_result, action) => {
			invalidate();
			toast.success(ACTIONS[action].done);
			if (action !== "unpublish") setDialogOpen(false);
		},
	});

	return {
		isPublished: status === "PUBLISHED",
		isDraftPublished: status === "DRAFT_PUBLISHED",
		dialogOpen,
		setDialogOpen,
		busy: change.isPending ? change.variables : null,
		issues,
		issuesLoading,
		issuesFailed,
		retryIssues,
		publish: change.mutate,
	};
}
