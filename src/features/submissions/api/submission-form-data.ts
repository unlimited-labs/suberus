import type { QueryClient } from "@tanstack/react-query";
import { extractionSettingsQueryOptions } from "@/features/extraction/api/extraction";
import {
	activeSubmissionTypesQueryOptions,
	submissionGuidelinesQueryOptions,
	submissionValidationQueryOptions,
} from "@/features/settings/api/settings";

// Apart from the form components: route loaders land in the start bundle with everything they import.
export function ensureSubmissionFormData(
	queryClient: QueryClient,
): Promise<unknown[]> {
	return Promise.all([
		queryClient.query({
			...activeSubmissionTypesQueryOptions(),
			staleTime: "static",
		}),
		queryClient.query({
			...submissionValidationQueryOptions(),
			staleTime: "static",
		}),
		queryClient.query({
			...submissionGuidelinesQueryOptions(),
			staleTime: "static",
		}),
		queryClient.query({
			...extractionSettingsQueryOptions(),
			staleTime: "static",
		}),
	]);
}
