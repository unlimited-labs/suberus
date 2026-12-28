import { useSelector } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
	announcementQueryOptions,
	announcementsQueryOptions,
	cancelScheduledAnnouncementFn,
	checkAnnouncementPlaceholders,
	deleteAnnouncementFn,
	type getAnnouncementById,
	publishAnnouncementFn,
	saveAnnouncementDraftFn,
} from "@/features/announcements/api/announcements";
import { announcementDraftInput } from "@/features/announcements/validations";
import { useMessageDraft } from "@/shared/components/message-compose/use-message-draft";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { getErrorMessage } from "@/shared/lib/error-message";

const composeSchema = announcementDraftInput.omit({ id: true });

type Announcement = Awaited<ReturnType<typeof getAnnouncementById>>;

export function useComposeAnnouncement(announcement: Announcement) {
	const form = useAppForm({
		defaultValues: {
			subject: announcement.subject,
			bodySource: announcement.bodySource,
		},
		validators: { onChange: composeSchema },
	});

	const bodySource = useSelector(form.store, (s) => s.values.bodySource);
	const subject = useSelector(form.store, (s) => s.values.subject);
	const isValid = useSelector(form.store, (s) => s.isValid);

	const persist = () =>
		saveAnnouncementDraftFn({
			data: { id: announcement.id, ...form.state.values },
		});

	const draft = useMessageDraft({
		message: announcement,
		subject,
		bodySource,
		isValid,
		queryKey: announcementQueryOptions(announcement.id).queryKey,
		listQueryKey: announcementsQueryOptions().queryKey,
		listPath: "/admin/announcements",
		checkPlaceholders: checkAnnouncementPlaceholders,
		save: persist,
		cancelSchedule: cancelScheduledAnnouncementFn,
		remove: deleteAnnouncementFn,
	});
	const { scheduledIso } = draft;

	const publishMutation = useMutation({
		mutationFn: async () => {
			await persist();
			return publishAnnouncementFn({
				data: { id: announcement.id, scheduledAt: scheduledIso ?? undefined },
			});
		},
		onSuccess: (r) => {
			toast.success(
				scheduledIso
					? "Announcement scheduled"
					: `Published to ${r.totalRecipients} ${r.totalRecipients === 1 ? "person" : "people"}`,
			);
			draft.refresh();
		},
		onError: (e) => toast.error(getErrorMessage(e, "Failed to publish")),
	});

	return {
		...draft,
		form,
		bodySource,
		publish: publishMutation.mutate,
		isPublishPending: publishMutation.isPending,
	};
}
