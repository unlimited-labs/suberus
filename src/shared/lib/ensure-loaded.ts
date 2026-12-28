import type {
	QueryClient,
	QueryExecuteOptions,
	QueryKey,
} from "@tanstack/react-query";

/** For route loaders: fetches only what is not in the cache yet, however old it is. */
export function ensureLoaded<
	TQueryFnData,
	TError,
	TData,
	TQueryData,
	TQueryKey extends QueryKey,
>(
	queryClient: QueryClient,
	options: QueryExecuteOptions<
		TQueryFnData,
		TError,
		TData,
		TQueryData,
		TQueryKey
	>,
): Promise<TData> {
	return queryClient.query({ ...options, staleTime: "static" });
}
