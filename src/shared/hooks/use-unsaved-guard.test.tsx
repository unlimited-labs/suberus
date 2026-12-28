// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useUnsavedGuard } from "./use-unsaved-guard";

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

async function openForm(dirty: boolean) {
	function FormPage() {
		useUnsavedGuard(() => dirty);
		return <p>form</p>;
	}
	const root = createRootRoute();
	const router = createRouter({
		routeTree: root.addChildren([
			createRoute({
				getParentRoute: () => root,
				path: "/",
				component: FormPage,
			}),
			createRoute({
				getParentRoute: () => root,
				path: "/reviews",
				component: () => <p>list</p>,
			}),
		]),
		history: createMemoryHistory(),
	});
	render(<RouterProvider router={router} />);
	await screen.findByText("form");
	return router;
}

it.each([
	{ dirty: true, answer: false, asked: 1, path: "/" },
	{ dirty: true, answer: true, asked: 1, path: "/reviews" },
	{ dirty: false, answer: false, asked: 0, path: "/reviews" },
])(
	"dirty: $dirty, leave: $answer → $path",
	async ({ dirty, answer, asked, path }) => {
		const confirm = vi.spyOn(window, "confirm").mockReturnValue(answer);
		const router = await openForm(dirty);

		void router.navigate({ to: "/reviews" });

		if (path === "/reviews") await screen.findByText("list");
		else await vi.waitFor(() => expect(confirm).toHaveBeenCalled());
		expect(confirm).toHaveBeenCalledTimes(asked);
		expect(router.history.location.pathname).toBe(path);
	},
);

it("does not ask when the form has just been saved", async () => {
	const confirm = vi.spyOn(window, "confirm");
	const router = await openForm(true);

	await router.navigate({ to: "/reviews", ignoreBlocker: true });

	await screen.findByText("list");
	expect(confirm).not.toHaveBeenCalled();
});
