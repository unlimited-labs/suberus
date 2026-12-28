import { MutationCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { setupOfflineProgram } from "@/features/planner/offline";
import { getErrorMessage } from "@/shared/lib/error-message";

declare module "@tanstack/react-query" {
	interface Register {
		mutationMeta: {
			/** Shown when the error itself carries no message. */
			errorMessage?: string;
			showsOwnError?: boolean;
		};
	}
}

export function getContext() {
	const queryClient = new QueryClient({
		mutationCache: new MutationCache({
			onError: (error, _variables, _result, { options }) => {
				if (options.onError || options.meta?.showsOwnError) return;
				toast.error(getErrorMessage(error, options.meta?.errorMessage));
			},
		}),
		defaultOptions: {
			queries: {
				staleTime: 30 * 1000,
				retry: 1,
			},
			// Offline, a save fails at once instead of waiting unseen in localStorage.
			mutations: { networkMode: "always" },
		},
	});

	if ("window" in globalThis) setupOfflineProgram(queryClient);

	return {
		queryClient,
	};
}
