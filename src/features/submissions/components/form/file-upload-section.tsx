import type { ComponentProps } from "react";
import { FileDropzone } from "@/shared/components/file-dropzone";
import { isFieldErrorVisible } from "@/shared/hooks/use-field-error";
import {
	Field,
	FieldDescription,
	FieldError,
	FieldLabel,
} from "@/shared/ui/field";
import { type CurrentFile, CurrentFileCard } from "./current-file-card";

interface FileUploadSectionProps {
	value: File | null;
	onChange: (file: File | null) => void;
	accept: string;
	maxSize: number;
	allowedExtensions: string[];
	currentFile?: CurrentFile | null;
	meta: {
		isBlurred: boolean;
		errors: NonNullable<ComponentProps<typeof FieldError>["errors"]>;
	};
	submissionAttempts: number;
}

export function FileUploadSection({
	value,
	onChange,
	accept,
	maxSize,
	allowedExtensions,
	currentFile,
	meta,
	submissionAttempts,
}: FileUploadSectionProps) {
	const hasError = isFieldErrorVisible(meta, submissionAttempts);
	return (
		<Field data-invalid={hasError}>
			<FieldLabel>
				Document <span className="text-destructive text-xs font-normal">*</span>
			</FieldLabel>
			{currentFile && !value && <CurrentFileCard file={currentFile} />}
			<FileDropzone
				accept={accept}
				maxSize={maxSize}
				onChange={onChange}
				value={value}
			/>
			{!value && (
				<FieldDescription>
					Accepted formats:{" "}
					{allowedExtensions.map((e) => e.toUpperCase()).join(", ")}
				</FieldDescription>
			)}
			<FieldError errors={hasError ? meta.errors : undefined} />
		</Field>
	);
}
