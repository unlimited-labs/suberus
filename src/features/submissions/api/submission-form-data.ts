import type { QueryClient } from "@tanstack/react-query";
import { extractionSettingsQueryOptions } from "@/features/extraction/api/extraction";
import {
	activeSubmissionTypesQueryOptions,
	submissionGuidelinesQueryOptions,
	submissionValidationQueryOptions,
} from "@/features/settings/api/settings";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";

// Apart from the form components: route loaders land in the start bundle with everything they import.
export function ensureSubmissionFormData(
	queryClient: QueryClient,
): Promise<unknown[]> {
	return Promise.all([
		ensureLoaded(queryClient, activeSubmissionTypesQueryOptions()),
		ensureLoaded(queryClient, submissionValidationQueryOptions()),
		ensureLoaded(queryClient, submissionGuidelinesQueryOptions()),
		ensureLoaded(queryClient, extractionSettingsQueryOptions()),
	]);
}
