import {
	IconArrowLeft,
	IconFileText,
	IconSend,
	IconTags,
} from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { extractionSettingsQueryOptions } from "@/features/extraction/api/extraction";
import { ExtractionOverlay } from "@/features/extraction/components/extraction-overlay";
import { useDocumentExtraction } from "@/features/extraction/hooks/use-document-extraction";
import { submissionValidationQueryOptions } from "@/features/settings/api/settings";
import type { SubmissionLimits } from "@/features/settings/types";
import { submissionDetailQueryOptions } from "@/features/submissions/api/submissions";
import { AuthorsSection } from "@/features/submissions/components/form/authors-section";
import { CurrentFileCard } from "@/features/submissions/components/form/current-file-card";
import { KeywordsInput } from "@/features/submissions/components/form/keywords-input";
import {
	isRevisableSubmission,
	prepareRevisionView,
	buildRevisionFormSchema,
	revisionReady,
} from "@/features/submissions/components/revise/revise-helpers";
import { useReviseSubmission } from "@/features/submissions/components/revise/use-revise-submission";
import { Form } from "@/shared/components/composable/form";
import { FileDropzone } from "@/shared/components/file-dropzone";
import { PageHeader } from "@/shared/components/layout/page-header";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { isFieldErrorVisible } from "@/shared/hooks/use-field-error";
import { useUnsavedGuard } from "@/shared/hooks/use-unsaved-guard";
import type { FileSummary } from "@/shared/lib/file-summary";
import type { Author } from "@/shared/types/author";
import { Button } from "@/shared/ui/button";
import { FieldError } from "@/shared/ui/field";
import { Label } from "@/shared/ui/label";

export const Route = createFileRoute("/_app/submissions/$id_/revise")({
	staticData: { title: "Revise submission" },
	loader: async ({ params, context }) => {
		await Promise.all([
			context.queryClient.query({
				...submissionDetailQueryOptions(params.id),
				staleTime: "static",
			}),
			context.queryClient.query({
				...submissionValidationQueryOptions(),
				staleTime: "static",
			}),
			context.queryClient.query({
				...extractionSettingsQueryOptions(),
				staleTime: "static",
			}),
		]);
	},
	component: ReviseSubmissionPage,
});

function ReviseSubmissionPage() {
	const { id } = Route.useParams();
	const { data } = useSuspenseQuery(submissionDetailQueryOptions(id));
	const { data: validationSettings } = useSuspenseQuery(
		submissionValidationQueryOptions(),
	);
	const { data: extractionSettings } = useSuspenseQuery(
		extractionSettingsQueryOptions(),
	);

	const view = prepareRevisionView(data, {
		extractionEnabled: extractionSettings.enabled,
	});
	const { isSubmitting, submitRevision } = useReviseSubmission({
		id,
		isConditional: view.isConditional,
	});

	if (!data) return <CannotReviseScreen id={id} kind="not-found" />;
	if (!isRevisableSubmission(data.submission)) {
		return <CannotReviseScreen id={id} kind="not-revisable" />;
	}

	return (
		<RevisionForm
			acceptString={view.acceptString}
			content={view.content}
			currentFile={view.currentFile}
			extractionEnabled={view.extractionEnabled}
			initialAuthors={view.authors}
			initialKeywords={view.keywords}
			isConditional={view.isConditional}
			isFileFormat={view.isFileFormat}
			isSubmitting={isSubmitting}
			limits={validationSettings}
			maxFileSize={view.maxFileSize}
			onSubmit={submitRevision}
			submissionId={id}
			title={view.title}
		/>
	);
}

function CannotReviseScreen({
	kind,
	id,
}: {
	kind: "not-found" | "not-revisable";
	id: string;
}) {
	return (
		<div className="flex h-full flex-col">
			<PageHeader icon={IconFileText} title="Cannot Revise" />
			<div className="flex flex-1 items-center justify-center p-6">
				<div className="text-center">
					<p className="text-muted-foreground mb-4">
						{kind === "not-found"
							? "Submission not found"
							: "Submission is not in a revisable state"}
					</p>
					<Link params={{ id }} to="/submissions/$id">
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

interface RevisionFormProps {
	submissionId: string;
	title: string;
	content: string;
	initialAuthors: Author[];
	initialKeywords: string[];
	currentFile: FileSummary | null;
	isFileFormat: boolean;
	acceptString: string;
	maxFileSize: number;
	limits: SubmissionLimits;
	extractionEnabled: boolean;
	isSubmitting: boolean;
	isConditional: boolean;
	onSubmit: (data: {
		title: string;
		content: string;
		comment: string;
		file: File | null;
		authors: Author[];
		keywords: string[];
	}) => void;
}

function RevisionForm({
	submissionId,
	title: initialTitle,
	content: initialContent,
	initialAuthors,
	initialKeywords,
	currentFile,
	isFileFormat,
	acceptString,
	maxFileSize,
	limits,
	extractionEnabled,
	isSubmitting,
	isConditional,
	onSubmit,
}: RevisionFormProps) {
	const [file, setFile] = useState<File | null>(null);
	const schema = buildRevisionFormSchema(limits, isFileFormat);

	const form = useAppForm({
		defaultValues: {
			title: initialTitle,
			content: initialContent,
			comment: "",
			authors: initialAuthors,
			keywords: initialKeywords,
		},
		validators: { onChange: schema, onSubmit: schema },
		onSubmit: ({ value }) => onSubmit({ ...value, file }),
	});
	useUnsavedGuard(() => form.state.isDirty || !!file);

	const authors = useSelector(form.store, (s) => s.values.authors);
	const title = useSelector(form.store, (s) => s.values.title);
	const submissionAttempts = useSelector(
		form.store,
		(s) => s.submissionAttempts,
	);

	const { isExtracting, elapsedSeconds, handleFileChange } =
		useDocumentExtraction({
			enabled: extractionEnabled,
			skipExtraction: false,
			onExtracted: ({ title: t, authors: a, keywords: k }) => {
				if (t) form.setFieldValue("title", t);
				if (a) form.setFieldValue("authors", a);
				if (k) form.setFieldValue("keywords", k);
			},
		});

	return (
		<div className="flex h-full flex-col">
			<PageHeader
				icon={IconFileText}
				title={isConditional ? "Upload Revised Version" : "Revise Submission"}
			>
				<Link params={{ id: submissionId }} to="/submissions/$id">
					<Button className="gap-2" variant="outline">
						<IconArrowLeft className="size-4" />
						Back to Submission
					</Button>
				</Link>
			</PageHeader>

			<div className="flex-1 overflow-auto p-6">
				<div className="mx-auto max-w-3xl">
					<Form className="space-y-6" onSubmit={() => void form.handleSubmit()}>
						<form.AppField name="title">
							{(field) => <field.InputField label="Title" />}
						</form.AppField>

						{isFileFormat ? (
							<div className="relative space-y-3">
								<ExtractionOverlay
									elapsedSeconds={elapsedSeconds}
									isExtracting={isExtracting}
								/>
								<Label>Document *</Label>
								{currentFile && !file && <CurrentFileCard file={currentFile} />}
								<FileDropzone
									accept={acceptString}
									maxSize={maxFileSize}
									onChange={(f) => handleFileChange(f, setFile)}
									value={file}
								/>
								<p className="text-muted-foreground text-xs">
									{`A revised document is required. Accepted formats: ${acceptString.replace(/\./g, "").toUpperCase()}`}
								</p>
							</div>
						) : (
							<form.AppField name="content">
								{(field) => (
									<field.TextareaField
										className="resize-none"
										label="Abstract"
										rows={12}
									/>
								)}
							</form.AppField>
						)}

						<form.Field name="authors">
							{(field) => (
								<AuthorsSection
									meta={field.state.meta}
									onChange={field.handleChange}
									submissionAttempts={submissionAttempts}
									value={field.state.value}
								/>
							)}
						</form.Field>

						{limits.enableKeywords && (
							<div className="space-y-4">
								<div className="flex items-center gap-3">
									<IconTags className="text-muted-foreground size-5" />
									<h2 className="text-foreground text-lg font-semibold">
										Keywords
									</h2>
								</div>
								<div className="bg-muted/30 rounded-lg border p-3">
									<form.Field name="keywords">
										{(field) => (
											<>
												<KeywordsInput
													maxKeywords={limits.maxKeywords}
													onChange={field.handleChange}
													value={field.state.value}
												/>
												<FieldError
													errors={
														isFieldErrorVisible(
															field.state.meta,
															submissionAttempts,
														)
															? field.state.meta.errors
															: undefined
													}
												/>
											</>
										)}
									</form.Field>
								</div>
							</div>
						)}

						<form.AppField name="comment">
							{(field) => (
								<field.TextareaField
									className="resize-none"
									label="Revision Notes (Optional)"
									placeholder="Describe the changes you made in this revision..."
									rows={4}
								/>
							)}
						</form.AppField>

						<Button
							className="w-full gap-2"
							disabled={
								isSubmitting ||
								isExtracting ||
								!revisionReady(title, authors) ||
								(isFileFormat && !file)
							}
							type="submit"
						>
							<IconSend className="size-4" />
							{isSubmitting
								? isConditional
									? "Uploading..."
									: "Submitting Revision..."
								: isConditional
									? "Upload Revised Version"
									: "Submit Revision"}
						</Button>
					</Form>
				</div>
			</div>
		</div>
	);
}
