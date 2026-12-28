import { useBlocker } from "@tanstack/react-router";

/**
 * Asks before the user leaves with unsaved changes, inside the app or by closing the tab.
 * Navigate with `ignoreBlocker` after a save that leaves the form dirty.
 */
export function useUnsavedGuard(isDirty: () => boolean) {
	useBlocker({
		shouldBlockFn: () =>
			isDirty() &&
			!window.confirm("You have unsaved changes. Leave without saving?"),
		enableBeforeUnload: isDirty,
	});
}
