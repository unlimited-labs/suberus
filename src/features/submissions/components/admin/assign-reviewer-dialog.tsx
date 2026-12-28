import { IconCalendar, IconX } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { useState } from "react";
import { toast } from "sonner";
import {
	assignReviewerFn,
	availableReviewersQueryOptions,
	cancelAssignmentFn,
	submissionAssignmentsQueryOptions,
} from "@/features/reviews/api/assignments";
import { assignmentStatusVariants } from "@/features/reviews/labels";
import {
	filterPeople,
	PersonPickerList,
} from "@/features/submissions/components/admin/person-picker-list";
import { submissionKeys } from "@/features/workflow/submission-keys";
import { useDateFormat } from "@/shared/hooks/use-date-format";
import { orThrow } from "@/shared/lib/error-message";
import { personName } from "@/shared/lib/person-name";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

interface AssignReviewerDialogProps {
	submissionId: string;
	submissionTitle: string;
	requiredReviewers: number;
	reviewDeadlineDays: number;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onAssigned?: () => void;
}

function computeDefaultDeadline(days: number): string {
	return format(addDays(new Date(), days), "yyyy-MM-dd");
}

export function AssignReviewerDialog({
	submissionId,
	submissionTitle,
	requiredReviewers,
	reviewDeadlineDays,
	open,
	onOpenChange,
	onAssigned,
}: AssignReviewerDialogProps) {
	const { formatDate } = useDateFormat();
	const queryClient = useQueryClient();
	const [search, setSearch] = useState("");
	const [customDeadline, setCustomDeadline] = useState("");
	const [prevOpen, setPrevOpen] = useState(false);
	const [prevDeadlineDays, setPrevDeadlineDays] = useState(reviewDeadlineDays);

	if (open !== prevOpen || reviewDeadlineDays !== prevDeadlineDays) {
		setPrevOpen(open);
		setPrevDeadlineDays(reviewDeadlineDays);
		if (open) setCustomDeadline(computeDefaultDeadline(reviewDeadlineDays));
	}

	const { data: availableReviewers = [], isLoading } = useQuery({
		...availableReviewersQueryOptions(submissionId),
		enabled: open,
	});

	const { data: currentAssignments = [] } = useQuery({
		...submissionAssignmentsQueryOptions(submissionId),
		enabled: open,
	});

	const reviewerRows = availableReviewers.map((r) => ({
		id: r.id,
		name: personName(r),
		email: r.email,
		affiliation: r.affiliationName,
		meta: (
			<div className="mt-1 flex gap-2 pl-6">
				<Badge className="text-xs" variant="outline">
					{r.activeAssignmentsCount} active
				</Badge>
				<Badge className="text-xs" variant="outline">
					{r.completedReviewsCount} completed
				</Badge>
			</div>
		),
	}));
	const filteredReviewers = filterPeople(reviewerRows, search);

	const activeAssignments = currentAssignments.filter(
		(a) => a.status !== "CANCELLED",
	);

	const refresh = async () => {
		await queryClient.invalidateQueries({
			queryKey: submissionKeys.one(submissionId),
		});
		onAssigned?.();
	};

	const assign = useMutation({
		mutationFn: (reviewerId: string) =>
			orThrow(
				assignReviewerFn({
					data: {
						submissionId,
						reviewerId,
						deadline: customDeadline || undefined,
					},
				}),
			),
		onSuccess: () => {
			toast.success("Reviewer assigned");
			return refresh();
		},
	});

	const cancel = useMutation({
		mutationFn: (assignmentId: string) =>
			orThrow(cancelAssignmentFn({ data: { assignmentId } })),
		onSuccess: () => {
			toast.success("Assignment cancelled");
			return refresh();
		},
	});

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="sm:max-w-2xl">
				<DialogHeader className="min-w-0">
					<DialogTitle>Assign Reviewers</DialogTitle>
					<DialogDescription className="truncate">
						{submissionTitle}
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-6 py-4">
					<div className="space-y-3">
						<div className="flex items-center justify-between">
							<Label className="text-base">
								Current Reviewers ({activeAssignments.length})
							</Label>
							<Badge
								variant={
									activeAssignments.length >= requiredReviewers
										? "default"
										: "secondary"
								}
							>
								{activeAssignments.length >= requiredReviewers
									? "Required met"
									: `Need ${requiredReviewers - activeAssignments.length} more`}
							</Badge>
						</div>

						{activeAssignments.length === 0 ? (
							<p className="text-muted-foreground text-sm">
								No reviewers assigned yet
							</p>
						) : (
							<div className="space-y-2">
								{activeAssignments.map((assignment) => (
									<div
										className="flex items-center justify-between rounded-lg border p-3"
										data-testid="current-reviewer-row"
										key={assignment.id}
									>
										<div className="min-w-0 flex-1">
											<div className="flex items-center gap-2">
												<span className="truncate font-medium">
													{assignment.reviewerName}
												</span>
												<Badge
													variant={
														assignmentStatusVariants[assignment.status] ??
														"outline"
													}
												>
													{assignment.status}
												</Badge>
											</div>
											<p className="text-muted-foreground truncate text-sm">
												{assignment.reviewerEmail}
											</p>
											{assignment.deadline && (
												<p className="text-muted-foreground mt-1 flex items-center gap-1 text-xs">
													<IconCalendar className="size-3" />
													Due: {formatDate(new Date(assignment.deadline))}
												</p>
											)}
										</div>
										{assignment.status !== "COMPLETED" && (
											<Button
												className="shrink-0"
												onClick={() => cancel.mutate(assignment.id)}
												size="icon"
												variant="ghost"
											>
												<IconX className="size-4" />
												<span className="sr-only">Cancel</span>
											</Button>
										)}
									</div>
								))}
							</div>
						)}
					</div>

					<div className="space-y-2">
						<Label htmlFor="deadline">Review deadline</Label>
						<Input
							id="deadline"
							min={format(new Date(), "yyyy-MM-dd")}
							onChange={(e) => setCustomDeadline(e.target.value)}
							suppressHydrationWarning
							type="date"
							value={customDeadline}
						/>
					</div>

					<div className="space-y-3">
						<Label className="text-base">Available Reviewers</Label>

						<PersonPickerList
							actionLabel="Assign"
							emptyLabel="No available reviewers"
							emptySearchLabel="No reviewers found matching search"
							isLoading={isLoading}
							onSearchChange={setSearch}
							onSelect={(reviewerId) => assign.mutate(reviewerId)}
							optionTestId="reviewer-option"
							pendingId={assign.isPending ? assign.variables : null}
							rows={filteredReviewers}
							search={search}
						/>
					</div>
				</div>

				<DialogFooter>
					<Button onClick={() => onOpenChange(false)} variant="outline">
						Close
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
