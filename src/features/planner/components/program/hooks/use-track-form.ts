import {
	createProgramTrackFn,
	updateProgramTrackFn,
} from "@/features/planner/api/tracks";
import type { ProgramTrackWithStats } from "@/features/planner/server/tracks";
import { trackSchema } from "@/features/planner/validations";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { useMutationRun } from "../../hooks/use-mutation-run";

interface UseTrackFormArgs {
	track?: ProgramTrackWithStats;
	onSuccess: () => void;
	onClose: () => void;
}

export function useTrackForm({ track, onSuccess, onClose }: UseTrackFormArgs) {
	const run = useMutationRun(onSuccess);
	const form = useAppForm({
		defaultValues: {
			name: track?.name ?? "",
			color: track?.color ?? "",
		},
		validators: { onChange: trackSchema, onSubmit: trackSchema },
		onSubmit: async ({ value }) => {
			const name = value.name.trim();
			const color = value.color || null;
			const saved = await run(
				async () =>
					track
						? updateProgramTrackFn({ data: { id: track.id, name, color } })
						: createProgramTrackFn({ data: { name, color } }),
				"Failed to save track",
				track ? "Program track updated" : "Program track created",
			);
			if (saved !== null) onClose();
		},
	});

	return { form, isEdit: !!track };
}
