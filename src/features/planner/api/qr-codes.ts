import { createServerFn } from "@tanstack/react-start";
import { adminOnlyMiddleware } from "@/features/auth/server/middleware";
import { programQrSettingsSchema } from "@/features/planner/validations";
import { setSetting } from "@/features/settings/server/settings";

export const saveProgramQrSettingsFn = createServerFn({ method: "POST" })
	.middleware([adminOnlyMiddleware])
	.validator(programQrSettingsSchema)
	.handler(async ({ data }) => {
		await setSetting("PROGRAM_QR", data);
	});
