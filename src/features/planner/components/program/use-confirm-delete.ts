import { useState } from "react";
import { useMutationRun } from "../hooks/use-mutation-run";

interface UseConfirmDeleteOptions {
	onDelete: (id: string) => Promise<void>;
	successMessage: string;
	fallbackErrorMessage: string;
	onMutated: () => void;
}

export function useConfirmDelete({
	onDelete,
	successMessage,
	fallbackErrorMessage,
	onMutated,
}: UseConfirmDeleteOptions) {
	const [pendingId, setPendingId] = useState<string | null>(null);
	const [confirmId, setConfirmId] = useState<string | null>(null);

	const run = useMutationRun(onMutated);

	const remove = async (id: string) => {
		setPendingId(id);
		setConfirmId(null);
		await run(() => onDelete(id), fallbackErrorMessage, successMessage);
		setPendingId(null);
	};

	return {
		pendingId,
		setPendingId,
		confirmId,
		askDelete: (id: string) => setConfirmId(id),
		cancelDelete: () => setConfirmId(null),
		remove,
	};
}
