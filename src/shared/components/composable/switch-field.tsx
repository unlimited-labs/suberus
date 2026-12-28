import type * as React from "react";
import {
	describedByIds,
	fieldAria,
	useFieldError,
} from "@/shared/hooks/use-field-error";
import { cn } from "@/shared/lib/utils";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldError,
	FieldLabel,
} from "@/shared/ui/field";
import { Switch } from "@/shared/ui/switch";

interface FormSwitchFieldProps {
	label: string | React.ReactNode;
	labelClassName?: string;
	className?: string;
	description?: string;
	testId?: string;
	id?: string;
	switchPosition?: "start" | "end";
}

export function FormSwitchField({
	label,
	labelClassName,
	className,
	description,
	testId,
	id,
	switchPosition = "start",
}: FormSwitchFieldProps) {
	const { field, errors, hasError } = useFieldError<boolean>();
	const switchId = id ?? field.name;
	const ids = describedByIds(switchId);
	const control = (
		<Switch
			checked={field.state.value}
			data-testid={testId}
			id={switchId}
			onBlur={field.handleBlur}
			onCheckedChange={(checked) => field.handleChange(checked === true)}
			{...fieldAria(switchId, hasError, !!description)}
		/>
	);

	return (
		<Field className={className} orientation="horizontal">
			{switchPosition === "start" && control}
			<FieldContent>
				<FieldLabel
					className={cn(
						"cursor-pointer text-sm",
						switchPosition === "start" && "font-normal",
						labelClassName,
					)}
					htmlFor={switchId}
				>
					{label}
				</FieldLabel>
				{description && (
					<FieldDescription className="text-xs" id={ids.description}>
						{description}
					</FieldDescription>
				)}
				<FieldError errors={hasError ? errors : undefined} id={ids.error} />
			</FieldContent>
			{switchPosition === "end" && control}
		</Field>
	);
}
