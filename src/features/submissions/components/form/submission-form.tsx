import {
	IconDeviceFloppy,
	IconHeartHandshake,
	IconPresentation,
	IconSend,
	IconTags,
} from "@tabler/icons-react";
import { ExtractionOverlay } from "@/features/extraction/components/extraction-overlay";
import type { SubmissionLimits } from "@/features/settings/types";
import type { AvailableTrack } from "@/features/submissions/types";
import { Form } from "@/shared/components/composable/form";
import { isFieldErrorVisible } from "@/shared/hooks/use-field-error";
import { useUnsavedGuard } from "@/shared/hooks/use-unsaved-guard";
import { Button } from "@/shared/ui/button";
import { Field, FieldError } from "@/shared/ui/field";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { AuthorsSection } from "./authors-section";
import type { CurrentFile } from "./current-file-card";
import { FileUploadSection } from "./file-upload-section";
import { useSubmissionForm } from "./hooks/use-submission-form";
import { KeywordsInput } from "./keywords-input";
import { SubmissionContentSection } from "./submission-content-section";
import type {
	ActiveSubmissionType,
	SubmissionFormData,
} from "./submission-form-types";
import { SubmissionProgressSidebar } from "./submission-progress-sidebar";
import { SubmissionTypeSelector } from "./submission-type-selector";

export type { SubmissionFormData } from "./submission-form-types";

interface SubmissionFormProps {
	onSubmit: (data: SubmissionFormData) => Promise<void>;
	onSaveDraft?: (data: SubmissionFormData) => Promise<void>;
	initialData?: Partial<SubmissionFormData>;
	typeConfigs: ActiveSubmissionType[];
	validationSettings: SubmissionLimits;
	guidelines?: string;
	extractionEnabled?: boolean;
	availableTracks: AvailableTrack[];
	/** Already attached server-side (editing a FILE draft) — relaxes the file requirement. */
	currentFile?: CurrentFile | null;
}

export function SubmissionForm(props: SubmissionFormProps) {
	const {
		onSaveDraft,
		initialData,
		typeConfigs,
		validationSettings,
		extractionEnabled,
		currentFile,
	} = props;
	const {
		form,
		submissionAttempts,
		contentSchema,
		renderedGuidelines,
		selectedType,
		selectType,
		currentTypeConfig,
		activeTracks,
		isFileFormat,
		allowedExtensions,
		acceptString,
		maxFileSizeMb,
		progress,
		isExtracting,
		elapsedSeconds,
		handleFileWithExtraction,
		isSavingDraft,
		saveDraft,
	} = useSubmissionForm(props);
	useUnsavedGuard(() => form.state.isDirty);

	return (
		<div className="mx-auto w-full max-w-7xl">
			<div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
				<div className="bg-card relative overflow-hidden rounded-2xl shadow-2xl">
					<ExtractionOverlay
						elapsedSeconds={elapsedSeconds}
						isExtracting={isExtracting}
					/>
					<div className="p-8">
						<div className="mb-8">
							<h1 className="text-2xl font-semibold tracking-tight">
								{initialData ? "Edit Submission" : "New Submission"}
							</h1>
							<p className="text-muted-foreground mt-1 text-sm">
								{initialData
									? "Update your submission details"
									: "Submit your work for the conference"}
							</p>
						</div>

						<Form
							className="space-y-6"
							onSubmit={() => {
								void form.handleSubmit();
							}}
						>
							<SubmissionTypeSelector
								onSelect={selectType}
								selectedType={selectedType}
								typeConfigs={typeConfigs}
							/>

							{isFileFormat && extractionEnabled && (
								<>
									<div className="border-t" />
									<form.Field name="file">
										{(field) => (
											<FileUploadSection
												accept={acceptString}
												allowedExtensions={allowedExtensions}
												currentFile={currentFile}
												maxSize={maxFileSizeMb}
												meta={field.state.meta}
												onChange={(file) =>
													handleFileWithExtraction(file, field.handleChange)
												}
												submissionAttempts={submissionAttempts}
												value={field.state.value}
											/>
										)}
									</form.Field>
								</>
							)}

							<div className="border-t" />

							<SubmissionContentSection
								acceptString={acceptString}
								allowedExtensions={allowedExtensions}
								contentSchema={contentSchema}
								currentFile={currentFile}
								extractionEnabled={extractionEnabled}
								form={form}
								isFileFormat={isFileFormat}
								maxFileSizeMb={maxFileSizeMb}
								submissionAttempts={submissionAttempts}
								validationSettings={validationSettings}
							/>

							<div className="border-t" />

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

							{validationSettings.enableKeywords && (
								<>
									<div className="border-t" />

									<div className="space-y-4">
										<div className="flex items-center gap-3">
											<IconTags className="text-muted-foreground size-5" />
											<h2 className="text-foreground text-lg font-semibold">
												Keywords
											</h2>
										</div>

										<form.Field name="keywords">
											{(field) => {
												const hasError = isFieldErrorVisible(
													field.state.meta,
													submissionAttempts,
												);
												return (
													<Field data-invalid={hasError}>
														<div className="bg-muted/30 rounded-lg border p-3">
															<KeywordsInput
																maxKeywords={validationSettings.maxKeywords}
																onChange={field.handleChange}
																value={field.state.value}
															/>
														</div>
														<FieldError
															errors={
																hasError ? field.state.meta.errors : undefined
															}
														/>
													</Field>
												);
											}}
										</form.Field>
									</div>
								</>
							)}

							{currentTypeConfig?.config.enableAcknowledgment && (
								<>
									<div className="border-t" />

									<div className="space-y-4">
										<div className="flex items-center gap-3">
											<IconHeartHandshake className="text-muted-foreground size-5" />
											<h2 className="text-foreground text-lg font-semibold">
												Acknowledgment
											</h2>
										</div>

										<form.Field name="acknowledgment">
											{(field) => {
												const hasError = isFieldErrorVisible(
													field.state.meta,
													submissionAttempts,
												);
												return (
													<Field data-invalid={hasError}>
														<Textarea
															aria-invalid={hasError}
															id="acknowledgment"
															onBlur={field.handleBlur}
															onChange={(e) =>
																field.handleChange(e.target.value)
															}
															placeholder="Optional — funding, grants, people you want to thank"
															rows={3}
															value={field.state.value}
														/>
														<FieldError
															errors={
																hasError ? field.state.meta.errors : undefined
															}
														/>
													</Field>
												);
											}}
										</form.Field>
									</div>
								</>
							)}

							{selectedType === "ABSTRACT" &&
								currentTypeConfig?.config.enableTrackSelection &&
								activeTracks.length > 0 && (
									<>
										<div className="border-t" />

										<div className="space-y-4">
											<div className="flex items-center gap-3">
												<IconPresentation className="text-muted-foreground size-5" />
												<h2 className="text-foreground text-lg font-semibold">
													Preferred Track
												</h2>
											</div>

											<form.Field name="trackId">
												{(field) => (
													<Select
														items={[
															{ value: "none", label: "None" },
															...activeTracks.map((s) => ({
																value: s.id,
																label: s.name,
															})),
														]}
														onValueChange={(v) =>
															field.handleChange(v === "none" ? null : v)
														}
														value={field.state.value || "none"}
													>
														<SelectTrigger>
															<SelectValue placeholder="Select track (optional)" />
														</SelectTrigger>
														<SelectContent>
															<SelectItem value="none">None</SelectItem>
															{activeTracks.map((s) => (
																<SelectItem key={s.id} value={s.id}>
																	{s.name}
																</SelectItem>
															))}
														</SelectContent>
													</Select>
												)}
											</form.Field>
										</div>
									</>
								)}

							<div className="flex items-center justify-between gap-3 border-t pt-4">
								<p className="text-muted-foreground hidden text-xs sm:block">
									By submitting, you agree to the conference guidelines
								</p>
								<form.Subscribe selector={(s) => s.isSubmitting}>
									{(isSubmitting) => (
										<div className="ml-auto flex gap-2">
											{onSaveDraft && (
												<Button
													className="gap-2"
													disabled={isSavingDraft || isSubmitting}
													onClick={saveDraft}
													type="button"
													variant="outline"
												>
													{isSavingDraft ? (
														<>
															<div className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
															Saving...
														</>
													) : (
														<>
															<IconDeviceFloppy className="size-4" />
															Save Draft
														</>
													)}
												</Button>
											)}
											<Button
												className="gap-2 px-6"
												disabled={isSubmitting || isSavingDraft}
												type="submit"
											>
												{isSubmitting ? (
													<>
														<div className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
														Submitting...
													</>
												) : (
													<>
														<IconSend className="size-4" />
														Submit
													</>
												)}
											</Button>
										</div>
									)}
								</form.Subscribe>
							</div>
						</Form>
					</div>
				</div>

				<SubmissionProgressSidebar
					allowedExtensions={allowedExtensions}
					isFileFormat={isFileFormat}
					progress={progress}
					renderedGuidelines={renderedGuidelines}
					validationSettings={validationSettings}
				/>
			</div>
		</div>
	);
}
