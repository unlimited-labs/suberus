import { MutationCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { setupOfflineProgram } from "@/features/planner/offline";
import { getErrorMessage } from "@/shared/lib/error-message";

export function getContext() {
	const queryClient = new QueryClient({
		mutationCache: new MutationCache({
			onError: (error, _variables, _result, { options }) => {
				if (options.onError || options.meta?.showsOwnError) return;
				toast.error(getErrorMessage(error));
			},
		}),
		defaultOptions: {
			queries: {
				staleTime: 30 * 1000,
				retry: 1,
			},
		},
	});

	if ("window" in globalThis) setupOfflineProgram(queryClient);

	return {
		queryClient,
	};
}
