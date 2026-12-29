import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { registerEmailSchema } from "@/features/auth/register-validations";
import { checkEmailAvailable } from "@/features/auth/server/auth";
import { adminMiddleware } from "@/features/auth/server/middleware";
import {
	emailFromToken,
	requestRegistrationLink,
} from "@/features/auth/server/registration-link";
import { allowRequest, allowRequestFor } from "@/shared/server/rate-limit";

export const checkEmailAvailableFn = createServerFn({ method: "GET" })
	.middleware([adminMiddleware])
	.validator(z.object({ email: z.string() }))
	.handler(({ data }) => checkEmailAvailable(data.email));

export const requestRegistrationLinkFn = createServerFn({ method: "POST" })
	.validator(registerEmailSchema)
	.handler(async ({ data }) => {
		const window = 15 * 60_000;
		const address = data.email.trim().toLowerCase();
		if (
			!allowRequest("registration-link", 20, window) ||
			!allowRequestFor(`registration-link-to:${address}`, 3, window)
		) {
			throw new Error(
				"Too many requests. Check your inbox and spam folder, or try again in 15 minutes.",
			);
		}
		await requestRegistrationLink(address);
		return { success: true };
	});

export const getConfirmedEmailFn = createServerFn({ method: "GET" })
	.validator(z.object({ emailToken: z.string().max(2000) }))
	.handler(({ data }) => emailFromToken(data.emailToken));
