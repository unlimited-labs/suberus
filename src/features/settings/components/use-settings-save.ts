import {
	type QueryKey,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

/** Resolves to whether the save went through; the query client shows why it failed. */
export function useSettingsSave(queryKeys: readonly QueryKey[]) {
	const queryClient = useQueryClient();
	const { mutateAsync } = useMutation({
		mutationFn: ({ run }: { run: () => Promise<void>; done?: string }) => run(),
		onSuccess: async (_result, { done }) => {
			await Promise.all(
				queryKeys.map((queryKey) =>
					queryClient.invalidateQueries({ queryKey }),
				),
			);
			if (done) toast.success(done);
		},
	});

	return <T>(save: () => Promise<T>, done?: string): Promise<boolean> =>
		mutateAsync({
			run: async () => {
				await save();
			},
			done,
		}).then(
			() => true,
			() => false,
		);
}
