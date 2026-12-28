import { IconArrowLeft, IconClipboardCheck } from "@tabler/icons-react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useRef } from "react";
import { userDashboardQueryOptions } from "@/features/dashboard/api/user-dashboard";
import { assignmentForReviewQueryOptions } from "@/features/reviews/api";
import { useSubmitReview } from "@/features/reviews/components/form/hooks/use-submit-review";
import { ReviewForm } from "@/features/reviews/components/form/review-form";
import { reviewGuidelinesQueryOptions } from "@/features/settings/api/settings";
import { PageHeader } from "@/shared/components/layout/page-header";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";
import { Button } from "@/shared/ui/button";

export const Route = createFileRoute("/_app/reviews/$assignmentId")({
	staticData: { title: "Review" },
	loader: async ({ params, context }) => {
		await Promise.all([
			ensureLoaded(
				context.queryClient,
				assignmentForReviewQueryOptions(params.assignmentId),
			),
			ensureLoaded(context.queryClient, reviewGuidelinesQueryOptions()),
		]);
	},
	component: ReviewFormPage,
});

function ReviewFormPage() {
	const { assignmentId } = Route.useParams();
	const router = useRouter();
	const queryClient = useQueryClient();
	const { data } = useSuspenseQuery(
		assignmentForReviewQueryOptions(assignmentId),
	);
	const { data: reviewGuidelines } = useSuspenseQuery(
		reviewGuidelinesQueryOptions(),
	);
	const attachmentFileRef = useRef<File | null>(null);
	const { submit, addAttachment } = useSubmitReview({
		assignmentId,
		enableConfidenceLevel: data?.config.enableConfidenceLevel ?? false,
		onSubmitted: async ({ fileMissing }) => {
			await queryClient.invalidateQueries({
				queryKey: userDashboardQueryOptions().queryKey,
			});
			if (!fileMissing) {
				await router.navigate({ to: "/reviews", ignoreBlocker: true });
			}
		},
	});

	if (!data) {
		return <NotFoundState assignmentId={assignmentId} />;
	}

	const {
		assignment,
		submission,
		config,
		existingReview,
		existingAttachment,
		canAddAttachment,
	} = data;
	const isReadOnly = assignment.status === "COMPLETED";

	return (
		<div className="flex h-full flex-col">
			<PageHeader
				icon={IconClipboardCheck}
				title={isReadOnly ? "View Review" : "Submit Review"}
			>
				<Link to="/reviews">
					<Button className="gap-2" variant="outline">
						<IconArrowLeft className="size-4" />
						Back to Reviews
					</Button>
				</Link>
			</PageHeader>

			<div className="flex-1 overflow-auto p-6">
				<ReviewForm
					assignmentId={assignment.id}
					contentFormat={config.contentFormat}
					enableConfidenceLevel={config.enableConfidenceLevel}
					enableReviewAttachment={config.enableReviewAttachment}
					existingAttachment={existingAttachment}
					guidelines={reviewGuidelines}
					initialData={existingReview}
					isUploading={addAttachment.isPending}
					onAttachmentChange={(file) => {
						attachmentFileRef.current = file;
					}}
					onAttachmentUpload={
						existingReview && canAddAttachment
							? (file) =>
									addAttachment.mutate({ reviewId: existingReview.id, file })
							: undefined
					}
					onSubmit={(formData) => submit(formData, attachmentFileRef.current)}
					readOnly={isReadOnly}
					reviewMode={config.reviewMode}
					scoringCriteria={config.enableScoring ? config.scoringCriteria : []}
					submission={{
						title: submission.title,
						type: submission.type,
						authors: submission.authors,
						content: submission.content,
						file: submission.file,
						keywords: submission.keywords,
						previousVersion: submission.previousVersion,
					}}
				/>
			</div>
		</div>
	);
}

function NotFoundState({ assignmentId }: { assignmentId: string }) {
	return (
		<div className="flex h-full flex-col">
			<PageHeader icon={IconClipboardCheck} title="Review Not Found" />
			<div className="flex flex-1 items-center justify-center p-6">
				<div className="text-center">
					<p className="text-muted-foreground mb-4">
						Assignment not found: {assignmentId}
					</p>
					<Link to="/reviews">
						<Button className="gap-2" variant="outline">
							<IconArrowLeft className="size-4" />
							Back to Reviews
						</Button>
					</Link>
				</div>
			</div>
		</div>
	);
}
