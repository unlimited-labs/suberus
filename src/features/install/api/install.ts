import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { performInstall } from "@/features/install/server/install";
import {
	isInstallTokenValid,
	isSystemInstalled,
} from "@/features/install/server/install-status";
import { installRequestSchema } from "@/features/install/validations";

export const checkInstallStatusFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const installed = await isSystemInstalled();
		return { installed };
	},
);

export const checkInstallLinkFn = createServerFn({ method: "GET" })
	.validator(z.object({ token: z.string() }))
	.handler(async ({ data }) => ({ valid: isInstallTokenValid(data.token) }));

export const performInstallFn = createServerFn({ method: "POST" })
	.validator(installRequestSchema)
	.handler(async ({ data }) => {
		await performInstall(data);
		return { success: true };
	});
