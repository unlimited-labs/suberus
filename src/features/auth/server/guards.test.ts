import { globSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
vi.mock("@/features/auth/server/auth.server", () => ({
	auth: { api: { getSession } },
}));
vi.mock("@tanstack/react-start/server", () => ({
	getRequestHeaders: () => new Headers(),
}));

const { adminMiddleware, adminOnlyMiddleware, authMiddleware } =
	await import("./middleware");

type Middleware = typeof authMiddleware;

async function statusFor(middleware: Middleware, role: string | null) {
	getSession.mockResolvedValue(role && { user: { id: "u1", role } });
	try {
		// SAFETY: the guards read nothing but `next` from the server-fn arguments.
		await middleware.options.server?.({ next: () => ({}) } as never);
		return 200;
	} catch (error) {
		return error instanceof Response ? error.status : error;
	}
}

describe("server function guards", () => {
	it.each([
		[null, 401, 401, 401],
		["AUTHOR", 200, 403, 403],
		["REVIEWER", 200, 403, 403],
		["EXHIBITOR", 200, 403, 403],
		["EDITOR", 200, 200, 403],
		["ADMIN", 200, 200, 200],
	])("%s", async (role, auth, admin, adminOnly) => {
		expect(await statusFor(authMiddleware, role)).toBe(auth);
		// SAFETY: same shape, a different name in the middleware's type.
		expect(await statusFor(adminMiddleware as Middleware, role)).toBe(admin);
		expect(await statusFor(adminOnlyMiddleware as Middleware, role)).toBe(
			adminOnly,
		);
	});
});

// Reachable without signing in, on purpose. Anything else needs a guard.
const PUBLIC = [
	"checkInstallLinkFn",
	"checkInstallStatusFn",
	"checkVatIdFn",
	"createAffiliation",
	"billingTextSplitAvailableFn",
	"exhibitorSignupAvailableFn",
	"getAffiliationById",
	"getAffiliations",
	"getAppBrandingFn",
	"getAuthPageBrandingFn",
	"getBillingDetailsConfigFn",
	"getConfirmedEmailFn",
	"getOgMetadataFn",
	"getPresentationDetailFn",
	"getPrimaryColorFn",
	"getPublicConferenceInfoFn",
	"getPublicParticipantsFn",
	"getPublicProgramFn",
	"getRegistrationStatusFn",
	"getSurveyQuestionsForRegistrationFn",
	"getThemeFn",
	"getTosContentForRegistrationFn",
	"performInstallFn",
	"requestRegistrationLinkFn",
	"setThemeFn",
	"validateInvitationTokenFn",
	"verifyDocumentFn",
];

it("every other server function declares a middleware", () => {
	const unguarded = globSync("src/**/*.{ts,tsx}").flatMap((file) => {
		const source = readFileSync(file, "utf8");
		return [...source.matchAll(/const (\w+) = createServerFn\(/g)]
			.filter(({ index }) => {
				const declaration = source.slice(index);
				const head = declaration.slice(0, declaration.indexOf(".handler("));
				return !head.includes(".middleware([");
			})
			.map(([, name]) => name);
	});
	expect(unguarded.toSorted()).toEqual(PUBLIC.toSorted());
});
