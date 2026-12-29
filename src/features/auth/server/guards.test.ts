import { globSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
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

const serverFunctions = globSync("src/**/*.{ts,tsx}").flatMap((file) => {
	const source = readFileSync(file, "utf8");
	return [...source.matchAll(/const (\w+) = createServerFn\(/g)].map(
		({ index, 1: name }) => {
			const declaration = source.slice(index);
			return {
				name,
				file: file.replaceAll("\\", "/"),
				head: declaration.slice(0, declaration.indexOf(".handler(")),
			};
		},
	);
});

it("every other server function declares a middleware", () => {
	const unguarded = serverFunctions
		.filter(({ head }) => !head.includes(".middleware(["))
		.map(({ name }) => name);
	expect(unguarded.toSorted()).toEqual(PUBLIC.toSorted());
});

// Any signed-in user may call it: it splits the text they send and saves nothing.
const NOT_CONFIGURATION = ["splitBillingTextFn"];

it("whatever the admin-only settings screen saves, only an admin can save", () => {
	const page = readFileSync(
		"src/routes/_app/admin/_layout/settings/index.tsx",
		"utf8",
	);
	expect(page).toContain("middleware: [adminOnlyRouteMiddleware]");
	const folders = new Set(
		[...page.matchAll(/from "@\/(features\/[^"]+\/components\/[^"]+)"/g)].map(
			([, path]) =>
				globSync(`src/${path}/index.ts`).length > 0
					? `src/${path}`
					: `src/${dirname(path)}`,
		),
	);
	const screen = [...folders]
		.flatMap((folder) => globSync(`${folder}/**/*.{ts,tsx}`))
		.map((file) => readFileSync(file, "utf8"))
		.join("\n");
	const saves = serverFunctions.filter(
		({ name, head }) =>
			head.includes('"POST"') && new RegExp(`\\b${name}\\b`).test(screen),
	);

	expect(saves.map(({ name }) => name)).toEqual(
		expect.arrayContaining([
			"createRoomFn",
			"createSurveyQuestionFn",
			"createTrackFn",
			"updateConferenceSettingsFn",
			"updateEmailTemplateFn",
			"updateExtractionSettingsFn",
		]),
	);
	expect(
		saves
			.filter(
				({ head }) => !head.includes(".middleware([adminOnlyMiddleware])"),
			)
			.map(({ name }) => name),
	).toEqual(NOT_CONFIGURATION);
});

it("a participant reads nothing of the planner but favourites and whether it is published", () => {
	const open = serverFunctions
		.filter(
			({ file, head }) =>
				file.startsWith("src/features/planner/") &&
				head.includes('"GET"') &&
				head.includes(".middleware([authMiddleware])"),
		)
		.map(({ name }) => name);
	expect(open.toSorted()).toEqual([
		"getMyFavoriteSlotsFn",
		"getScheduleStateFn",
	]);
});
