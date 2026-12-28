import { toast } from "sonner";
import { getErrorMessage } from "@/shared/lib/error-message";

/** Resolves to null when the action failed; the reason is already on screen. */
export function useMutationRun(onSuccess: () => void | Promise<void>) {
	return async <T>(
		fn: () => Promise<T>,
		errorMsg: string,
		successMsg?: string,
	): Promise<T | null> => {
		try {
			const result = await fn();
			await onSuccess();
			if (successMsg) toast.success(successMsg);
			return result;
		} catch (error) {
			toast.error(getErrorMessage(error, errorMsg));
			return null;
		}
	};
}
