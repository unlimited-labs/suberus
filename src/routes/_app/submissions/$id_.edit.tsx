import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ensureSubmissionFormData } from "@/features/submissions/api/submission-form-data";
import { submissionDetailQueryOptions } from "@/features/submissions/api/submissions";
import {
	SubmissionEditDenied,
	SubmissionEditView,
} from "@/features/submissions/components/form/submission-edit-view";
import { toFormAuthors } from "@/features/submissions/components/revise/revise-helpers";
import { activeTracksQueryOptions } from "@/features/tracks/api/tracks";
import { isNonSubmittable } from "@/features/workflow/submittable";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";

export const Route = createFileRoute("/_app/submissions/$id_/edit")({
	staticData: { title: "Edit submission" },
	loader: async ({ params, context }) => {
		await Promise.all([
			ensureSubmissionFormData(context.queryClient),
			ensureLoaded(
				context.queryClient,
				submissionDetailQueryOptions(params.id),
			),
		]);
	},
	component: EditSubmissionPage,
});

function EditSubmissionPage() {
	const { id } = Route.useParams();
	const { data } = useSuspenseQuery(submissionDetailQueryOptions(id));
	const { data: availableTracks = [] } = useQuery(activeTracksQueryOptions());

	const submission = data?.submission;

	if (
		!submission ||
		submission.role === "coauthor" ||
		submission.status !== "DRAFT" ||
		isNonSubmittable(submission.type)
	) {
		return (
			<SubmissionEditDenied
				mode="author"
				reason={
					!submission
						? "Submission not found"
						: submission.type === "EXHIBITOR"
							? "Exhibitor entries cannot be edited here"
							: "Submission can only be edited in Draft status"
				}
				submissionId={id}
			/>
		);
	}

	return (
		<SubmissionEditView
			availableTracks={availableTracks}
			currentFile={
				data.versions.find((v) => v.version === submission.currentVersion)
					?.file ?? null
			}
			initialData={{
				type: submission.type,
				title: submission.title,
				content: submission.content,
				acknowledgment: submission.acknowledgment ?? "",
				authors: toFormAuthors(submission.authors),
				keywords: submission.keywords,
				trackId: submission.trackId,
			}}
			isDraft
			mode="author"
			submissionId={id}
			typeConfig={data.typeConfig}
			versionNumber={submission.currentVersion}
		/>
	);
}
