import { useSelector } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
	bulkEmailCampaignQueryOptions,
	bulkEmailCampaignsQueryOptions,
	cancelScheduledBulkEmail,
	checkBulkEmailPlaceholders,
	deleteBulkEmailCampaign,
	duplicateBulkEmailCampaign,
	type getBulkEmailCampaign,
	bulkEmailPreviewQueryOptions,
	retryFailedBulkEmail,
	saveBulkEmailDraft,
	sendBulkEmailCampaign,
	sendBulkEmailTest,
} from "@/features/bulk-email/api/bulk-email";
import { hasLiveJob } from "@/features/bulk-email/server/bulk-email-status";
import { campaignDraftInput } from "@/features/bulk-email/validations";
import { useMessageDraft } from "@/shared/components/message-compose/use-message-draft";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { useJobSSE } from "@/shared/hooks/use-job-sse";
import { getErrorMessage } from "@/shared/lib/error-message";

const composeSchema = campaignDraftInput
	.omit({ id: true })
	.required({ replyTo: true, saveToProfile: true });

type Campaign = Awaited<ReturnType<typeof getBulkEmailCampaign>>;

export function useComposeCampaign(campaign: Campaign) {
	const queryClient = useQueryClient();
	const navigate = useNavigate();

	const form = useAppForm({
		defaultValues: {
			subject: campaign.subject,
			format: campaign.format,
			bodySource: campaign.bodySource,
			replyTo: campaign.replyTo ?? "",
			saveToProfile: campaign.saveToProfile,
		},
		validators: { onChange: composeSchema },
	});

	const [jobId, setJobId] = useState<string | null>(
		hasLiveJob(campaign.status) ? campaign.jobProgressId : null,
	);

	const format = useSelector(form.store, (s) => s.values.format);
	const bodySource = useSelector(form.store, (s) => s.values.bodySource);
	const subject = useSelector(form.store, (s) => s.values.subject);
	const isValid = useSelector(form.store, (s) => s.isValid);

	const persist = () =>
		saveBulkEmailDraft({
			data: { id: campaign.id, ...form.state.values },
		});

	const draft = useMessageDraft({
		message: campaign,
		subject,
		bodySource,
		isValid,
		queryKey: bulkEmailCampaignQueryOptions(campaign.id).queryKey,
		listQueryKey: bulkEmailCampaignsQueryOptions().queryKey,
		listPath: "/admin/bulk-email",
		checkPlaceholders: checkBulkEmailPlaceholders,
		save: persist,
		cancelSchedule: cancelScheduledBulkEmail,
		remove: deleteBulkEmailCampaign,
	});
	const { isDraft, scheduledIso, debouncedBody } = draft;

	const previewQuery = useQuery({
		...bulkEmailPreviewQueryOptions(format, debouncedBody),
		enabled: format !== "PLAIN",
	});

	const preview =
		format === "PLAIN"
			? { body: bodySource, isHtml: false }
			: (previewQuery.data ?? { body: "", isHtml: true });

	const testMutation = useMutation({
		mutationFn: async () => {
			if (isDraft) await persist();
			return sendBulkEmailTest({ data: { id: campaign.id } });
		},
		onSuccess: (r) => toast.success(`Test email sent to ${r.sentTo}`),
		onError: (e) => toast.error(getErrorMessage(e, "Failed to send test")),
	});

	const sendMutation = useMutation({
		mutationFn: async () => {
			await persist();
			return sendBulkEmailCampaign({
				data: { id: campaign.id, scheduledAt: scheduledIso ?? undefined },
			});
		},
		onSuccess: (r) => {
			setJobId(scheduledIso ? null : r.jobProgressId);
			toast.success(scheduledIso ? "Campaign scheduled" : "Campaign queued");
			draft.refresh();
		},
		onError: (e) => toast.error(getErrorMessage(e, "Failed to send campaign")),
	});

	const retryMutation = useMutation({
		mutationFn: () => retryFailedBulkEmail({ data: { id: campaign.id } }),
		onSuccess: (r) => {
			setJobId(r.jobProgressId);
			toast.success("Campaign queued again");
			draft.refresh();
		},
		onError: (e) => toast.error(getErrorMessage(e, "Failed to retry")),
	});

	const copyMutation = useMutation({
		mutationFn: () => duplicateBulkEmailCampaign({ data: { id: campaign.id } }),
		onSuccess: (r) => {
			toast.success("Copied to a new draft");
			queryClient.invalidateQueries({
				queryKey: bulkEmailCampaignsQueryOptions().queryKey,
			});
			navigate({
				to: "/admin/bulk-email/$id",
				params: { id: r.campaignId },
			});
		},
		onError: (e) => toast.error(getErrorMessage(e, "Failed to copy campaign")),
	});

	const job = useJobSSE(jobId);
	const lastSyncedCurrent = useRef(-1);
	const { status: jobStatus, current: jobCurrent } = job;
	useEffect(() => {
		if (!jobId) return;
		const terminal = jobStatus === "done" || jobStatus === "error";
		if (jobStatus !== "running" && !terminal) return;
		if (jobCurrent === lastSyncedCurrent.current && !terminal) return;
		lastSyncedCurrent.current = jobCurrent;
		void queryClient.invalidateQueries({
			queryKey: bulkEmailCampaignQueryOptions(campaign.id).queryKey,
		});
	}, [jobStatus, jobCurrent, jobId, campaign.id, queryClient]);

	const isFinished = campaign.status === "SENT" || campaign.status === "FAILED";

	return {
		...draft,
		undelivered: isFinished ? campaign.totalRecipients - campaign.sentCount : 0,
		retryFailed: retryMutation.mutate,
		isRetrying: retryMutation.isPending,
		form,
		preview,
		isPreviewLoading: format !== "PLAIN" && previewQuery.isFetching,
		sendTest: testMutation.mutate,
		isTesting: testMutation.isPending,
		send: sendMutation.mutate,
		isSending: sendMutation.isPending,
		copy: copyMutation.mutate,
		isCopying: copyMutation.isPending,
		jobId,
		job,
	};
}
