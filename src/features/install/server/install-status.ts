import { env } from "@/env";
import {
	createCapabilityToken,
	INSTALL_LINK_TTL_MS,
	verifyCapabilityToken,
} from "@/shared/server/capability-token";
import { prisma } from "@/shared/server/db.server";

let cachedInstalled = false;

export async function isSystemInstalled(): Promise<boolean> {
	cachedInstalled ||=
		(await prisma.user.count({ where: { role: "ADMIN" }, take: 1 })) > 0;
	return cachedInstalled;
}

export function createInstallUrl(): string {
	const { token } = createCapabilityToken(
		"install",
		"admin",
		env.AUTH_SECRET,
		INSTALL_LINK_TTL_MS,
	);
	return `${env.APP_BASE_URL}/install?${new URLSearchParams({ token })}`;
}

export function isInstallTokenValid(token: string): boolean {
	return verifyCapabilityToken(token, "install", env.AUTH_SECRET).ok;
}
