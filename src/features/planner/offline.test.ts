// @vitest-environment jsdom
import {
	onlineManager,
	QueryClient,
	queryOptions,
} from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { favoriteMutationKey, setupOfflineProgram } from "./offline";

vi.mock("@/features/planner/api/favorites", () => ({
	favoriteSlotsQueryOptions: () =>
		queryOptions({ queryKey: ["program", "favorites"] }),
	toggleFavoriteFn: vi.fn(),
}));
vi.mock("@/features/planner/api/schedule", () => ({
	publicConferenceInfoQueryOptions: () =>
		queryOptions({ queryKey: ["conference", "public-info"] }),
}));

const HOUR = 60 * 60 * 1000;
const detail = queryOptions({
	queryKey: ["program", "presentation", "slot-1"],
	queryFn: () => ({ content: "Dendrites grow", authors: [] }),
});
const favorites = queryOptions({
	queryKey: ["program", "favorites"],
	queryFn: () => ["slot-1"],
});
const persisted = () =>
	window.localStorage.getItem("suberus-program-cache") ?? "";

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("matchMedia", () => ({ matches: false }));
	window.localStorage.clear();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	onlineManager.setOnline(true);
});

it("keeps a prefetched talk for offline use while the page stays open", async () => {
	const queryClient = new QueryClient();
	setupOfflineProgram(queryClient);
	await vi.advanceTimersByTimeAsync(0);

	await queryClient.prefetchQuery(detail);
	await vi.advanceTimersByTimeAsync(30 * HOUR);
	// Any later write rewrites the whole stored copy.
	await queryClient.prefetchQuery(favorites);
	await vi.advanceTimersByTimeAsync(5000);

	expect(queryClient.getQueryData(detail.queryKey)).toBeTruthy();
	expect(persisted()).toContain("Dendrites grow");
});

it("keeps a favourite marked offline until the network is back", async () => {
	const queryClient = new QueryClient({
		defaultOptions: { mutations: { networkMode: "always" } },
	});
	setupOfflineProgram(queryClient);
	onlineManager.setOnline(false);

	const favourite = queryClient
		.getMutationCache()
		.build(
			queryClient,
			queryClient.defaultMutationOptions({ mutationKey: favoriteMutationKey }),
		);
	void favourite.execute("slot-2");
	await vi.advanceTimersByTimeAsync(5000);

	expect(favourite.state.isPaused).toBe(true);
	expect(persisted()).toContain("slot-2");
});
