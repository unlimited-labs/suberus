import type { ComponentProps } from "react";
import { FormField } from "@/shared/components/composable/form-field";
import { fieldAria, useFieldError } from "@/shared/hooks/use-field-error";
import { cn } from "@/shared/lib/utils";
import { Input } from "@/shared/ui/input";

interface FormInputFieldProps extends Omit<
	ComponentProps<typeof Input>,
	"name" | "value" | "onBlur" | "onChange"
> {
	label: string;
	labelClassName?: string;
	description?: string;
	testId?: string;
	/** For fields whose form value is not the typed text. */
	parse?: (text: string) => number;
}

export function FormInputField({
	label,
	labelClassName,
	description,
	testId,
	parse,
	className,
	id,
	...inputProps
}: FormInputFieldProps) {
	const { field, errors, hasError } = useFieldError<string | number>();
	const inputId = id ?? field.name;

	return (
		<FormField
			description={description}
			errors={errors}
			hasError={hasError}
			htmlFor={inputId}
			label={label}
			labelClassName={labelClassName}
		>
			<Input
				{...inputProps}
				{...fieldAria(inputId, hasError, !!description)}
				className={cn("h-9", className)}
				data-testid={testId}
				id={inputId}
				name={field.name}
				onBlur={field.handleBlur}
				onChange={(e) =>
					field.handleChange(parse ? parse(e.target.value) : e.target.value)
				}
				value={field.state.value}
			/>
		</FormField>
	);
}
