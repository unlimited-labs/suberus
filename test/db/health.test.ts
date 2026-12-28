import type { PgBoss } from "pg-boss";
import { afterEach, expect, it } from "vitest";
import { Route } from "@/routes/api/health";

type Server = { handlers: { GET: () => Promise<Response> } };

async function health() {
	// SAFETY: the route defines its handlers as this plain object.
	const { handlers } = Route.options.server as unknown as Server;
	const response = await handlers.GET();
	return { code: response.status, body: await response.json() };
}

afterEach(() => {
	globalThis.__pgBoss = undefined;
});

it.each([
	["never started or given up", undefined, "down"],
	["still starting", new Promise<PgBoss>(() => {}), "down"],
	["started", Promise.resolve({} as PgBoss), "up"],
])("reports the queue without failing: %s", async (_, boss, queue) => {
	globalThis.__pgBoss = boss;
	expect(await health()).toEqual({
		code: 200,
		body: { status: "ok", queue },
	});
});
