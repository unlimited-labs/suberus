// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bulkChangeStatusFn } from "@/features/submissions/api/admin-submissions";
import type { AdminSubmission } from "@/features/submissions/server/admin-submissions";
import type { AppTable } from "@/shared/ui/data-table/table-features";
import { SubmissionBulkActions } from "./submission-bulk-actions";

const { webMcp } = vi.hoisted(() => ({
	webMcp: { execute: (_: unknown): unknown => undefined },
}));
vi.mock("use-webmcp-tool", () => ({
	useWebMCP: (tool: typeof webMcp) => {
		webMcp.execute = tool.execute;
	},
}));
vi.mock("sonner", () => ({
	toast: { success: vi.fn(), warning: vi.fn() },
}));
vi.mock("@tanstack/react-query", async (original) => ({
	...(await original<typeof import("@tanstack/react-query")>()),
	useQuery: () => ({ data: [] }),
}));
vi.mock("@/features/reviews/api/reviewers", () => ({
	reviewerUsersQueryOptions: vi.fn(),
}));
vi.mock("@/features/submissions/api/admin-submissions", () => ({
	bulkAssignReviewerFn: vi.fn(),
	bulkChangeStatusFn: vi.fn(),
	bulkUpdateSubmissionTrackFn: vi.fn(),
}));

const onSuccess = vi.fn();
const resetRowSelection = vi.fn();
const setRowSelection = vi.fn();
const failedC = { submissionId: "C", message: '"C": Invalid transition' };

async function acceptThree(result: {
	updated: number;
	failures: { submissionId: string; message: string }[];
}) {
	vi.mocked(bulkChangeStatusFn).mockResolvedValueOnce(result);
	const rows = ["A", "B", "C"].map((id) => ({
		id: `row-${id}`,
		original: { id, title: id },
	}));
	// SAFETY: the component reads only these members of the table.
	const table = {
		getFilteredSelectedRowModel: () => ({ rows }),
		resetRowSelection,
		setRowSelection,
	} as unknown as AppTable<AdminSubmission>;
	render(
		<SubmissionBulkActions
			availableTracks={[]}
			onSuccess={onSuccess}
			table={table}
		/>,
	);
	act(() => {
		webMcp.execute({ action: "change_status", status: "ACCEPTED" });
	});
	fireEvent.click(await screen.findByRole("button", { name: "Save" }));
	await waitFor(() => expect(bulkChangeStatusFn).toHaveBeenCalledOnce());
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("a partly failed change says what went through, what did not, and refreshes", async () => {
	await acceptThree({ updated: 2, failures: [failedC] });

	expect(await screen.findByText('"C": Invalid transition')).toBeTruthy();
	expect(toast.warning).toHaveBeenCalledWith(
		"Updated 2 submission(s), failed 1",
	);
	expect(onSuccess).toHaveBeenCalledOnce();
	expect(resetRowSelection).not.toHaveBeenCalled();
	expect(setRowSelection).toHaveBeenCalledWith({ "row-C": true });
});

it("a change that failed for all neither claims success nor refreshes", async () => {
	await acceptThree({ updated: 0, failures: [failedC] });

	expect(await screen.findByText('"C": Invalid transition')).toBeTruthy();
	expect(toast.warning).not.toHaveBeenCalled();
	expect(toast.success).not.toHaveBeenCalled();
	expect(onSuccess).not.toHaveBeenCalled();
});

it("a full success clears the selection", async () => {
	await acceptThree({ updated: 3, failures: [] });

	await waitFor(() =>
		expect(toast.success).toHaveBeenCalledWith("Updated 3 submission(s)"),
	);
	expect(resetRowSelection).toHaveBeenCalledOnce();
	expect(onSuccess).toHaveBeenCalledOnce();
});
