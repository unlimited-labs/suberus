import { IconArrowLeft, IconFileText } from "@tabler/icons-react";
import {
	type QueryClient,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { extractionSettingsQueryOptions } from "@/features/extraction/api/extraction";
import {
	activeSubmissionTypesQueryOptions,
	submissionGuidelinesQueryOptions,
	submissionValidationQueryOptions,
} from "@/features/settings/api/settings";
import type { SubmissionTypeConfig } from "@/features/settings/types";
import {
	adminEditSubmissionFn,
	adminSubmitDraftFn,
} from "@/features/submissions/api/admin-submissions";
import {
	adminUploadSubmissionFile,
	invalidateSubmissionCaches,
	submitDraftFn,
	updateDraftSubmissionFn,
	uploadSubmissionFile,
} from "@/features/submissions/api/submissions";
import type { AvailableTrack } from "@/features/submissions/types";
import { submissionKeys } from "@/features/workflow/submission-keys";
import { PageHeader } from "@/shared/components/layout/page-header";
import { typeLabels } from "@/shared/lib/labels/submission";
import {
	extractZodIssueMessage,
	logClientError,
} from "@/shared/lib/log-client-error";
import { Button } from "@/shared/ui/button";
import type { CurrentFile } from "./current-file-card";
import { submissionResultErrorMessage } from "./run-create-submission";
import { SubmissionForm, type SubmissionFormData } from "./submission-form";

type EditedFields = Omit<SubmissionFormData, "file">;

const MODES = {
	author: {
		title: "Edit Draft",
		detailRoute: "/submissions/$id",
		save: (submissionId: string, fields: EditedFields, asDraft: boolean) =>
			updateDraftSubmissionFn({
				data: { ...fields, submissionId, isDraft: asDraft },
			}),
		upload: uploadSubmissionFile,
		submitDraft: submitDraftFn,
		invalidate: invalidateSubmissionCaches,
	},
	admin: {
		title: "Edit Submission",
		detailRoute: "/admin/submissions/$id",
		save: (submissionId: string, fields: EditedFields, asDraft: boolean) =>
			adminEditSubmissionFn({ data: { ...fields, submissionId, asDraft } }),
		upload: adminUploadSubmissionFile,
		submitDraft: adminSubmitDraftFn,
		invalidate: (queryClient: QueryClient) =>
			queryClient.invalidateQueries({ queryKey: submissionKeys.all }),
	},
} as const;

export type SubmissionEditMode = keyof typeof MODES;

/** The message to show, or null when the call succeeded. */
async function failureMessage(
	call: Promise<{
		success: boolean;
		error?: string;
		issues?: { message: string }[];
	}>,
): Promise<string | null> {
	const fallback = "Something went wrong. Please try again.";
	try {
		const result = await call;
		if (result.success) return null;
		return submissionResultErrorMessage(result) || fallback;
	} catch (e) {
		await logClientError("[submission] edit failed", e);
		return extractZodIssueMessage(e) ?? fallback;
	}
}

interface SubmissionEditViewProps {
	mode: SubmissionEditMode;
	submissionId: string;
	isDraft: boolean;
	versionNumber: number;
	currentFile: CurrentFile | null;
	/** Required in full: saving writes every field back, so one left out here would be erased. */
	initialData: Omit<EditedFields, "contentFormat">;
	availableTracks: AvailableTrack[];
	/** Lets an admin edit a submission of a type that was switched off. */
	typeConfig?: SubmissionTypeConfig;
}

export function SubmissionEditView({
	mode,
	submissionId,
	isDraft,
	versionNumber,
	currentFile,
	initialData,
	availableTracks,
	typeConfig,
}: SubmissionEditViewProps) {
	const { title, detailRoute, save, upload, submitDraft, invalidate } =
		MODES[mode];
	const { data: activeTypes } = useSuspenseQuery(
		activeSubmissionTypesQueryOptions(),
	);
	const { data: validationSettings } = useSuspenseQuery(
		submissionValidationQueryOptions(),
	);
	const { data: submissionGuidelines } = useSuspenseQuery(
		submissionGuidelinesQueryOptions(),
	);
	const { data: extractionSettings } = useSuspenseQuery(
		extractionSettingsQueryOptions(),
	);
	const navigate = useNavigate();
	const queryClient = useQueryClient();

	const { type } = initialData;
	const typeConfigs =
		!typeConfig || activeTypes.some((t) => t.type === type)
			? activeTypes
			: [{ type, label: typeLabels[type], config: typeConfig }, ...activeTypes];

	const saveWithFile = async (
		{ file, ...fields }: SubmissionFormData,
		asDraft: boolean,
	) => {
		const saveError = await failureMessage(save(submissionId, fields, asDraft));
		if (saveError) {
			toast.error(saveError);
			return false;
		}
		if (fields.contentFormat !== "FILE" || !file) return true;

		const uploadData = new FormData();
		uploadData.append("file", file);
		uploadData.append("submissionId", submissionId);
		uploadData.append("versionNumber", String(versionNumber));
		const uploadError = await failureMessage(upload({ data: uploadData }));
		if (uploadError) {
			toast.error(`Saved but file upload failed: ${uploadError}`);
			return false;
		}
		return true;
	};

	const finish = async (message: string) => {
		toast.success(message);
		await invalidate(queryClient, submissionId);
		navigate({
			to: detailRoute,
			params: { id: submissionId },
			ignoreBlocker: true,
		});
	};

	const handleSaveDraft = async (data: SubmissionFormData) => {
		if (await saveWithFile(data, true)) await finish("Draft saved");
	};

	const handleSubmit = async (data: SubmissionFormData) => {
		if (!(await saveWithFile(data, false))) return;
		if (!isDraft) return finish("Submission updated");

		const submitError = await failureMessage(
			submitDraft({ data: { submissionId } }),
		);
		if (submitError) {
			toast.error(submitError);
			return;
		}
		await finish("Submission submitted");
	};

	return (
		<div className="flex h-full flex-col">
			<PageHeader icon={IconFileText} title={title}>
				<Link params={{ id: submissionId }} to={detailRoute}>
					<Button className="gap-2" variant="outline">
						<IconArrowLeft className="size-4" />
						Back
					</Button>
				</Link>
			</PageHeader>
			<div className="flex-1 overflow-auto p-6">
				<SubmissionForm
					availableTracks={availableTracks}
					currentFile={currentFile}
					extractionEnabled={extractionSettings.enabled}
					guidelines={submissionGuidelines}
					initialData={initialData}
					onSaveDraft={isDraft ? handleSaveDraft : undefined}
					onSubmit={handleSubmit}
					typeConfigs={typeConfigs}
					validationSettings={validationSettings}
				/>
			</div>
		</div>
	);
}

export function SubmissionEditDenied({
	mode,
	submissionId,
	reason,
}: {
	mode: SubmissionEditMode;
	submissionId: string;
	reason: string;
}) {
	return (
		<div className="flex h-full flex-col">
			<PageHeader icon={IconFileText} title="Cannot Edit" />
			<div className="flex flex-1 items-center justify-center p-6">
				<div className="text-center">
					<p className="text-muted-foreground mb-4">{reason}</p>
					<Link params={{ id: submissionId }} to={MODES[mode].detailRoute}>
						<Button className="gap-2" variant="outline">
							<IconArrowLeft className="size-4" />
							Back to Submission
						</Button>
					</Link>
				</div>
			</div>
		</div>
	);
}
