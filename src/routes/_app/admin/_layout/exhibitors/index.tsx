import { IconBuildingStore } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { listExhibitorsQueryOptions } from "@/features/exhibitors/api/exhibitors";
import { ExhibitorsTable } from "@/features/exhibitors/components/admin/exhibitors-table";
import { PageHeader } from "@/shared/components/layout/page-header";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";

export const Route = createFileRoute("/_app/admin/_layout/exhibitors/")({
	staticData: { title: "Exhibitors" },
	loader: async ({ context }) => {
		await ensureLoaded(context.queryClient, listExhibitorsQueryOptions());
	},
	component: AdminExhibitorsPage,
});

function AdminExhibitorsPage() {
	const { data: exhibitors } = useSuspenseQuery(listExhibitorsQueryOptions());

	return (
		<div className="flex h-full flex-col">
			<PageHeader icon={IconBuildingStore} title="Exhibitors" />
			<div className="flex-1 overflow-auto p-6 md:flex md:min-h-0 md:flex-col md:overflow-hidden">
				<ExhibitorsTable exhibitors={exhibitors} />
			</div>
		</div>
	);
}
