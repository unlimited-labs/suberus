// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PublishIssuesPanel } from "./publish-issues-panel";

afterEach(cleanup);

const props = {
	isDraftPublished: false,
	issues: undefined,
	issuesFailed: false,
	issuesLoading: false,
	onRetry: vi.fn(),
	onSelectIssue: vi.fn(),
};

it("does not call the program clean when the check failed", () => {
	const view = render(<PublishIssuesPanel {...props} issuesFailed />);
	expect(view.queryByText(/No issues found/)).toBeNull();
	fireEvent.click(view.getByRole("button", { name: "Try again" }));
	expect(props.onRetry).toHaveBeenCalledOnce();
});

it("says so when the check found nothing", () => {
	const view = render(<PublishIssuesPanel {...props} issues={[]} />);
	expect(view.getByText(/No issues found/)).toBeTruthy();
});
