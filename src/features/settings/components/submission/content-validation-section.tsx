import { IconFileText } from "@tabler/icons-react";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { Label } from "@/shared/ui/label";
import type { SubmissionSettingsFormApi } from "./use-submission-settings";

interface ValidationFieldsProps {
	form: SubmissionSettingsFormApi;
}

interface NumberFieldProps extends ValidationFieldsProps {
	name:
		| "minTitleLength"
		| "maxTitleLength"
		| "minAbstractLength"
		| "maxAbstractLength"
		| "minKeywords"
		| "maxKeywords";
	label: string;
	labelClassName?: string;
	min: number;
	max: number;
}

function NumberField({ form, name, ...input }: NumberFieldProps) {
	return (
		<form.AppField name={name}>
			{(field) => <field.InputField {...input} type="number" />}
		</form.AppField>
	);
}

const subLabel = "text-muted-foreground text-xs";

function TitleFields({ form }: ValidationFieldsProps) {
	return (
		<div className="space-y-3">
			<Label className="text-sm font-medium">Title</Label>
			<div className="grid gap-4 sm:grid-cols-2">
				<NumberField
					form={form}
					label="Min length (characters)"
					labelClassName={subLabel}
					max={500}
					min={1}
					name="minTitleLength"
				/>
				<NumberField
					form={form}
					label="Max length (characters)"
					labelClassName={subLabel}
					max={1000}
					min={10}
					name="maxTitleLength"
				/>
			</div>
			<form.Subscribe
				selector={(s) =>
					Number(s.values.minTitleLength) > Number(s.values.maxTitleLength)
				}
			>
				{(exceeds) =>
					exceeds ? (
						<p className="text-destructive text-xs">
							Min length cannot exceed max length
						</p>
					) : null
				}
			</form.Subscribe>
		</div>
	);
}

function AbstractFields({ form }: ValidationFieldsProps) {
	return (
		<div className="space-y-3">
			<Label className="text-sm font-medium">Abstract</Label>
			<p className="text-muted-foreground -mt-2 text-xs">
				For TEXT format submissions
			</p>
			<div className="grid gap-4 sm:grid-cols-2">
				<NumberField
					form={form}
					label="Min length (characters)"
					labelClassName={subLabel}
					max={10000}
					min={0}
					name="minAbstractLength"
				/>
				<NumberField
					form={form}
					label="Max length (characters)"
					labelClassName={subLabel}
					max={50000}
					min={100}
					name="maxAbstractLength"
				/>
			</div>
			<form.Subscribe
				selector={(s) =>
					Number(s.values.minAbstractLength) >
					Number(s.values.maxAbstractLength)
				}
			>
				{(exceeds) =>
					exceeds ? (
						<p className="text-destructive text-xs">
							Min length cannot exceed max length
						</p>
					) : null
				}
			</form.Subscribe>
		</div>
	);
}

function KeywordsFields({ form }: ValidationFieldsProps) {
	return (
		<div className="space-y-4">
			<form.AppField name="enableKeywords">
				{(field) => (
					<field.SwitchField
						description="Authors can add keywords to submissions"
						label="Enable keywords"
						switchPosition="end"
					/>
				)}
			</form.AppField>
			<form.Subscribe selector={(s) => s.values.enableKeywords}>
				{(enabled) =>
					enabled ? (
						<div className="grid gap-4 sm:grid-cols-2">
							<NumberField
								form={form}
								label="Min keywords"
								max={20}
								min={0}
								name="minKeywords"
							/>
							<NumberField
								form={form}
								label="Max keywords"
								max={20}
								min={1}
								name="maxKeywords"
							/>
						</div>
					) : null
				}
			</form.Subscribe>
			<form.Subscribe
				selector={(s) =>
					s.values.enableKeywords &&
					Number(s.values.minKeywords) > Number(s.values.maxKeywords)
				}
			>
				{(exceeds) =>
					exceeds ? (
						<p className="text-destructive text-xs">
							Min keywords cannot exceed max keywords
						</p>
					) : null
				}
			</form.Subscribe>
		</div>
	);
}

export function ContentValidationSection({ form }: ValidationFieldsProps) {
	return (
		<SettingsSection
			description="Title, abstract and keyword restrictions"
			icon={IconFileText}
			title="Content Validation"
		>
			<div className="space-y-6">
				<TitleFields form={form} />
				<hr className="border-border/50" />
				<AbstractFields form={form} />
				<hr className="border-border/50" />
				<KeywordsFields form={form} />
			</div>
		</SettingsSection>
	);
}
