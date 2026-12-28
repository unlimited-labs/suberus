import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useWebMCP } from "use-webmcp-tool";
import { z } from "zod";
import { reviewerUsersQueryOptions } from "@/features/reviews/api/reviewers";
import {
	bulkAssignReviewerFn,
	bulkChangeStatusFn,
	bulkUpdateSubmissionTrackFn,
} from "@/features/submissions/api/admin-submissions";
import { statusChangeOptions } from "@/features/submissions/labels";
import type {
	AdminSubmission,
	BulkFailure,
} from "@/features/submissions/server/admin-submissions";
import type { AvailableTrack } from "@/features/submissions/types";
import { submissionStatusFilterSchema } from "@/features/submissions/validations";
import type { SubmissionStatus } from "@/generated/prisma/enums";
import { getErrorMessage } from "@/shared/lib/error-message";
import { Button } from "@/shared/ui/button";
import { BulkActionDialog, BulkActionsToolbar } from "@/shared/ui/data-table";
import type { AppTable } from "@/shared/ui/data-table/table-features";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";

const bulkActionInput = z.discriminatedUnion("action", [
	z.object({
		action: z.literal("change_status"),
		status: submissionStatusFilterSchema.describe(
			"Status to move the selected submissions to.",
		),
	}),
	z.object({
		action: z.literal("assign_reviewer"),
		reviewerEmail: z.email().describe("Email of the reviewer to assign."),
	}),
	z.object({
		action: z.literal("assign_track"),
		trackName: z
			.string()
			.nullable()
			.describe("Conference track name; null removes the track."),
	}),
]);

const BULK_ACTION_SCHEMA = z.toJSONSchema(bulkActionInput);
// Submission titles in the result are user-submitted.
const UNTRUSTED_OUTPUT = { untrustedContentHint: true };

interface SubmissionBulkActionsProps {
	table: AppTable<AdminSubmission>;
	availableTracks: AvailableTrack[];
	onSuccess?: () => void;
}

export function SubmissionBulkActions({
	table,
	availableTracks,
	onSuccess,
}: SubmissionBulkActionsProps) {
	const selectedRows = table.getFilteredSelectedRowModel().rows;
	const selectedCount = selectedRows.length;

	const [selectedAction, setSelectedAction] = useState<string>("");
	const [statusDialogOpen, setStatusDialogOpen] = useState(false);
	const [reviewerDialogOpen, setReviewerDialogOpen] = useState(false);
	const [trackDialogOpen, setTrackDialogOpen] = useState(false);
	const [selectedStatus, setSelectedStatus] =
		useState<SubmissionStatus>("UNDER_REVIEW");
	const [selectedReviewer, setSelectedReviewer] = useState<string>("");
	const [selectedTrack, setSelectedTrack] = useState<string>("");
	const { data: reviewers = [] } = useQuery(reviewerUsersQueryOptions());
	const [isLoading, setIsLoading] = useState(false);
	const [errors, setErrors] = useState<string[]>([]);

	const prepare = (args: z.infer<typeof bulkActionInput>) => {
		if (args.action === "change_status") {
			if (!statusChangeOptions.some((o) => o.value === args.status)) {
				return {
					error: `Bulk change to ${args.status} is not allowed.`,
					allowedStatuses: statusChangeOptions.map((o) => o.value),
				};
			}
			setSelectedStatus(args.status);
			setStatusDialogOpen(true);
		} else if (args.action === "assign_reviewer") {
			const email = args.reviewerEmail.toLowerCase();
			const reviewer = reviewers.find((r) => r.email.toLowerCase() === email);
			if (!reviewer) {
				return {
					error: `No reviewer with email ${args.reviewerEmail}.`,
					reviewerEmails: reviewers.map((r) => r.email),
				};
			}
			setSelectedReviewer(reviewer.id);
			setReviewerDialogOpen(true);
		} else {
			const name = args.trackName?.toLowerCase();
			const track = availableTracks.find((t) => t.name.toLowerCase() === name);
			if (name !== undefined && !track) {
				return {
					error: `No track named ${args.trackName}.`,
					trackNames: availableTracks.map((t) => t.name),
				};
			}
			setSelectedTrack(track?.id ?? "none");
			setTrackDialogOpen(true);
		}
		setSelectedAction(args.action);
		setErrors([]);
		return {
			message:
				"The confirmation dialog is open. Nothing changes until the user confirms it.",
			selectedSubmissions: selectedRows.map((row) => row.original.title),
		};
	};

	useWebMCP({
		name: "prepare-bulk-submission-action",
		description:
			"Prepares a bulk change for the submissions the user selected in the table and opens its confirmation dialog. Use when the user wants to act on several submissions at once.",
		inputSchema: BULK_ACTION_SCHEMA,
		annotations: UNTRUSTED_OUTPUT,
		enabled: selectedCount > 0,
		execute: (args) => {
			const parsed = bulkActionInput.safeParse(args);
			if (!parsed.success) return { error: z.prettifyError(parsed.error) };
			return prepare(parsed.data);
		},
	});

	if (selectedCount === 0) return null;

	const handleApply = () => {
		setErrors([]);
		if (selectedAction === "change_status") {
			setStatusDialogOpen(true);
		} else if (selectedAction === "assign_reviewer") {
			setReviewerDialogOpen(true);
		} else if (selectedAction === "assign_track") {
			setTrackDialogOpen(true);
		}
	};

	const run = async (
		setDialogOpen: (open: boolean) => void,
		apply: (submissionIds: string[]) => Promise<{
			done: number;
			message: string;
			failures?: BulkFailure[];
		}>,
	) => {
		setIsLoading(true);
		setErrors([]);
		try {
			const {
				done,
				message,
				failures = [],
			} = await apply(selectedRows.map((row) => row.original.id));
			if (done > 0) onSuccess?.();
			if (failures.length === 0) {
				toast.success(message);
				table.resetRowSelection();
				setDialogOpen(false);
				setSelectedAction("");
			} else {
				setErrors(failures.map((f) => f.message));
				// Another click must not repeat what already went through.
				const failed = new Set(failures.map((f) => f.submissionId));
				table.setRowSelection(
					Object.fromEntries(
						selectedRows
							.filter((row) => failed.has(row.original.id))
							.map((row) => [row.id, true]),
					),
				);
				if (done > 0) toast.warning(`${message}, failed ${failures.length}`);
			}
		} catch (error) {
			setErrors([getErrorMessage(error)]);
		}
		setIsLoading(false);
	};

	const handleChangeStatus = () =>
		run(setStatusDialogOpen, async (submissionIds) => {
			const { updated, failures } = await bulkChangeStatusFn({
				data: { submissionIds, status: selectedStatus },
			});
			const message = `Updated ${updated} submission(s)`;
			return { done: updated, message, failures };
		});

	const handleAssignReviewer = () =>
		run(setReviewerDialogOpen, async (submissionIds) => {
			const { assigned, failures } = await bulkAssignReviewerFn({
				data: { submissionIds, reviewerId: selectedReviewer },
			});
			const message = `Assigned reviewer to ${assigned} submission(s)`;
			return { done: assigned, message, failures };
		});

	const handleAssignTrack = () =>
		run(setTrackDialogOpen, async (submissionIds) => {
			// The server refuses these too, but names them by id.
			const otherTypes = selectedRows
				.filter((row) => row.original.type !== "ABSTRACT")
				.map((row) => row.original.title);
			if (otherTypes.length > 0) {
				throw new Error(
					`The following submissions are not ABSTRACT type and cannot be assigned to tracks: ${otherTypes.join(", ")}`,
				);
			}
			await bulkUpdateSubmissionTrackFn({
				data: {
					submissionIds,
					trackId:
						selectedTrack && selectedTrack !== "none" ? selectedTrack : null,
				},
			});
			const done = submissionIds.length;
			return { done, message: `Updated ${done} submission(s)` };
		});

	const actions = [
		{ value: "change_status", label: "Change status" },
		{ value: "assign_reviewer", label: "Assign reviewer" },
		{ value: "assign_track", label: "Assign to track" },
	];

	return (
		<>
			<BulkActionsToolbar
				actions={actions}
				onValueChange={setSelectedAction}
				selectedCount={selectedCount}
				value={selectedAction}
			>
				<Button disabled={!selectedAction} onClick={handleApply} size="sm">
					Apply
				</Button>
			</BulkActionsToolbar>

			<BulkActionDialog
				description={`Select new status for ${selectedCount} selected submissions. Some status changes may not be allowed depending on the current submission state.`}
				errors={errors}
				isLoading={isLoading}
				onConfirm={handleChangeStatus}
				onOpenChange={setStatusDialogOpen}
				open={statusDialogOpen}
				title="Change submission status"
			>
				<Select
					items={statusChangeOptions}
					// SAFETY: the select renders only SubmissionStatus options.
					onValueChange={(v) => setSelectedStatus(v as SubmissionStatus)}
					value={selectedStatus}
				>
					<SelectTrigger>
						<SelectValue placeholder="Select status" />
					</SelectTrigger>
					<SelectContent>
						{statusChangeOptions.map((status) => (
							<SelectItem key={status.value} value={status.value}>
								{status.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</BulkActionDialog>

			<BulkActionDialog
				confirmDisabled={!selectedReviewer}
				confirmLabel="Assign"
				description={`Select reviewer to assign to ${selectedCount} selected submissions.`}
				errors={errors}
				isLoading={isLoading}
				loadingLabel="Assigning..."
				onConfirm={handleAssignReviewer}
				onOpenChange={setReviewerDialogOpen}
				open={reviewerDialogOpen}
				title="Assign reviewer"
			>
				<Select
					items={reviewers.map((reviewer) => ({
						value: reviewer.id,
						label: reviewer.name,
					}))}
					onValueChange={setSelectedReviewer}
					value={selectedReviewer}
				>
					<SelectTrigger>
						<SelectValue placeholder="Select reviewer" />
					</SelectTrigger>
					<SelectContent>
						{reviewers.map((reviewer) => (
							<SelectItem key={reviewer.id} value={reviewer.id}>
								<div className="flex flex-col">
									<span>{reviewer.name}</span>
									<span className="text-muted-foreground text-xs">
										{reviewer.email}
									</span>
								</div>
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</BulkActionDialog>

			<BulkActionDialog
				confirmLabel="Assign"
				description={`Assign ${selectedCount} selected submission(s) to a conference track. Only ABSTRACT submissions can be assigned.`}
				errors={errors}
				isLoading={isLoading}
				loadingLabel="Assigning..."
				onConfirm={handleAssignTrack}
				onOpenChange={setTrackDialogOpen}
				open={trackDialogOpen}
				title="Assign to track"
			>
				<Select
					items={[
						{ value: "none", label: "None" },
						...availableTracks.map((track) => ({
							value: track.id,
							label: track.name,
						})),
					]}
					onValueChange={setSelectedTrack}
					value={selectedTrack}
				>
					<SelectTrigger>
						<SelectValue placeholder="Select track" />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="none">None</SelectItem>
						{availableTracks.map((track) => (
							<SelectItem key={track.id} value={track.id}>
								{track.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</BulkActionDialog>
		</>
	);
}
