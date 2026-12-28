import { createRoomFn, updateRoomFn } from "@/features/planner/api/rooms";
import type { RoomWithStats } from "@/features/planner/server/rooms";
import { roomSchema } from "@/features/planner/validations";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { useMutationRun } from "../../hooks/use-mutation-run";

interface UseRoomFormArgs {
	room?: RoomWithStats;
	onSuccess: () => void;
	onClose: () => void;
}

export function useRoomForm({ room, onSuccess, onClose }: UseRoomFormArgs) {
	const run = useMutationRun(onSuccess);
	const form = useAppForm({
		defaultValues: {
			name: room?.name ?? "",
			description: room?.description ?? "",
			link: room?.link ?? "",
		},
		validators: { onChange: roomSchema, onSubmit: roomSchema },
		onSubmit: async ({ value }) => {
			const payload = {
				name: value.name.trim(),
				description: value.description.trim() || null,
				link: value.link.trim() || null,
			};
			const saved = await run(
				async () =>
					room
						? updateRoomFn({ data: { id: room.id, ...payload } })
						: createRoomFn({ data: payload }),
				"Failed to save room",
				room ? "Room updated" : "Room created",
			);
			if (saved !== null) onClose();
		},
	});

	return { form, isEdit: !!room };
}
