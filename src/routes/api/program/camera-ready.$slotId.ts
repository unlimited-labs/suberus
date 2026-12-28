import { createFileRoute } from "@tanstack/react-router";
import { findPublicCameraReadyFile } from "@/features/planner/server/public-content";
import { cameraReadyFileResponse } from "@/features/submissions/server/camera-ready";
import { isUuid } from "@/shared/lib/uuid";

export const Route = createFileRoute("/api/program/camera-ready/$slotId")({
	server: {
		handlers: {
			GET: async ({ params }) => {
				const { slotId } = params;
				if (!isUuid(slotId)) {
					return new Response("Invalid slot ID", { status: 400 });
				}
				return cameraReadyFileResponse(
					await findPublicCameraReadyFile({ id: slotId }),
				);
			},
		},
	},
});
