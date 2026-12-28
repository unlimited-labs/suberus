import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ensureSubmissionFormData } from "@/features/submissions/api/submission-form-data";
import { submissionDetailQueryOptions } from "@/features/submissions/api/submissions";
import {
	SubmissionEditDenied,
	SubmissionEditView,
} from "@/features/submissions/components/form/submission-edit-view";
import { toFormAuthors } from "@/features/submissions/components/revise/revise-helpers";
import { isNonSubmittable } from "@/features/submissions/submittable";
import { activeTracksQueryOptions } from "@/features/tracks/api/tracks";

export const Route = createFileRoute("/_app/submissions/$id_/edit")({
	staticData: { title: "Edit submission" },
	loader: async ({ params, context }) => {
		await Promise.all([
			ensureSubmissionFormData(context.queryClient),
			context.queryClient.query({
				...submissionDetailQueryOptions(params.id),
				staleTime: "static",
			}),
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
			hasExistingFile={data.versions.some(
				(v) => v.version === submission.currentVersion && v.file !== null,
			)}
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
			versionNumber={submission.currentVersion}
		/>
	);
}
