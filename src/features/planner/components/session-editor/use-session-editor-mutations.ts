import {
	deletePresentationFn,
	movePresentationFn,
	reorderPresentationsFn,
	setPresentationBadgeFn,
	setPresentationCancelledFn,
	updatePresentationDurationFn,
} from "@/features/planner/api/presentations";
import {
	assignChairFn,
	continueSeriesFn,
	removeChairFn,
	splitSessionFn,
	updateSessionFn,
} from "@/features/planner/api/sessions";
import { useInvalidatePlannerQueries } from "../hooks/use-invalidate-planner-queries";
import { useMutationRun } from "../hooks/use-mutation-run";
import type { PlannerSession } from "../types";
import type { SessionPatch } from "./session-patch";

export function useSessionEditorMutations(sessionId: string) {
	const invalidate = useInvalidatePlannerQueries();
	const run = useMutationRun(invalidate);

	return {
		invalidate,
		updateHeader: (fields: SessionPatch) =>
			run(
				() => updateSessionFn({ data: { id: sessionId, ...fields } }),
				"Failed to save",
			),
		addChair: (userId: string) =>
			run(
				() => assignChairFn({ data: { sessionId, userId } }),
				"Failed to add chair",
			),
		removeChair: (userId: string) =>
			run(
				() => removeChairFn({ data: { sessionId, userId } }),
				"Failed to remove chair",
			),
		removePresentation: (id: string) =>
			run(() => deletePresentationFn({ data: { id } }), "Failed to remove"),
		movePresentation: (id: string, target: PlannerSession) =>
			run(
				() => movePresentationFn({ data: { id, sessionId: target.id } }),
				"Failed to move",
				`Moved to "${target.title}"`,
			),
		updatePresentationDuration: (id: string, durationMin: number) =>
			run(
				() => updatePresentationDurationFn({ data: { id, durationMin } }),
				"Failed to update duration",
			),
		setCancelled: (id: string, cancelled: boolean) =>
			run(
				() => setPresentationCancelledFn({ data: { id, cancelled } }),
				"Failed to update",
			),
		setBadge: (id: string, badgeId: string | null) =>
			run(
				() => setPresentationBadgeFn({ data: { id, badgeId } }),
				"Failed to update badge",
			),
		reorderPresentations: (orderedIds: string[]) =>
			run(
				() => reorderPresentationsFn({ data: { sessionId, orderedIds } }),
				"Failed to reorder",
			),
		continueSeries: () =>
			run(
				() => continueSeriesFn({ data: { sessionId } }),
				"Failed to continue series",
				"Created next session in series",
			),
		split: (afterSlotOrder: number) =>
			run(
				() => splitSessionFn({ data: { sessionId, afterSlotOrder } }),
				"Failed to split",
				"Session split",
			),
	};
}
