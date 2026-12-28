import { FormField } from "@/shared/components/composable/form-field";
import { fieldAria, useFieldError } from "@/shared/hooks/use-field-error";
import { cn } from "@/shared/lib/utils";
import { Textarea } from "@/shared/ui/textarea";

interface FormTextareaFieldProps {
	label: string;
	labelClassName?: string;
	id?: string;
	placeholder?: string;
	rows?: number;
	disabled?: boolean;
	className?: string;
	charCount?: { min?: number };
	description?: string;
	testId?: string;
}

export function FormTextareaField({
	label,
	labelClassName,
	id,
	placeholder,
	rows,
	disabled,
	className,
	charCount,
	description,
	testId,
}: FormTextareaFieldProps) {
	const { field, errors, hasError } = useFieldError();
	const textareaId = id ?? field.name;
	const length = field.state.value.length;

	return (
		<FormField
			description={description}
			errors={errors}
			hasError={hasError}
			htmlFor={textareaId}
			label={label}
			labelAddon={
				charCount && (
					<span
						className={cn(
							"text-xs",
							charCount.min && length < charCount.min
								? "text-destructive"
								: "text-muted-foreground",
						)}
					>
						{length} characters
						{charCount.min &&
							length < charCount.min &&
							` (min. ${charCount.min} required)`}
					</span>
				)
			}
			labelClassName={labelClassName}
		>
			<Textarea
				{...fieldAria(textareaId, hasError, !!description)}
				className={cn("resize-none", className)}
				data-testid={testId}
				disabled={disabled}
				id={textareaId}
				onBlur={field.handleBlur}
				onChange={(e) => field.handleChange(e.target.value)}
				placeholder={placeholder}
				rows={rows}
				value={field.state.value}
			/>
		</FormField>
	);
}
