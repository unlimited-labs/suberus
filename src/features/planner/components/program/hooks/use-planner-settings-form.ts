import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { plannerSettingsSchema } from "@/features/planner/validations";
import {
	type ConferenceSettings,
	conferenceSettingsQueryOptions,
	updateConferenceSettingsFn,
} from "@/features/settings/api/settings";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { useMutationRun } from "../../hooks/use-mutation-run";

export function usePlannerSettingsForm(initial: ConferenceSettings) {
	const queryClient = useQueryClient();
	const router = useRouter();
	const run = useMutationRun(async () => {
		await queryClient.invalidateQueries({
			queryKey: conferenceSettingsQueryOptions().queryKey,
		});
		await router.invalidate();
	});

	const form = useAppForm({
		defaultValues: {
			dayStart: initial.dayStart,
			dayEnd: initial.dayEnd,
			defaultPresentationMin: initial.defaultPresentationMin,
			autoplanEnabled: initial.autoplanEnabled,
			authorBufferMin: initial.authorBufferMin,
			reminderLeadMin: initial.reminderLeadMin,
		},
		validators: {
			onChange: plannerSettingsSchema,
			onSubmit: plannerSettingsSchema,
		},
		onSubmit: async ({ value }) => {
			await run(
				() => updateConferenceSettingsFn({ data: value }),
				"Failed to save",
				"Planner settings saved",
			);
		},
	});

	return { form };
}
