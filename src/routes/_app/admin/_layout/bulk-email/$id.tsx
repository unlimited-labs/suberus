import { createFileRoute } from "@tanstack/react-router";
import { bulkEmailCampaignQueryOptions } from "@/features/bulk-email/api/bulk-email";
import { ComposePage } from "@/features/bulk-email/components/compose-page";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";

export const Route = createFileRoute("/_app/admin/_layout/bulk-email/$id")({
	staticData: { title: "Email campaign" },
	loader: async ({ params, context }) => {
		await ensureLoaded(
			context.queryClient,
			bulkEmailCampaignQueryOptions(params.id),
		);
	},
	component: BulkEmailComposeRoute,
});

function BulkEmailComposeRoute() {
	const { id } = Route.useParams();
	return <ComposePage campaignId={id} key={id} />;
}
