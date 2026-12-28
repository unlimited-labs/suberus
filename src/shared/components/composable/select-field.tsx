import { FormField } from "@/shared/components/composable/form-field";
import { fieldAria, useFieldError } from "@/shared/hooks/use-field-error";
import { cn } from "@/shared/lib/utils";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";

interface SelectOption {
	value: string;
	label: string;
}

interface FormSelectFieldProps {
	label: string;
	options: readonly SelectOption[];
	placeholder?: string;
	disabled?: boolean;
	description?: string;
	className?: string;
	id?: string;
}

export function FormSelectField({
	label,
	options,
	placeholder = "—",
	disabled,
	description,
	className,
	id,
}: FormSelectFieldProps) {
	const { field, errors, hasError } = useFieldError();
	const selectId = id ?? field.name;

	return (
		<FormField
			description={description}
			errors={errors}
			hasError={hasError}
			htmlFor={selectId}
			label={label}
		>
			<Select
				disabled={disabled}
				items={options}
				onValueChange={(value) => field.handleChange(value)}
				value={field.state.value || ""}
			>
				<SelectTrigger
					className={cn("h-9", className)}
					id={selectId}
					onBlur={field.handleBlur}
					{...fieldAria(selectId, hasError, !!description)}
				>
					<SelectValue placeholder={placeholder} />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</FormField>
	);
}
