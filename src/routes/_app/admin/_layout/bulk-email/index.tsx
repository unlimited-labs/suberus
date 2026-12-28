import { createFileRoute } from "@tanstack/react-router";
import { bulkEmailCampaignsQueryOptions } from "@/features/bulk-email/api/bulk-email";
import { CampaignList } from "@/features/bulk-email/components/campaign-list";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";

export const Route = createFileRoute("/_app/admin/_layout/bulk-email/")({
	staticData: { title: "Email campaigns" },
	loader: async ({ context }) => {
		await ensureLoaded(context.queryClient, bulkEmailCampaignsQueryOptions());
	},
	component: CampaignList,
});
