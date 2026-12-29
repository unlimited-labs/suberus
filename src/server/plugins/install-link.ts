import { definePlugin } from "nitro";
import {
	createInstallUrl,
	isSystemInstalled,
} from "@/features/install/server/install-status";
import { logger } from "@/logger";

async function logInstallLink(): Promise<void> {
	if (await isSystemInstalled()) return;
	logger.warn(
		`[install] No administrator yet. Finish the setup within 24 hours (a restart prints a new link): ${createInstallUrl()}`,
	);
}

export default definePlugin(() => {
	logInstallLink().catch((err) =>
		logger.error("[install] could not check for an administrator:", err),
	);
});
