import { IconFileStack } from "@tabler/icons-react";
import {
	useQuery,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { adminSubmissionsQueryOptions } from "@/features/submissions/api/admin-submissions";
import { CameraReadyBulkUploadButton } from "@/features/submissions/components/admin/camera-ready-bulk-button";
import { submissionColumns } from "@/features/submissions/components/admin/columns";
import { SubmissionExportButton } from "@/features/submissions/components/admin/export-button";
import { SubmissionBulkActions } from "@/features/submissions/components/admin/submission-bulk-actions";
import { SubmissionMobileCard } from "@/features/submissions/components/admin/submission-mobile-card";
import { activeTracksQueryOptions } from "@/features/tracks/api/tracks";
import { PageHeader } from "@/shared/components/layout/page-header";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";
import { DataTable, DataTableToolbar } from "@/shared/ui/data-table";

export const Route = createFileRoute("/_app/admin/_layout/submissions/")({
	staticData: { title: "Submissions" },
	loader: async ({ context }) => {
		await ensureLoaded(context.queryClient, adminSubmissionsQueryOptions());
	},
	component: AdminSubmissionsPage,
});

const columnLabels = {
	sequentialNumber: "Sequential number",
	title: "Title",
	type: "Type",
	status: "Status",
	ownerName: "Author",
	currentRound: "Round",
	todo: "TODO",
	createdAt: "Submitted",
	updatedAt: "Last updated",
	actions: "Actions",
} satisfies Record<string, string>;

function AdminSubmissionsPage() {
	const queryClient = useQueryClient();
	const {
		data: { submissions },
	} = useSuspenseQuery(adminSubmissionsQueryOptions());
	const { data: availableTracks = [] } = useQuery(activeTracksQueryOptions());

	return (
		<div className="flex h-full flex-col">
			<PageHeader icon={IconFileStack} title="Submissions" />
			<div className="flex-1 overflow-auto p-6 md:flex md:min-h-0 md:flex-col md:overflow-hidden">
				<DataTable
					columns={submissionColumns}
					data={submissions}
					getRowId={(row) => row.id}
					initialColumnVisibility={{ updatedAt: false, search: false }}
					mobileCard={SubmissionMobileCard}
					rowDataTestId="submission-row"
					storageKey="admin-submissions"
					toolbar={(table) => (
						<DataTableToolbar
							actions={
								<>
									<SubmissionExportButton table={table} />
									<CameraReadyBulkUploadButton />
									<SubmissionBulkActions
										availableTracks={availableTracks}
										onSuccess={() =>
											queryClient.invalidateQueries({
												queryKey: adminSubmissionsQueryOptions().queryKey,
											})
										}
										table={table}
									/>
								</>
							}
							columnLabels={columnLabels}
							searchKey="search"
							searchPlaceholder="Search submissions..."
							table={table}
						/>
					)}
				/>
			</div>
		</div>
	);
}
