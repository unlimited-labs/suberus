import { IconFiles, IconFileZip } from "@tabler/icons-react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
	adminDocumentsQueryOptions,
	documentTemplatesQueryOptions,
} from "@/features/documents/api/documents";
import { DocumentDeleteDialog } from "@/features/documents/components/document-delete-dialog";
import {
	DocumentFilters,
	type StatusFilter,
} from "@/features/documents/components/document-filters";
import { DocumentsEmptyState } from "@/features/documents/components/documents-empty-state";
import { GeneratedDocumentsList } from "@/features/documents/components/generated-documents-list";
import { ImportDocumentsDialog } from "@/features/documents/components/import-documents-dialog";
import { Button } from "@/shared/ui/button";
import { SectionCard } from "@/shared/ui/section-card";
import { Skeleton } from "@/shared/ui/skeleton";

export function GeneratedDocumentsTab() {
	const [search, setSearch] = useState("");
	const [status, setStatus] = useState<StatusFilter>("ALL");
	const [templateId, setTemplateId] = useState<string>("ALL");
	const [deletingId, setDeletingId] = useState<string | null>(null);
	const [importOpen, setImportOpen] = useState(false);

	const { data: templates } = useSuspenseQuery(documentTemplatesQueryOptions());

	const hasFilters =
		search.trim() !== "" || status !== "ALL" || templateId !== "ALL";

	const filters = {
		search: search.trim() || undefined,
		status: status === "ALL" ? undefined : status,
		templateId: templateId === "ALL" ? undefined : templateId,
	};

	const { data: documents = [], isLoading } = useQuery({
		...adminDocumentsQueryOptions(filters),
		refetchInterval: (query) =>
			query.state.data?.some((d) => d.status === "PENDING") ? 2000 : false,
	});

	const clearFilters = () => {
		setSearch("");
		setStatus("ALL");
		setTemplateId("ALL");
	};

	return (
		<SectionCard
			action={
				<Button
					data-testid="import-documents-open"
					onClick={() => setImportOpen(true)}
					size="sm"
					variant="outline"
				>
					<IconFileZip className="mr-2 size-4" />
					Import ZIP
				</Button>
			}
			contentClassName="space-y-4"
			description="Every document issued to participants, across the conference."
			icon={IconFiles}
			title="Generated documents"
		>
			<DocumentFilters
				onSearchChange={setSearch}
				onStatusChange={setStatus}
				onTemplateChange={setTemplateId}
				search={search}
				status={status}
				templateId={templateId}
				templates={templates}
			/>

			{isLoading ? (
				<div className="space-y-2">
					{[0, 1, 2, 3].map((i) => (
						<Skeleton className="h-16 w-full rounded-xl" key={i} />
					))}
				</div>
			) : documents.length === 0 ? (
				<DocumentsEmptyState hasFilters={hasFilters} onClear={clearFilters} />
			) : (
				<GeneratedDocumentsList
					documents={documents}
					onDelete={setDeletingId}
				/>
			)}

			<ImportDocumentsDialog onOpenChange={setImportOpen} open={importOpen} />

			<DocumentDeleteDialog
				documentId={deletingId}
				onClose={() => setDeletingId(null)}
			/>
		</SectionCard>
	);
}
