import { env } from "@/env";
import { createHealthCache } from "@/shared/server/health-cache";
import { probeSidecar, type SidecarHealth } from "@/shared/server/sidecar-http";

const healthCache = createHealthCache<SidecarHealth>(60_000);

export async function checkPlannerHealth(): Promise<SidecarHealth> {
	const cached = healthCache.get();
	if (cached) return cached;

	const result = await probeSidecar(
		env.PLANNER_API_URL,
		"PLANNER_API_URL",
		"Planner API",
	);
	healthCache.set(result);
	return result;
}
