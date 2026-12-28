import {
	adminSettingQueryOptions,
	billingDetailsConfigQueryOptions,
	setSettingFn,
} from "@/features/settings/api/settings";
import {
	type BillingDetailsSettings,
	billingDetailsSettingsSchema,
} from "@/features/settings/billing-details-schema";
import { useSettingsSave } from "@/features/settings/components/use-settings-save";
import { useAppForm } from "@/shared/hooks/use-app-form";

export function useBillingDetailsSettings(initialData: BillingDetailsSettings) {
	const save = useSettingsSave([
		adminSettingQueryOptions("BILLING_DETAILS").queryKey,
		billingDetailsConfigQueryOptions().queryKey,
	]);

	return useAppForm({
		defaultValues: initialData,
		validators: {
			onChange: billingDetailsSettingsSchema,
			onSubmit: billingDetailsSettingsSchema,
		},
		onSubmit: async ({ value }) => {
			await save(
				() =>
					setSettingFn({
						data: {
							key: "BILLING_DETAILS",
							value: billingDetailsSettingsSchema.parse(value),
						},
					}),
				"Billing details saved",
			);
		},
	});
}

export type BillingDetailsSettingsForm = ReturnType<
	typeof useBillingDetailsSettings
>;
