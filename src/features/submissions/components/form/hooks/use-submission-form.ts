import { useSelector } from "@tanstack/react-store";
import { useCallback, useState } from "react";
import { useDocumentExtraction } from "@/features/extraction/hooks/use-document-extraction";
import type { SubmissionLimits } from "@/features/settings/types";
import type { AvailableTrack } from "@/features/submissions/types";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { useSession } from "@/shared/hooks/use-session";
import type { Author } from "@/shared/types/author";
import type { CurrentFile } from "../current-file-card";
import { buildSubmissionDefaultValues } from "../submission-form-defaults";
import {
	buildContentSchema,
	buildSubmissionFormSchema,
	substituteGuidelines,
} from "../submission-form-schema";
import type {
	ActiveSubmissionType,
	SubmissionFormData,
} from "../submission-form-types";
import { computeSubmissionProgress } from "../submission-progress";
import { useFirstAuthorAutofill } from "./use-first-author-autofill";

interface UseSubmissionFormArgs {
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

type SubmissionType = "ABSTRACT" | "POSTER" | "FULL_PAPER";

export function useSubmissionForm({
	onSubmit,
	onSaveDraft,
	initialData,
	typeConfigs,
	validationSettings,
	guidelines,
	extractionEnabled,
	availableTracks,
	currentFile,
}: UseSubmissionFormArgs) {
	const [isSavingDraft, setIsSavingDraft] = useState(false);
	const { user } = useSession();

	// Seed from the edited submission's type (initialData) when present, so the
	// form's contentFormat matches it — not the first active type.
	const initialType = initialData?.type ?? typeConfigs[0]?.type ?? "ABSTRACT";
	const initialConfig =
		typeConfigs.find((t) => t.type === initialType)?.config ??
		typeConfigs[0]?.config;

	const [selectedType, setSelectedType] = useState<SubmissionType>(initialType);

	const submissionSchema = buildSubmissionFormSchema(
		validationSettings,
		!!currentFile,
	);
	const contentSchema = buildContentSchema(validationSettings);
	const renderedGuidelines = guidelines
		? substituteGuidelines(guidelines, validationSettings)
		: null;

	const form = useAppForm({
		defaultValues: buildSubmissionDefaultValues(
			initialData,
			initialType,
			initialConfig,
		),
		validators: {
			onChange: submissionSchema,
			onSubmit: submissionSchema,
		},
		onSubmit: async ({ value }) => {
			await onSubmit(value);
		},
		// The Submit button is far below most fields; the frame lets the errors render first.
		onSubmitInvalid: () => {
			requestAnimationFrame(() =>
				document
					.querySelector('[data-invalid="true"]')
					?.scrollIntoView({ block: "center" }),
			);
		},
	});

	const getAuthors = useCallback(() => form.state.values.authors, [form]);
	const setAuthors = useCallback(
		(authors: Author[]) =>
			form.setFieldValue("authors", authors, { dontUpdateMeta: true }),
		[form],
	);
	const { markAutoFilled } = useFirstAuthorAutofill({
		user,
		hasInitialAuthors: !!initialData?.authors,
		getAuthors,
		setAuthors,
	});

	const values = useSelector(form.store, (state) => state.values);
	const submissionAttempts = useSelector(
		form.store,
		(state) => state.submissionAttempts,
	);

	const currentTypeConfig = typeConfigs.find((t) => t.type === selectedType);
	const isFileFormat = currentTypeConfig?.config.contentFormat === "FILE";

	const progress = computeSubmissionProgress(
		values,
		validationSettings,
		isFileFormat,
	);

	const allowedExtensions = currentTypeConfig?.config.allowedExtensions || [];
	const acceptString = allowedExtensions.map((ext) => `.${ext}`).join(",");
	const maxFileSizeMb = currentTypeConfig?.config.maxFileSizeMb ?? 10;

	const {
		isExtracting,
		elapsedSeconds,
		handleFileChange: handleFileWithExtraction,
	} = useDocumentExtraction({
		enabled: !!extractionEnabled,
		skipExtraction: !!initialData?.title,
		onExtracted: ({ title, authors, keywords, acknowledgment }) => {
			if (title) form.setFieldValue("title", title);
			if (authors) {
				form.setFieldValue("authors", authors);
				markAutoFilled();
			}
			if (keywords) form.setFieldValue("keywords", keywords);
			if (acknowledgment && currentTypeConfig?.config.enableAcknowledgment) {
				form.setFieldValue("acknowledgment", acknowledgment);
			}
		},
	});

	const selectType = (value: SubmissionType) => {
		form.setFieldValue("type", value);
		setSelectedType(value);
		const newConfig = typeConfigs.find((t) => t.type === value);
		if (!newConfig) return;
		form.setFieldValue("contentFormat", newConfig.config.contentFormat);
		if (!newConfig.config.enableAcknowledgment) {
			form.setFieldValue("acknowledgment", "");
		}
		if (newConfig.config.contentFormat === "TEXT") {
			form.setFieldValue("file", null);
		}
		// Clear content and its stale validation errors when switching to FILE
		// format. setFieldValue triggers the field-level onChange validator before
		// React re-renders to remove it, leaving a stale error that blocks canSubmit.
		if (newConfig.config.contentFormat === "FILE") {
			form.setFieldValue("content", "");
			form.setFieldMeta("content", (prev) => ({
				...prev,
				errorMap: {},
				errorSourceMap: {},
			}));
		}
	};

	const saveDraft = async () => {
		if (!onSaveDraft) return;
		setIsSavingDraft(true);
		try {
			await onSaveDraft(form.state.values);
		} catch (error) {
			setIsSavingDraft(false);
			throw error;
		}
		setIsSavingDraft(false);
	};

	return {
		form,
		submissionAttempts,
		contentSchema,
		renderedGuidelines,
		selectedType,
		selectType,
		currentTypeConfig,
		activeTracks: availableTracks,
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
	};
}

export type SubmissionFormApi = ReturnType<typeof useSubmissionForm>["form"];
