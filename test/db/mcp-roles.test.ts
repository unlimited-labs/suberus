import { expect, it } from "vitest";
import { plannerMcpTools } from "@/features/planner/mcp/tools";

it("the assistant changes rooms and programme tracks for an administrator only", () => {
	const configuration = plannerMcpTools.filter(({ name }) =>
		/^program_(room|track)_/.test(name),
	);
	expect(configuration).toHaveLength(7);
	for (const { name, roles } of configuration) {
		expect(roles, name).toEqual(["ADMIN"]);
	}
});
