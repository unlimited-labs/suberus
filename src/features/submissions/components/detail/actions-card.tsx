import { IconEdit, IconSend, IconX } from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
	invalidateSubmissionCaches,
	submitDraftFn,
} from "@/features/submissions/api/submissions";
import type { SubmissionStatus } from "@/generated/prisma/enums";
import { orThrow } from "@/shared/lib/error-message";
import { Button } from "@/shared/ui/button";
import { SectionCard } from "@/shared/ui/section-card";
import { WithdrawDialog } from "./withdraw-dialog";

interface ActionsCardProps {
	submissionId: string;
	submissionTitle: string;
	status: SubmissionStatus;
	showTitle?: boolean;
}

export function ActionsCard({
	submissionId,
	submissionTitle,
	status,
	showTitle = true,
}: ActionsCardProps) {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [withdrawOpen, setWithdrawOpen] = useState(false);

	const handleEdit = () =>
		navigate({ to: "/submissions/$id/edit", params: { id: submissionId } });
	const handleRevise = () =>
		navigate({ to: "/submissions/$id/revise", params: { id: submissionId } });

	const submit = useMutation({
		mutationFn: () => orThrow(submitDraftFn({ data: { submissionId } })),
		onSuccess: async () => {
			toast.success("Submission submitted");
			await invalidateSubmissionCaches(queryClient, submissionId);
		},
	});

	const withdrawButton = (
		<Button
			className="w-full gap-2"
			disabled={submit.isPending}
			onClick={() => setWithdrawOpen(true)}
			variant="destructive"
		>
			<IconX className="size-4" />
			Withdraw Submission
		</Button>
	);

	const renderActions = () => {
		switch (status) {
			case "DRAFT":
				return (
					<>
						<Button
							className="w-full gap-2"
							disabled={submit.isPending}
							onClick={handleEdit}
							variant="outline"
						>
							<IconEdit className="size-4" />
							Continue Editing
						</Button>
						<Button
							className="w-full gap-2"
							disabled={submit.isPending}
							onClick={() => submit.mutate()}
						>
							<IconSend className="size-4" />
							Submit
						</Button>
						{withdrawButton}
					</>
				);
			case "REVISE_REQUIRED":
				return (
					<>
						<Button className="w-full gap-2" onClick={handleRevise}>
							<IconEdit className="size-4" />
							Make Revisions
						</Button>
						{withdrawButton}
					</>
				);
			case "CONDITIONALLY_ACCEPTED":
				return (
					<>
						<Button className="w-full gap-2" onClick={handleRevise}>
							<IconEdit className="size-4" />
							Upload Revised Version
						</Button>
						{withdrawButton}
					</>
				);
			case "ACCEPTED":
			case "SUBMITTED":
			case "UNDER_REVIEW":
			case "REVIEWS_COMPLETE":
			case "AWAITING_DECISION":
			case "RESUBMITTED":
				return withdrawButton;
			default:
				return null;
		}
	};

	const actions = renderActions();
	if (!actions) return null;

	return (
		<>
			{showTitle ? (
				<SectionCard title="Actions" variant="outlined">
					<div className="space-y-2">{actions}</div>
				</SectionCard>
			) : (
				<div className="bg-card border-border/50 rounded-2xl border p-6 shadow-xl">
					<div className="space-y-2">{actions}</div>
				</div>
			)}
			<WithdrawDialog
				onOpenChange={setWithdrawOpen}
				open={withdrawOpen}
				submissionId={submissionId}
				submissionTitle={submissionTitle}
			/>
		</>
	);
}
