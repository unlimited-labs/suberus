// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { beforeEach, expect, it, vi } from "vitest";
import {
	submitReviewFn,
	uploadReviewAttachmentFn,
} from "@/features/reviews/api";
import type { ReviewFormData } from "@/features/reviews/validations";
import { useSubmitReview } from "./use-submit-review";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/features/reviews/api", () => ({
	assignmentForReviewQueryOptions: () => ({ queryKey: ["assignment"] }),
	submitReviewFn: vi.fn(),
	uploadReviewAttachmentFn: vi.fn(),
}));
vi.mock("@/features/reviews/api/assignments", () => ({
	myAssignmentsQueryOptions: () => ({ queryKey: ["mine"] }),
}));

const review: ReviewFormData = {
	decision: "REJECT",
	scores: {},
	confidenceLevel: 2,
	comments: "Long text",
	privateNotes: "",
};
const file = new File(["notes"], "notes.pdf");
const onSubmitted = vi.fn(async () => {});
const queryClient = new QueryClient();
const invalidate = vi.spyOn(queryClient, "invalidateQueries");

function submit() {
	const { result } = renderHook(
		() =>
			useSubmitReview({
				assignmentId: "a1",
				enableConfidenceLevel: true,
				onSubmitted,
			}),
		{
			wrapper: ({ children }: { children: ReactNode }) => (
				<QueryClientProvider client={queryClient}>
					{children}
				</QueryClientProvider>
			),
		},
	);
	return result.current.submit(review, file);
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(submitReviewFn).mockResolvedValue({
		success: true,
		reviewId: "r1",
	});
	vi.mocked(uploadReviewAttachmentFn).mockResolvedValue({ success: true });
});

it("tells the reviewer when the request itself fails", async () => {
	vi.mocked(submitReviewFn).mockRejectedValue(new Error("Network down"));

	await submit();

	expect(toast.error).toHaveBeenCalledWith(
		expect.stringContaining("Failed to submit review"),
		{ description: "Network down" },
	);
	expect(invalidate).toHaveBeenCalledWith({ queryKey: ["assignment"] });
	expect(uploadReviewAttachmentFn).not.toHaveBeenCalled();
	expect(onSubmitted).not.toHaveBeenCalled();
});

it.each([
	["refused", () => Promise.resolve({ success: false, error: "Bad file" })],
	["interrupted", () => Promise.reject(new Error("Bad file"))],
])("reports a missing file when its upload is %s", async (_, upload) => {
	vi.mocked(uploadReviewAttachmentFn).mockImplementation(upload);

	await submit();

	expect(toast.error).toHaveBeenCalledWith(
		expect.stringContaining("Review submitted"),
		{ description: "Bad file" },
	);
	expect(onSubmitted).toHaveBeenCalledWith({ fileMissing: true });
});

it("finishes quietly when both the review and the file are saved", async () => {
	await submit();

	expect(toast.error).not.toHaveBeenCalled();
	expect(onSubmitted).toHaveBeenCalledWith({ fileMissing: false });
});
