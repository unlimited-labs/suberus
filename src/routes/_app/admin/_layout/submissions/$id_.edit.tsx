import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { editorSubmissionQueryOptions } from "@/features/submissions/api/admin-submissions";
import { ensureSubmissionFormData } from "@/features/submissions/api/submission-form-data";
import {
	SubmissionEditDenied,
	SubmissionEditView,
} from "@/features/submissions/components/form/submission-edit-view";
import { toFormAuthors } from "@/features/submissions/components/revise/revise-helpers";
import { activeTracksQueryOptions } from "@/features/tracks/api/tracks";
import { isNonSubmittable } from "@/features/workflow/submittable";
import { useAdminAuth } from "@/shared/hooks/use-admin-auth";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";

export const Route = createFileRoute(
	"/_app/admin/_layout/submissions/$id_/edit",
)({
	staticData: { title: "Edit submission" },
	loader: async ({ params, context }) => {
		await Promise.all([
			ensureSubmissionFormData(context.queryClient),
			ensureLoaded(
				context.queryClient,
				editorSubmissionQueryOptions(params.id),
			),
		]);
	},
	component: AdminEditSubmissionPage,
});

function AdminEditSubmissionPage() {
	const { id } = Route.useParams();
	const { data } = useSuspenseQuery(editorSubmissionQueryOptions(id));
	const { data: availableTracks = [] } = useQuery(activeTracksQueryOptions());
	const { isOnlyAdmin } = useAdminAuth();

	const submission = data?.submission;

	if (!submission || !isOnlyAdmin || isNonSubmittable(submission.type)) {
		return (
			<SubmissionEditDenied
				mode="admin"
				reason={
					!submission
						? "Submission not found"
						: !isOnlyAdmin
							? "Only administrators can edit submissions"
							: "Exhibitor entries are managed via the exhibitor flow"
				}
				submissionId={id}
			/>
		);
	}

	return (
		<SubmissionEditView
			availableTracks={availableTracks}
			currentFile={submission.file}
			initialData={{
				type: submission.type,
				title: submission.title,
				content: submission.content,
				acknowledgment: submission.acknowledgment ?? "",
				authors: toFormAuthors(
					data.authors.map((a) => ({
						...a,
						affiliation: a.affiliationName ?? "",
					})),
				),
				keywords:
					data.versions.find(
						(v) => v.version === submission.currentVersionNumber,
					)?.keywords ?? [],
				trackId: submission.trackId,
			}}
			isDraft={submission.status === "DRAFT"}
			mode="admin"
			submissionId={id}
			typeConfig={data.typeConfig}
			versionNumber={submission.currentVersionNumber}
		/>
	);
}
