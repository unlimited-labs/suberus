import { setTimeout as sleep } from "node:timers/promises";
import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/features/auth/server/auth.server";
import { syncDesktopClientScopes } from "@/features/mcp/server/connection";

// Issuing a reset token takes longer than finding no account; the floor hides that.
const RESET_ANSWER_MS = 500;

export const Route = createFileRoute("/api/auth/$")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const url = new URL(request.url);
				if (url.pathname.endsWith("/oauth2/authorize")) {
					const clientId = url.searchParams.get("client_id");
					if (clientId) await syncDesktopClientScopes(clientId);
				}
				return await auth.handler(request);
			},
			POST: async ({ request }) => {
				const resetsPassword = new URL(request.url).pathname.endsWith(
					"/request-password-reset",
				);
				const [response] = await Promise.all([
					auth.handler(request),
					resetsPassword && sleep(RESET_ANSWER_MS),
				]);
				return response;
			},
		},
	},
});
