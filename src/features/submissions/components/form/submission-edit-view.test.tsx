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
	adminEditSubmissionFn,
	adminSubmitDraftFn,
} from "@/features/submissions/api/admin-submissions";
import {
	submitDraftFn,
	updateDraftSubmissionFn,
} from "@/features/submissions/api/submissions";
import {
	SubmissionEditView,
	type SubmissionEditMode,
} from "./submission-edit-view";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({
	Link: () => null,
	useNavigate: () => navigate,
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
				config: { contentFormat: "TEXT", allowedExtensions: [] },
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
	submissionKeys: { all: ["submissions"] },
}));
vi.mock("@/features/submissions/api/submissions", () => ({
	adminUploadSubmissionFile: vi.fn(),
	invalidateSubmissionCaches: vi.fn(),
	submitDraftFn: vi.fn(async () => ({ success: true })),
	updateDraftSubmissionFn: vi.fn(async () => ({ success: true })),
	uploadSubmissionFile: vi.fn(),
}));

const TRACK = "0b1f7a52-2c0e-4a63-9d5e-7b1d5a0c1f11";

function renderEdit(mode: SubmissionEditMode, isDraft: boolean) {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<SubmissionEditView
				availableTracks={[]}
				hasExistingFile={false}
				initialData={{
					type: "ABSTRACT",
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
				versionNumber={1}
			/>
		</QueryClientProvider>,
	);
}

const click = async (name: string) =>
	fireEvent.click(await screen.findByRole("button", { name }));

beforeEach(() => vi.clearAllMocks());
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
