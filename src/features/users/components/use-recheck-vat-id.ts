import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	adminUsersQueryOptions,
	recheckAdminUserVatId,
} from "@/features/users/api/users";

export function useRecheckVatId(userId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => recheckAdminUserVatId({ data: { id: userId } }),
		onSuccess: () =>
			queryClient.invalidateQueries({
				queryKey: adminUsersQueryOptions().queryKey,
			}),
		meta: { errorMessage: "Could not re-check the VAT ID" },
	});
}
