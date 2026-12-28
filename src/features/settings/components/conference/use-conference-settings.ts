import type { StandardSchemaV1 } from "@tanstack/react-form";
import { useRouter } from "@tanstack/react-router";
import type { ConferenceSettings } from "@/features/settings/api/settings";
import {
	conferenceSettingsQueryOptions,
	updateConferenceSettingsFn,
} from "@/features/settings/api/settings";
import { useSettingsSave } from "@/features/settings/components/use-settings-save";
import {
	conferenceBasicSchema,
	conferenceDatesSchema,
	conferenceFormatSchema,
} from "@/features/settings/validations";
import { useAppForm } from "@/shared/hooks/use-app-form";

function useSectionSave() {
	const router = useRouter();
	const save = useSettingsSave([conferenceSettingsQueryOptions().queryKey]);

	return async (patch: Partial<ConferenceSettings>) => {
		const saved = await save(
			() => updateConferenceSettingsFn({ data: patch }),
			"Conference settings saved",
		);
		if (saved) await router.invalidate();
	};
}

function useSectionForm<T extends Partial<ConferenceSettings>>(
	defaultValues: T,
	schema: StandardSchemaV1<T>,
) {
	const save = useSectionSave();
	return useAppForm({
		defaultValues,
		validators: { onChange: schema, onSubmit: schema },
		onSubmit: ({ value }) => save(value),
	});
}

export function useConferenceBasicForm(initial: ConferenceSettings) {
	return useSectionForm(
		{
			name: initial.name,
			subtitle: initial.subtitle,
			location: initial.location,
			website: initial.website,
			contactEmail: initial.contactEmail,
			currency: initial.currency,
		},
		conferenceBasicSchema,
	);
}

export function useConferenceDatesForm(initial: ConferenceSettings) {
	return useSectionForm(
		{
			conferenceStartDate: initial.conferenceStartDate,
			conferenceEndDate: initial.conferenceEndDate,
			submissionDeadline: initial.submissionDeadline,
			submissionsLocked: initial.submissionsLocked,
			registrationDeadline: initial.registrationDeadline,
			registrationLocked: initial.registrationLocked,
		},
		conferenceDatesSchema,
	);
}

export function useConferenceFormatForm(initial: ConferenceSettings) {
	return useSectionForm(
		{
			dateFormat: initial.dateFormat,
			timeFormat: initial.timeFormat,
			timezone: initial.timezone,
		},
		conferenceFormatSchema,
	);
}
