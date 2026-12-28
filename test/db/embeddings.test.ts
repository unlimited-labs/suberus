import { afterEach, expect, it, vi } from "vitest";
import { embedSubmissions } from "@/features/planner/server/embeddings";
import { createSubmission, createUser } from "./fixtures";

vi.mock("@/env", async (original) => ({
	env: {
		...(await original<typeof import("@/env")>()).env,
		LLM_API_URL: "http://llm.test/v1",
		LLM_EMBEDDING_MODEL: "test-embedder",
	},
}));

afterEach(() => vi.unstubAllGlobals());

function stubEmbeddingSizes(...sizes: number[]) {
	const fetchMock = vi.fn(async () =>
		Response.json({
			data: [{ embedding: new Array(sizes.shift() ?? 0).fill(0.5) }],
		}),
	);
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

async function createInputs() {
	const author = await createUser();
	const first = await createSubmission(author.id);
	const second = await createSubmission(author.id);
	return [first, second].map(({ id }) => ({
		id,
		title: `Title ${id}`,
		content: "Abstract",
	}));
}

it.each([1024, 2560])(
	"stores vectors of %i numbers and reads them back from the cache",
	async (size) => {
		const inputs = await createInputs();
		const fetchMock = stubEmbeddingSizes(size, size);

		const computed = await embedSubmissions(inputs);
		expect(computed.map((r) => r.embedding.length)).toEqual([size, size]);

		expect(await embedSubmissions(inputs)).toEqual(computed);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	},
);

it("rejects vectors of different sizes in one run, cached ones included", async () => {
	const inputs = await createInputs();
	stubEmbeddingSizes(1024, 768);

	await embedSubmissions(inputs.slice(0, 1));
	await expect(embedSubmissions(inputs)).rejects.toThrow(
		"Embedding sizes differ within one run: 1024, 768",
	);
});
