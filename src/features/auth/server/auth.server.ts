import { randomUUID } from "node:crypto";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import {
	APIError,
	createAuthMiddleware,
	getSessionFromCtx,
	isAPIError,
} from "better-auth/api";
import { verifyJWT } from "better-auth/crypto";
import { jwt, lastLoginMethod } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { z } from "zod";
import { env } from "@/env";
import { logActivity } from "@/features/activity-log/server/activity-log";
import { activityDetail } from "@/features/activity-log/types";
import { recordMcpClientActivity } from "@/features/auth/server/cimd-audit";
import {
	mcpClientChangedFields,
	mcpClientRegisteredDetail,
	mcpClientUpdatedDetail,
} from "@/features/auth/server/cimd-audit-rules";
import {
	containsAccountData,
	isLeakedPassword,
} from "@/features/auth/server/password-policy";
import {
	registrationSchema,
	requireValidRegistration,
	saveRegistrationAnswers,
	termsAcceptedAt,
} from "@/features/auth/server/registration-gate";
import { revokeUserAccess } from "@/features/auth/server/revoke-access";
import { sendSecurityNotice } from "@/features/auth/server/security-notice";
import {
	clearSignInAttempts,
	limitSignIn,
} from "@/features/auth/server/sign-in-attempts";
import { participantBillingWrite } from "@/features/settings/billing-details-rules";
import { getSetting } from "@/features/settings/server/settings";
import { checkVatIdInBackground } from "@/features/settings/server/vat-id-check";
import { UserRole } from "@/generated/prisma/client";
import { logger } from "@/logger.ts";
import { MCP_SCOPES } from "@/shared/lib/mcp-scopes";
import {
	BILLING_COLUMNS_IN_FORM,
	contactInfoSchema,
} from "@/shared/lib/validations/user";
import { prisma } from "@/shared/server/db.server";
import { sendEmail } from "@/shared/server/email";
import { linkCoAuthorsByEmail } from "@/shared/server/link-coauthors";
import {
	clientIpOptions,
	clientKey,
	rateLimitsEnabled,
} from "@/shared/server/rate-limit";

import "dotenv/config";

// mcp() wraps oauthProvider — never add a second one; cimd() replaces DCR.
export const MCP_RESOURCE = `${env.APP_BASE_URL}/api/mcp`;
export const MCP_RESOURCE_NAME = "Suberus MCP";

/** better-auth types hook payloads as the base user; the additionalFields declared
 * below are present at runtime but absent from that type. */
const billingColumnsSchema = contactInfoSchema
	.pick({ billingText: true, ...BILLING_COLUMNS_IN_FORM })
	.partial();

type AuthUserExtras = z.infer<typeof billingColumnsSchema> & {
	firstName?: string;
	affiliationId?: string;
	needInvoice?: boolean;
	country?: string;
};

const privateInputString = {
	type: "string",
	required: false,
	input: true,
	returned: false,
} as const;

function authUserExtras<T extends { email: string }>(
	user: T,
): T & AuthUserExtras {
	// SAFETY: every key is declared in `user.additionalFields` on the config below.
	return user as T & AuthUserExtras;
}

const verificationQuerySchema = z.object({ token: z.string() });

type AuthHookContext = Parameters<typeof getSessionFromCtx>[0];

/** The mailed link proves who reads the mailbox, not who registered the account,
 * so it only counts when opened in a session of that account. */
async function requireAccountSession(ctx: AuthHookContext): Promise<void> {
	if (ctx.path !== "/verify-email") return;
	const query = verificationQuerySchema.safeParse(ctx.query);
	if (!query.success) return;
	const { token } = query.data;
	const payload = await verifyJWT<{ userId?: string }>(
		token,
		ctx.context.secret,
	);
	// The endpoint itself reports invalid and expired tokens.
	if (!payload) return;

	const session = await getSessionFromCtx(ctx);
	if (!session) {
		throw ctx.redirect(
			`${env.APP_BASE_URL}/login?${new URLSearchParams({ verifyToken: token })}`,
		);
	}
	if (session.user.id !== payload.userId) {
		throw ctx.redirect(
			`${env.APP_BASE_URL}/error?${new URLSearchParams({
				error: "WRONG_ACCOUNT",
				error_description:
					"This confirmation link belongs to a different account. Sign out and open the link again.",
			})}`,
		);
	}
}

const signUpBodySchema = z.object({
	password: z.string(),
	email: z.string(),
	name: z.string().optional(),
});
const newPasswordBodySchema = z.object({
	newPassword: z.string(),
	token: z.string().optional(),
});

const signInBodySchema = z.object({ email: z.string().max(320) });

function signInEmail(ctx: AuthHookContext): string | undefined {
	if (ctx.path !== "/sign-in/email") return undefined;
	return signInBodySchema.safeParse(ctx.body).data?.email;
}

type PasswordOwner = { email: string; name?: string };

async function resetTokenOwner(
	ctx: AuthHookContext,
	token: string | undefined,
): Promise<PasswordOwner | null> {
	if (!token) return null;
	const { internalAdapter } = ctx.context;
	const verification = await internalAdapter.findVerificationValue(
		`reset-password:${token}`,
	);
	return verification ? internalAdapter.findUserById(verification.value) : null;
}

/** Null for other endpoints and for malformed bodies, which the endpoint reports. */
async function passwordBeingSet(
	ctx: AuthHookContext,
): Promise<{ password: string; owner: PasswordOwner | null } | null> {
	if (ctx.path === "/sign-up/email") {
		const { data } = signUpBodySchema.safeParse(ctx.body);
		return data ? { password: data.password, owner: data } : null;
	}
	if (ctx.path !== "/change-password" && ctx.path !== "/reset-password") {
		return null;
	}
	const { data } = newPasswordBodySchema.safeParse(ctx.body);
	if (!data) return null;
	const owner =
		ctx.path === "/change-password"
			? ((await getSessionFromCtx(ctx))?.user ?? null)
			: await resetTokenOwner(ctx, data.token || ctx.query?.token);
	return { password: data.newPassword, owner };
}

/** No request means our own server code: the installer, seeds. */
function isSelfRegistration(
	ctx: Pick<AuthHookContext, "path" | "request">,
): boolean {
	return ctx.path === "/sign-up/email" && ctx.request !== undefined;
}

async function requireRegistrationRules(ctx: AuthHookContext): Promise<void> {
	if (!isSelfRegistration(ctx)) return;
	const { data, error } = registrationSchema.safeParse(ctx.body);
	if (error) {
		const [issue] = error.issues;
		throw new APIError("BAD_REQUEST", {
			code: "REGISTRATION_INCOMPLETE",
			message: `${issue.path.join(".")}: ${issue.message}`,
		});
	}
	await requireValidRegistration(data);
}

async function requireStrongPassword(ctx: AuthHookContext): Promise<void> {
	const change = await passwordBeingSet(ctx);
	if (!change) return;
	const { password, owner } = change;
	if (
		owner &&
		containsAccountData(password, { email: owner.email, lastName: owner.name })
	) {
		throw new APIError("BAD_REQUEST", {
			code: "PASSWORD_CONTAINS_ACCOUNT_DATA",
			message: "Password must not contain your e-mail address or last name",
		});
	}
	// E2E must not depend on an external service.
	if (!env.E2E && (await isLeakedPassword(password))) {
		throw new APIError("BAD_REQUEST", {
			code: "PASSWORD_COMPROMISED",
			message:
				"This password is commonly used or has appeared in a data breach. Please choose a different one.",
		});
	}
}

const SECURITY_CHANGES = new Map([
	[
		"/change-email",
		"A change of the account's e-mail address was requested. It takes effect once the new address is confirmed.",
	],
	["/change-password", "The password was changed."],
	["/passkey/verify-registration", "A passkey was added."],
	["/passkey/delete-passkey", "A passkey was removed."],
]);

async function noticeSecurityChange(ctx: AuthHookContext): Promise<void> {
	const change = SECURITY_CHANGES.get(ctx.path);
	if (!change) return;
	const session = await getSessionFromCtx(ctx);
	if (session) sendSecurityNotice(authUserExtras(session.user), change);
}

/**
 * Whoever knew the old password may have connected an assistant with it. On an
 * account that was never verified they may also have planted a passkey.
 */
async function dropAccessGrantedBefore(user: {
	id: string;
	emailVerified: boolean;
}): Promise<void> {
	await prisma.$transaction(async (tx) => {
		await revokeUserAccess(tx, user.id);
		if (!user.emailVerified) {
			await tx.passkey.deleteMany({ where: { userId: user.id } });
		}
	});
}

async function recordVerifiedEmail(user: {
	id: string;
	email: string;
	emailVerified: boolean;
}): Promise<void> {
	if (!user.emailVerified) return;
	await linkCoAuthorsByEmail(user.email, user.id);
	const alreadyLogged = await prisma.activityLog.findFirst({
		where: { userId: user.id, type: "USER_EMAIL_VERIFIED" },
	});
	if (!alreadyLogged) {
		await logActivity({ type: "USER_EMAIL_VERIFIED", userId: user.id });
	}
}

const mcpPlugins = env.MCP_ENABLED
	? [
			jwt(),
			mcp({
				loginPage: "/login",
				consentPage: "/consent",
				resource: MCP_RESOURCE,
				scopes: [...MCP_SCOPES],
				// claude.ai declares jwt-bearer and registration rejects grants outside
				// this list; the token endpoint has no handler, so it stays unsupported.
				grantTypes: [
					"authorization_code",
					"refresh_token",
					"client_credentials",
					"urn:ietf:params:oauth:grant-type:jwt-bearer",
				],
				// Declared in full: a bare identifier seeds `allowedScopes: null`, which
				// Prisma stores as [] — denying every scope.
				resources: [
					{
						identifier: MCP_RESOURCE,
						name: MCP_RESOURCE_NAME,
						allowedScopes: [...MCP_SCOPES],
					},
				],
				// insertOnly (the default) freezes allowedScopes at first boot, so a new
				// scope would never reach the resource that intersects against it.
				resourceSeedMode: "merge",
				// Unset means any signed-in account may manage clients and resources over
				// HTTP. Ours come from CIMD and connection.ts, which don't pass this check.
				clientPrivileges: () => false,
				resourcePrivileges: () => false,
			}),
			cimd({
				fetchClientMetadataResource,
				metadataProfile: "mcp-2026-07-28",
				// Only hook that sees an attempt before rejection; the API error carries
				// the reason but never the client_id.
				isMetadataDocumentUrlAllowed: (clientIdUrl) => {
					logger.info(`[mcp] CIMD registration attempt: ${clientIdUrl}`);
					return (
						env.MCP_CIMD_ALLOWED_ORIGINS.length === 0 ||
						env.MCP_CIMD_ALLOWED_ORIGINS.includes(new URL(clientIdUrl).origin)
					);
				},
				onClientCreated: async ({ client, clientMetadataDocument }) => {
					logger.info(
						`[mcp] CIMD client registered: ${client.clientId} (${clientMetadataDocument.client_name ?? "unnamed"})`,
					);
					await recordMcpClientActivity({
						type: "MCP_CLIENT_REGISTERED",
						detail: mcpClientRegisteredDetail(client, clientMetadataDocument),
					});
				},
				onClientRefreshed: async ({
					client,
					previousClient,
					clientMetadataDocument,
				}) => {
					const changedFields = mcpClientChangedFields(previousClient, client);
					if (changedFields.length === 0) return;
					logger.info(
						`[mcp] CIMD client metadata changed: ${client.clientId} (${changedFields.join(", ")})`,
					);
					await recordMcpClientActivity({
						type: "MCP_CLIENT_UPDATED",
						detail: mcpClientUpdatedDetail(
							client,
							clientMetadataDocument,
							changedFields,
						),
					});
				},
			}),
		]
	: [];

export const auth = betterAuth({
	baseURL: env.APP_BASE_URL,
	secret: env.AUTH_SECRET,
	// HTTP only: our server fns call these with the checks the raw endpoints lack
	// (Billing details rules, current password, activity log).
	disabledPaths: ["/update-user", "/change-email", "/change-password"],
	trustedOrigins:
		env.NODE_ENV === "development"
			? [
					"http://localhost:3001",
					"http://localhost:3031",
					"http://localhost:3032",
					"http://localhost:3033",
				]
			: [],
	database: prismaAdapter(prisma, {
		provider: "postgresql",
	}),
	plugins: [
		// rpName is only a label (shown in the OS passkey prompt); credential isolation
		// is by rpID = the instance's domain, so a shared name never collides across tenants.
		passkey({
			rpID: new URL(env.APP_BASE_URL).hostname,
			rpName: "Suberus",
			origin: new URL(env.APP_BASE_URL).origin,
			authenticatorSelection: {
				// Allow any authenticator, but require a discoverable credential +
				// user-verification gesture so mobile biometrics give usernameless login.
				residentKey: "required",
				userVerification: "required",
			},
		}),
		// Cookie-only (no storeInDatabase) so the login page can promote the passkey
		// button for returning users without a schema change.
		lastLoginMethod(),
		...mcpPlugins,
		// Must stay last: cookies set by plugins registered after it are dropped.
		tanstackStartCookies(),
	],
	advanced: {
		database: {
			generateId: () => randomUUID(),
		},
		ipAddress: clientIpOptions,
		// Awaited mail would make the answer slower for addresses that have an account.
		backgroundTasks: {
			handler: (task) => {
				void task;
			},
		},
	},
	// Explicit throttling of auth endpoints (login, reset, sign-up). Since email
	// verification is a soft block, login is the brute-force surface — don't rely
	// on framework defaults silently changing.
	rateLimit: {
		enabled: rateLimitsEnabled,
		window: 60,
		max: 20,
	},
	hooks: {
		before: createAuthMiddleware(async (ctx) => {
			const email = signInEmail(ctx);
			if (email) await limitSignIn(email, clientKey(ctx.request));
			await requireAccountSession(ctx);
			await requireRegistrationRules(ctx);
			await requireStrongPassword(ctx);
		}),
		after: createAuthMiddleware(async (ctx) => {
			if (isAPIError(ctx.context.returned)) return;
			const email = signInEmail(ctx);
			if (email) clearSignInAttempts(email);
			await noticeSecurityChange(ctx);
		}),
	},
	emailAndPassword: {
		enabled: true,
		requireEmailVerification: false, // Soft-block: users can login, but app restricts actions
		minPasswordLength: 10,
		revokeSessionsOnPasswordReset: true,
		onPasswordReset: async ({ user }) => {
			clearSignInAttempts(user.email);
			await dropAccessGrantedBefore(user);
			sendSecurityNotice(
				authUserExtras(user),
				"The password was set using a link sent by e-mail.",
			);
		},
		sendResetPassword: async ({ user, url }) => {
			const extUser = authUserExtras(user);
			await sendEmail("PASSWORD_RESET", user.email, {
				firstName: extUser.firstName ?? user.email,
				resetUrl: url,
				conferenceName: await getSetting("CONFERENCE_NAME"),
			});
		},
	},
	emailVerification: {
		// Self-registration starts from a link sent to the address.
		sendOnSignUp: false,
		autoSignInAfterVerification: true,
		callbackURL: "/?verified=true",
		expiresIn: 24 * 60 * 60,
		sendVerificationEmail: async ({ user, url }) => {
			const extUser = authUserExtras(user);
			await sendEmail("EMAIL_VERIFICATION", user.email, {
				firstName: extUser.firstName ?? user.email,
				verificationUrl: url,
				conferenceName: await getSetting("CONFERENCE_NAME"),
			});
		},
	},
	user: {
		modelName: "user",
		changeEmail: {
			enabled: true,
		},
		fields: {
			name: "lastName",
			email: "email",
		},
		additionalFields: {
			firstName: {
				type: "string",
				required: false,
				input: true,
			},
			// returned: false — these are write-only via the auth API (registration
			// + admin edit); the app reads them from the DB (profile slice queries),
			// so they don't need to bloat every get-session response.
			title: {
				type: "string",
				required: false,
				input: true,
				returned: false,
			},
			affiliationId: {
				type: "string",
				required: false,
				input: true,
			},
			billingText: privateInputString,
			billingOrganization: privateInputString,
			billingStreet: privateInputString,
			billingPostalCode: privateInputString,
			billingCity: privateInputString,
			vatId: privateInputString,
			country: privateInputString,
			needInvoice: {
				type: "boolean",
				required: false,
				input: true,
				returned: false,
			},
			contactConsent: {
				type: "boolean",
				required: false,
				input: true,
				returned: false,
			},
			tosAcceptedAt: {
				type: "date",
				required: false,
				input: false,
				returned: false,
			},
			role: {
				// SAFETY: Object.keys over a generated enum returns exactly its member names.
				type: Object.keys(UserRole) as (keyof typeof UserRole)[],
				required: false,
				defaultValue: UserRole.AUTHOR,
				input: false,
			},
		},
	},
	onAPIError: {
		errorURL: `${env.APP_BASE_URL}/error`,
		onError: (error, _ctx) => {
			logger.error("[auth] API error:", error);
		},
	},
	session: {
		modelName: "session",
		expiresIn: 60 * 60 * 24 * 7,
		updateAge: 60 * 60 * 24,
		// Adding a passkey in an older session asks for the password again.
		freshAge: 60 * 10,
	},
	account: {
		modelName: "account",
	},
	databaseHooks: {
		session: {
			create: {
				before: async (session) => {
					const user = await prisma.user.findUnique({
						where: { id: session.userId },
						select: { isActive: true },
					});
					if (user && !user.isActive) {
						throw new APIError("FORBIDDEN", {
							message:
								"This account has been deactivated. Contact the organizers.",
						});
					}
				},
				after: async (session) => {
					await prisma.user.update({
						where: { id: session.userId },
						data: { lastLoginAt: new Date() },
					});
				},
			},
		},
		user: {
			create: {
				before: async (user, ctx) => {
					const config = await getSetting("BILLING_DETAILS");
					const { data: registration } = registrationSchema.safeParse(
						ctx?.body,
					);
					const extUser = authUserExtras(user);
					const lengths = billingColumnsSchema.safeParse(extUser);
					if (!lengths.success) {
						throw new APIError("BAD_REQUEST", {
							message: lengths.error.issues[0].message,
						});
					}
					const billing = participantBillingWrite(extUser, config);
					if ("error" in billing) {
						throw new APIError("BAD_REQUEST", { message: billing.error });
					}
					return {
						data: {
							...user,
							// requireRegistrationRules has checked the mailed token.
							emailVerified:
								user.emailVerified || (ctx !== null && isSelfRegistration(ctx)),
							needInvoice: billing.needInvoice,
							vatId: billing.vatId || undefined,
							tosAcceptedAt:
								registration && (await termsAcceptedAt(registration)),
						},
					};
				},
				after: async (user, ctx) => {
					const { data: registration } = registrationSchema.safeParse(
						ctx?.body,
					);
					if (registration) {
						// The account already exists here; failing would only hide that.
						await saveRegistrationAnswers(user.id, registration).catch(
							(error) =>
								logger.error("[auth] survey answers not saved:", error),
						);
					}
					await logActivity({
						type: "USER_REGISTERED",
						userId: user.id,
						detail: activityDetail("USER_REGISTERED", { email: user.email }),
					});
					await recordVerifiedEmail(user);
					const extUser = authUserExtras(user);
					checkVatIdInBackground(extUser.vatId);
					void sendEmail("ACCOUNT_CREATED", user.email, {
						firstName: extUser.firstName ?? user.email,
						conferenceName: await getSetting("CONFERENCE_NAME"),
					});
					const contactEmail = await getSetting("CONTACT_EMAIL");
					if (contactEmail) {
						let affiliationName = "";
						if (extUser.affiliationId) {
							const affiliation = await prisma.affiliation.findUnique({
								where: { id: extUser.affiliationId },
								select: { name: true },
							});
							affiliationName = affiliation?.name ?? "";
						}
						void sendEmail("NEW_REGISTRATION_NOTIFY", contactEmail, {
							firstName: extUser.firstName ?? "",
							lastName: user.name ?? "",
							affiliation: affiliationName,
						});
					}
				},
			},
			update: {
				after: async (user) => {
					await recordVerifiedEmail(user);
				},
			},
		},
	},
});
