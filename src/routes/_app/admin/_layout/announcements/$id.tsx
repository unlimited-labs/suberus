import { createFileRoute } from "@tanstack/react-router";
import { announcementQueryOptions } from "@/features/announcements/api/announcements";
import { AnnouncementComposePage } from "@/features/announcements/components/compose-page";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";

export const Route = createFileRoute("/_app/admin/_layout/announcements/$id")({
	staticData: { title: "Announcement" },
	loader: async ({ params, context }) => {
		await ensureLoaded(
			context.queryClient,
			announcementQueryOptions(params.id),
		);
	},
	component: AnnouncementComposeRoute,
});

function AnnouncementComposeRoute() {
	const { id } = Route.useParams();
	return <AnnouncementComposePage announcementId={id} key={id} />;
}
