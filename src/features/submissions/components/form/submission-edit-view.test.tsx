// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	DEFAULT_FULL_PAPER_CONFIG,
	DEFAULT_ORAL_PRESENTATION_CONFIG,
} from "@/features/settings/defaults";
import type { SubmissionTypeConfig } from "@/features/settings/types";
import {
	adminEditSubmissionFn,
	adminSubmitDraftFn,
} from "@/features/submissions/api/admin-submissions";
import {
	submitDraftFn,
	updateDraftSubmissionFn,
} from "@/features/submissions/api/submissions";
import { useUnsavedGuard } from "@/shared/hooks/use-unsaved-guard";
import type { CurrentFile } from "./current-file-card";
import {
	SubmissionEditView,
	type SubmissionEditMode,
} from "./submission-edit-view";

const { navigate, typeConfig } = vi.hoisted(() => ({
	navigate: vi.fn(),
	typeConfig: { contentFormat: "TEXT", allowedExtensions: ["pdf"] },
}));
vi.mock("@tanstack/react-router", () => ({
	Link: () => null,
	useNavigate: () => navigate,
}));
vi.mock("@/shared/hooks/use-unsaved-guard", () => ({
	useUnsavedGuard: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/shared/components/layout/page-header", () => ({
	PageHeader: () => null,
}));
vi.mock("@/shared/hooks/use-session", () => ({ useSession: () => ({}) }));
vi.mock("@/shared/server/affiliations-fn", () => ({
	createAffiliation: vi.fn(),
	getAffiliationById: vi.fn(),
	getAffiliations: vi.fn(async () => []),
}));
vi.mock("@/features/extraction/api/extraction", () => ({
	extractionSettingsQueryOptions: () => ({
		queryKey: ["extraction"],
		queryFn: () => ({ enabled: false }),
	}),
}));
vi.mock("@/features/settings/api/settings", () => ({
	activeSubmissionTypesQueryOptions: () => ({
		queryKey: ["types"],
		queryFn: () => [
			{
				type: "ABSTRACT",
				label: "Oral Presentation",
				config: typeConfig,
			},
		],
	}),
	submissionValidationQueryOptions: () => ({
		queryKey: ["validation"],
		queryFn: () => ({
			minTitleLength: 1,
			maxTitleLength: 200,
			minAbstractLength: 1,
			maxAbstractLength: 2000,
			minKeywords: 0,
			maxKeywords: 5,
			enableKeywords: false,
		}),
	}),
	submissionGuidelinesQueryOptions: () => ({
		queryKey: ["guidelines"],
		queryFn: () => "",
	}),
}));
vi.mock("@/features/submissions/api/admin-submissions", () => ({
	adminEditSubmissionFn: vi.fn(async () => ({ success: true })),
	adminSubmitDraftFn: vi.fn(async () => ({ success: true })),
}));
vi.mock("@/features/submissions/api/submissions", () => ({
	adminUploadSubmissionFile: vi.fn(),
	invalidateSubmissionCaches: vi.fn(),
	submitDraftFn: vi.fn(async () => ({ success: true })),
	updateDraftSubmissionFn: vi.fn(async () => ({ success: true })),
	uploadSubmissionFile: vi.fn(),
}));

const TRACK = "0b1f7a52-2c0e-4a63-9d5e-7b1d5a0c1f11";

function renderEdit(
	mode: SubmissionEditMode,
	isDraft: boolean,
	currentFile: CurrentFile | null = null,
	switchedOffType?: SubmissionTypeConfig,
) {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<SubmissionEditView
				availableTracks={[]}
				currentFile={currentFile}
				initialData={{
					type: switchedOffType ? "FULL_PAPER" : "ABSTRACT",
					title: "Dendrites",
					content: "Growth",
					acknowledgment: "",
					authors: [
						{
							firstName: "Pat",
							lastName: "Presenter",
							email: "pat@test.local",
							affiliationId: null,
							affiliationName: "AGH",
							isPresenter: true,
						},
					],
					keywords: ["alloys"],
					trackId: TRACK,
				}}
				isDraft={isDraft}
				mode={mode}
				submissionId="s1"
				typeConfig={
					switchedOffType ?? {
						...DEFAULT_ORAL_PRESENTATION_CONFIG,
						contentFormat: "TEXT",
					}
				}
				versionNumber={1}
			/>
		</QueryClientProvider>,
	);
}

const click = async (name: string) =>
	fireEvent.click(await screen.findByRole("button", { name }));

beforeEach(() => {
	vi.clearAllMocks();
	typeConfig.contentFormat = "TEXT";
	Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const saved = {
	submissionId: "s1",
	title: "Dendrites",
	keywords: ["alloys"],
	trackId: TRACK,
};

it("an author saves and submits a draft without losing any field", async () => {
	renderEdit("author", true);
	await click("Submit");

	await waitFor(() =>
		expect(navigate).toHaveBeenCalledWith({
			to: "/submissions/$id",
			params: { id: "s1" },
			ignoreBlocker: true,
		}),
	);
	expect(updateDraftSubmissionFn).toHaveBeenCalledWith({
		data: expect.objectContaining({ ...saved, isDraft: false }),
	});
	expect(submitDraftFn).toHaveBeenCalledOnce();
	expect(adminEditSubmissionFn).not.toHaveBeenCalled();
});

it("an admin edits a submitted work in place, without submitting it again", async () => {
	renderEdit("admin", false);
	await click("Submit");
	expect(screen.queryByRole("button", { name: "Save Draft" })).toBeNull();

	await waitFor(() =>
		expect(navigate).toHaveBeenCalledWith({
			to: "/admin/submissions/$id",
			params: { id: "s1" },
			ignoreBlocker: true,
		}),
	);
	expect(adminEditSubmissionFn).toHaveBeenCalledWith({
		data: expect.objectContaining({ ...saved, asDraft: false }),
	});
	expect(adminSubmitDraftFn).not.toHaveBeenCalled();
	expect(updateDraftSubmissionFn).not.toHaveBeenCalled();
});

it("tells the author when the connection drops while submitting", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	vi.mocked(submitDraftFn).mockRejectedValueOnce(new Error("fetch failed"));
	renderEdit("author", true);
	await click("Submit");

	await waitFor(() =>
		expect(toast.error).toHaveBeenCalledWith(
			"Something went wrong. Please try again.",
		),
	);
	expect(navigate).not.toHaveBeenCalled();
});

it("names the rule a refused save broke", async () => {
	vi.mocked(updateDraftSubmissionFn).mockResolvedValueOnce({
		success: false,
		error: "Validation failed",
		issues: [{ path: ["title"], message: "Title must be longer" }],
	});
	renderEdit("author", true);
	await click("Submit");

	await waitFor(() =>
		expect(toast.error).toHaveBeenCalledWith("Title must be longer"),
	);
	expect(submitDraftFn).not.toHaveBeenCalled();
});

it("says a file is missing and brings that field into view", async () => {
	typeConfig.contentFormat = "FILE";
	renderEdit("author", true);
	await screen.findByRole("button", { name: "Submit" });
	expect(screen.queryByText("A file is required")).toBeNull();
	await click("Submit");

	expect(await screen.findByText("A file is required")).toBeTruthy();
	await waitFor(() =>
		expect(Element.prototype.scrollIntoView).toHaveBeenCalled(),
	);
	expect(updateDraftSubmissionFn).not.toHaveBeenCalled();
});

it("names the current file and does not ask for it again", async () => {
	typeConfig.contentFormat = "FILE";
	renderEdit("author", true, { id: "f1", originalName: "Presenter_P.pdf" });

	expect(await screen.findByText("Presenter_P.pdf")).toBeTruthy();
	await click("Submit");
	await waitFor(() => expect(submitDraftFn).toHaveBeenCalledOnce());
});

it.each<[string, SubmissionTypeConfig["contentFormat"], CurrentFile | null]>([
	["written", "TEXT", null],
	["uploaded", "FILE", { id: "f1", originalName: "Presenter_P.pdf" }],
])(
	"an admin edits a %s work whose type was switched off",
	async (_, contentFormat, currentFile) => {
		typeConfig.contentFormat = contentFormat === "TEXT" ? "FILE" : "TEXT";
		renderEdit("admin", false, currentFile, {
			...DEFAULT_FULL_PAPER_CONFIG,
			isActive: false,
			contentFormat,
		});
		await click("Submit");

		await waitFor(() =>
			expect(adminEditSubmissionFn).toHaveBeenCalledWith({
				data: expect.objectContaining({ type: "FULL_PAPER", contentFormat }),
			}),
		);
	},
);

it("lets an author submit a draft of a type that was switched off", async () => {
	typeConfig.contentFormat = "FILE";
	renderEdit("author", true, null, {
		...DEFAULT_FULL_PAPER_CONFIG,
		isActive: false,
		contentFormat: "TEXT",
	});
	await click("Submit");

	await waitFor(() =>
		expect(submitDraftFn).toHaveBeenCalledWith({
			data: { submissionId: "s1" },
		}),
	);
});

it("asks before leaving only once something was changed", async () => {
	const asks = () => vi.mocked(useUnsavedGuard).mock.lastCall?.[0]();
	renderEdit("author", true);
	const title = await screen.findByDisplayValue("Dendrites");
	expect(asks()).toBe(false);

	fireEvent.change(title, { target: { value: "Dendrites in melts" } });
	expect(asks()).toBe(true);
});
