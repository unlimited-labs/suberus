import { IconBuildingStore, IconLoader2 } from "@tabler/icons-react";
import { useState } from "react";
import { exhibitorSignupAvailableQueryOptions } from "@/features/exhibitors/api/exhibitors";
import {
	submissionTypesConfigQueryOptions,
	updateSubmissionTypeConfigFn,
} from "@/features/settings/api/settings";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { useSettingsSave } from "@/features/settings/components/use-settings-save";
import type { SubmissionTypeConfig } from "@/features/settings/types";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { Switch } from "@/shared/ui/switch";

interface ExhibitorsSettingsSectionProps {
	initialConfig: SubmissionTypeConfig;
	delay?: number;
}

export function ExhibitorsSettingsSection({
	initialConfig,
	delay,
}: ExhibitorsSettingsSectionProps) {
	const save = useSettingsSave([
		submissionTypesConfigQueryOptions().queryKey,
		exhibitorSignupAvailableQueryOptions().queryKey,
	]);
	const [config, setConfig] = useState(initialConfig);
	const [isSaving, setIsSaving] = useState(false);

	const handleToggle = (
		field: "isActive" | "includeInPlanner" | "allowExhibitorPresentation",
		checked: boolean,
	) => {
		setConfig((prev) => ({ ...prev, [field]: checked }));
	};

	const handleSave = async () => {
		setIsSaving(true);
		await save(
			() =>
				updateSubmissionTypeConfigFn({
					data: { type: "SUBMISSION_TYPE_EXHIBITOR", config },
				}),
			"Exhibitor settings saved",
		);
		setIsSaving(false);
	};

	return (
		<SettingsSection
			delay={delay}
			description="Exhibitor registration and presentation options"
			icon={IconBuildingStore}
			title="Exhibitors"
		>
			<div className="space-y-4">
				<div className="border-border/50 flex items-center justify-between rounded-lg border p-3">
					<div>
						<Label htmlFor="exhibitorsEnabled">Enable exhibitors</Label>
						<p className="text-muted-foreground text-xs">
							Companies can register exhibitor accounts; enables the Exhibitors
							admin panel
						</p>
					</div>
					<Switch
						checked={config.isActive}
						data-testid="settings-exhibitors-enabled"
						id="exhibitorsEnabled"
						onCheckedChange={(checked) => handleToggle("isActive", checked)}
					/>
				</div>
				{config.isActive && (
					<>
						<div className="border-border/50 flex items-center justify-between rounded-lg border p-3">
							<div>
								<Label htmlFor="exhibitorsIncludeInPlanner">
									Include in program planner
								</Label>
								<p className="text-muted-foreground text-xs">
									Approved exhibitor presentations appear in the planner pool
								</p>
							</div>
							<Switch
								checked={config.includeInPlanner}
								data-testid="settings-exhibitors-include-in-planner"
								id="exhibitorsIncludeInPlanner"
								onCheckedChange={(checked) =>
									handleToggle("includeInPlanner", checked)
								}
							/>
						</div>
						<div className="border-border/50 flex items-center justify-between rounded-lg border p-3">
							<div>
								<Label htmlFor="exhibitorsAllowPresentation">
									Allow presentation
								</Label>
								<p className="text-muted-foreground text-xs">
									Exhibitors can optionally submit a company presentation
								</p>
							</div>
							<Switch
								checked={config.allowExhibitorPresentation}
								data-testid="settings-exhibitors-allow-presentation"
								id="exhibitorsAllowPresentation"
								onCheckedChange={(checked) =>
									handleToggle("allowExhibitorPresentation", checked)
								}
							/>
						</div>
					</>
				)}
			</div>
			<div className="mt-6 flex justify-end">
				<Button disabled={isSaving} onClick={handleSave}>
					{isSaving && <IconLoader2 className="mr-2 size-4 animate-spin" />}
					Save
				</Button>
			</div>
		</SettingsSection>
	);
}
