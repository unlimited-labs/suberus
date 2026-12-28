import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
	deleteDocumentFn,
	documentKeys,
} from "@/features/documents/api/documents";
import { ConfirmDeleteDialog } from "@/features/documents/components/confirm-delete-dialog";

export function DocumentDeleteDialog({
	documentId,
	onClose,
}: {
	documentId: string | null;
	onClose: () => void;
}) {
	const queryClient = useQueryClient();
	const deletion = useMutation({
		mutationFn: (id: string) => deleteDocumentFn({ data: { id } }),
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: documentKeys.all });
			onClose();
			toast.success("Document deleted");
		},
		meta: { errorMessage: "Failed to delete" },
	});

	return (
		<ConfirmDeleteDialog
			busy={deletion.isPending}
			description="This removes the generated file. The participant will no longer see it."
			onConfirm={() => {
				if (documentId) deletion.mutate(documentId);
			}}
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
			open={documentId !== null}
			title="Delete document?"
		/>
	);
}
