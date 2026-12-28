import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { saveProgramQrSettingsFn } from "@/features/planner/api/qr-codes";
import { programQrSettingsSchema } from "@/features/planner/validations";
import { adminSettingQueryOptions } from "@/features/settings/api/settings";
import type { ProgramQrSettings } from "@/features/settings/types";
import { useAppForm } from "@/shared/hooks/use-app-form";
import { useMutationRun } from "../../hooks/use-mutation-run";

type QrTarget = "zip" | "program";

const DOWNLOAD_URL = {
	zip: "/api/admin/program/qr-codes",
	program: "/api/admin/program/qr-program",
} satisfies Record<QrTarget, string>;

export function useQrSettingsForm(initial: ProgramQrSettings) {
	const queryClient = useQueryClient();
	const run = useMutationRun(() =>
		queryClient.invalidateQueries({
			queryKey: adminSettingQueryOptions("PROGRAM_QR").queryKey,
		}),
	);
	const target = useRef<QrTarget>("zip");

	const form = useAppForm({
		defaultValues: initial,
		validators: {
			onChange: programQrSettingsSchema,
			onSubmit: programQrSettingsSchema,
		},
		onSubmit: async ({ value }) => {
			const saved = await run(
				() => saveProgramQrSettingsFn({ data: value }),
				"Failed to generate QR codes",
			);
			if (saved !== null) window.location.assign(DOWNLOAD_URL[target.current]);
		},
	});

	const submitFor = (next: QrTarget) => {
		target.current = next;
		void form.handleSubmit();
	};

	return { form, submitFor };
}
