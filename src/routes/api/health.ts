import { createFileRoute } from "@tanstack/react-router";
import { prisma } from "@/shared/server/db.server";

function queueStatus(): Promise<"up" | "down"> {
	const notStarted = new Promise<"down">((resolve) =>
		setImmediate(resolve, "down"),
	);
	const started = globalThis.__pgBoss?.then(
		() => "up" as const,
		() => "down" as const,
	);
	return Promise.race([started ?? notStarted, notStarted]);
}

export const Route = createFileRoute("/api/health")({
	server: {
		handlers: {
			GET: async () => {
				try {
					await prisma.$queryRaw`SELECT 1`;
				} catch {
					return Response.json(
						{ status: "error", db: "down" },
						{ status: 503 },
					);
				}
				// Still 200 without the queue: the pages work, so the container counts as healthy.
				return Response.json({ status: "ok", queue: await queueStatus() });
			},
		},
	},
});
