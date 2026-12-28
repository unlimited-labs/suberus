import { formatDurationMin } from "@/features/planner/tz-datetime";
import { sessionEditSchema } from "@/features/planner/validations";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { utcToWallClock } from "@/shared/lib/zoned";
import type { PlannerSession } from "../types";
import { buildSessionPatch } from "./session-patch";
import type { useSessionEditorMutations } from "./use-session-editor-mutations";

type Mutations = ReturnType<typeof useSessionEditorMutations>;

export function sessionFormDefaults(
	session: PlannerSession | undefined,
	tz: string | undefined,
	defaultPresentationMin: number,
) {
	if (!session) {
		// SAFETY: seeds the field so a later string edit is not rejected as a literal-null mismatch.
		return {
			title: "",
			startLocal: "",
			endLocal: "",
			untimedSlots: false,
			slotCount: 1,
			slotMin: defaultPresentationMin,
			roomId: null as string | null,
			trackId: null as string | null,
		};
	}
	const durationMin = formatDurationMin(
		new Date(session.startAt),
		new Date(session.endAt),
	);
	const slotMin =
		session.slotMin ??
		session.presentations.toSorted((a, b) => a.order - b.order)[0]
			?.durationMin ??
		defaultPresentationMin;
	return {
		title: session.title,
		startLocal: utcToWallClock(new Date(session.startAt), tz),
		endLocal: utcToWallClock(new Date(session.endAt), tz),
		untimedSlots: session.untimedSlots,
		slotCount: Math.max(1, Math.floor(durationMin / Math.max(1, slotMin))),
		slotMin,
		roomId: session.roomId,
		trackId: session.trackId,
	};
}

export function useSessionEditorForm(
	session: PlannerSession | undefined,
	tz: string | undefined,
	defaultPresentationMin: number,
	mutations: Mutations,
) {
	const form = useAppForm({
		defaultValues: sessionFormDefaults(session, tz, defaultPresentationMin),
		validators: { onChange: sessionEditSchema, onSubmit: sessionEditSchema },
		onSubmit: async ({ value, formApi }) => {
			if (!session) return;
			const result = await mutations.updateHeader(
				buildSessionPatch(
					value,
					session,
					tz,
					(field) => formApi.getFieldMeta(field)?.isDirty ?? false,
				),
			);
			if (result !== null) form.reset(value);
		},
	});
	return form;
}
