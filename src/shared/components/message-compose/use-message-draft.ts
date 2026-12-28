import {
	type QueryKey,
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useDebounce } from "@/shared/hooks/use-debounce";
import { useSchedule } from "@/shared/hooks/use-schedule";
import { getErrorMessage } from "@/shared/lib/error-message";
import {
	extractTokens,
	type PlaceholderIssues,
} from "@/shared/lib/placeholders";

type Done = Promise<{ success: boolean } | { ok: boolean }>;
type ById = (input: { data: { id: string } }) => Done;

interface MessageDraftOptions {
	message: { id: string; status: string };
	subject: string;
	bodySource: string;
	isValid: boolean;
	queryKey: QueryKey;
	listQueryKey: QueryKey;
	listPath: "/admin/announcements" | "/admin/bulk-email";
	checkPlaceholders: (input: {
		data: { id: string; tokens: string[] };
	}) => Promise<PlaceholderIssues>;
	save: () => Done;
	cancelSchedule: ById;
	remove: ById;
}

/** What composing a campaign and an announcement have in common. */
export function useMessageDraft({
	message,
	subject,
	bodySource,
	isValid,
	queryKey,
	...options
}: MessageDraftOptions) {
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const byId = { data: { id: message.id } };
	const isDraft = message.status === "DRAFT";
	const schedule = useSchedule();
	const debouncedBody = useDebounce(bodySource, 400);
	const debouncedSubject = useDebounce(subject, 400);

	const tokens = extractTokens(
		`${debouncedSubject}\n${debouncedBody}`,
	).toSorted();
	const issuesQuery = useQuery(
		queryOptions({
			queryKey: [...queryKey, "placeholders", message.id, tokens],
			queryFn: () =>
				options.checkPlaceholders({ data: { id: message.id, tokens } }),
			staleTime: Number.POSITIVE_INFINITY,
			enabled: isDraft && tokens.length > 0,
		}),
	);
	const issues = tokens.length > 0 ? (issuesQuery.data ?? null) : null;

	const refresh = () => {
		void queryClient.invalidateQueries({ queryKey });
	};

	const saveMutation = useMutation({
		mutationFn: options.save,
		onSuccess: () => {
			toast.success("Draft saved");
			refresh();
		},
		onError: (e) => toast.error(getErrorMessage(e, "Failed to save draft")),
	});

	const cancelScheduleMutation = useMutation({
		mutationFn: () => options.cancelSchedule(byId),
		onSuccess: () => {
			schedule.setEnabled(false);
			toast.success("Schedule cancelled");
			refresh();
		},
		onError: (e) =>
			toast.error(getErrorMessage(e, "Failed to cancel the schedule")),
	});

	const removeMutation = useMutation({
		mutationFn: () => options.remove(byId),
		onSuccess: () => {
			toast.success("Draft deleted");
			void queryClient.invalidateQueries({ queryKey: options.listQueryKey });
			void navigate({ to: options.listPath });
		},
		onError: (e) => toast.error(getErrorMessage(e, "Failed to delete draft")),
	});

	return {
		isDraft,
		isScheduled: message.status === "SCHEDULED",
		refresh,
		schedule,
		scheduledIso: schedule.iso,
		debouncedBody,
		issues,
		canSend:
			subject.trim() !== "" &&
			bodySource.trim() !== "" &&
			isValid &&
			(issues?.unknown.length ?? 0) === 0 &&
			schedule.ready,
		save: saveMutation.mutate,
		isSaving: saveMutation.isPending,
		cancelSchedule: cancelScheduleMutation.mutate,
		isCancellingSchedule: cancelScheduleMutation.isPending,
		remove: removeMutation.mutate,
		isRemoving: removeMutation.isPending,
	};
}
