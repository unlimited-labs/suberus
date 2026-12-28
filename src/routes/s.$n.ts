import { createFileRoute } from "@tanstack/react-router";
import { findPublicCameraReadyFile } from "@/features/planner/server/public-content";
import { cameraReadyFileResponse } from "@/features/submissions/server/camera-ready";

export const Route = createFileRoute("/s/$n")({
	server: {
		handlers: {
			GET: async ({ params }) => {
				const match = /^(\d{1,9})(?:\.pdf)?$/i.exec(params.n);
				if (!match) return new Response("Not found", { status: 404 });
				return cameraReadyFileResponse(
					await findPublicCameraReadyFile({
						submission: { sequentialNumber: Number(match[1]) },
					}),
				);
			},
		},
	},
});
