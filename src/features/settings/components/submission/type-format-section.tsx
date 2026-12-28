import {
	SUPPORTED_FILE_EXTENSIONS,
	type SupportedFileExtension,
} from "@/features/settings/file-types";
import type { SubmissionTypeKey } from "@/features/settings/types";
import { isFieldErrorVisible } from "@/shared/hooks/use-field-error";
import { FieldError } from "@/shared/ui/field";
import { Label } from "@/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";
import type { SubmissionTypeFormApi } from "./use-submission-type-config";

const CONTENT_FORMATS = [
	{ value: "TEXT", label: "Text (Abstract)" },
	{ value: "FILE", label: "File Upload" },
];

interface TypeFormatSectionProps {
	typeKey: SubmissionTypeKey;
	form: SubmissionTypeFormApi;
	submissionAttempts: number;
}

export function TypeFormatSection({
	typeKey,
	form,
	submissionAttempts,
}: TypeFormatSectionProps) {
	return (
		<div className="space-y-3">
			<form.AppField name="contentFormat">
				{(field) => (
					<field.SelectField
						className="max-w-64"
						description="How authors provide their submission content"
						id={`${typeKey}-${field.name}`}
						label="Content Format"
						options={CONTENT_FORMATS}
					/>
				)}
			</form.AppField>

			<form.Subscribe selector={(s) => s.values.contentFormat}>
				{(contentFormat) =>
					contentFormat === "FILE" ? (
						<div className="space-y-2 pt-2 pl-0 sm:pl-4">
							<Label className="text-sm">Allowed file extension</Label>
							<form.Field name="allowedExtensions">
								{(field) => (
									<>
										<RadioGroup
											className="flex flex-wrap gap-3"
											onValueChange={(value) =>
												// SAFETY: the group renders only supported extensions.
												field.handleChange([value as SupportedFileExtension])
											}
											value={field.state.value[0] ?? ""}
										>
											{SUPPORTED_FILE_EXTENSIONS.map((ext) => (
												<div className="flex items-center gap-2" key={ext}>
													<RadioGroupItem
														id={`${typeKey}-ext-${ext}`}
														value={ext}
													/>
													<Label
														className="cursor-pointer text-sm uppercase"
														htmlFor={`${typeKey}-ext-${ext}`}
													>
														{ext}
													</Label>
												</div>
											))}
										</RadioGroup>
										{field.state.value.length === 0 && (
											<p className="text-destructive text-xs">
												Select an allowed file extension
											</p>
										)}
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

							<form.AppField name="maxFileSizeMb">
								{(field) => (
									<field.InputField
										className="max-w-32"
										id={`${typeKey}-${field.name}`}
										label="Max file size (MB)"
										max={100}
										min={1}
										type="number"
									/>
								)}
							</form.AppField>
						</div>
					) : null
				}
			</form.Subscribe>
		</div>
	);
}
