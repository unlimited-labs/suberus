import { expect, it } from "vitest";
import { deletedTalksSummary } from "./deleted-talks-summary";

const talks = (submitted: number, invited: number) => [
	...Array.from({ length: submitted }, () => ({ invited: false })),
	...Array.from({ length: invited }, () => ({ invited: true })),
];

it("counts submitted and invited talks apart", () => {
	expect(deletedTalksSummary(talks(0, 0))).toBe("The session holds no talks.");
	expect(deletedTalksSummary(talks(1, 0))).toBe(
		"The session holds 1 talk. Attendees lose it from their favourites. 1 submitted talk will return to the unscheduled list.",
	);
	expect(deletedTalksSummary(talks(2, 1))).toBe(
		"The session holds 3 talks. Attendees lose them from their favourites. 2 submitted talks will return to the unscheduled list. 1 invited talk will be deleted for good.",
	);
	expect(deletedTalksSummary(talks(0, 2))).toBe(
		"The session holds 2 talks. Attendees lose them from their favourites. 2 invited talks will be deleted for good.",
	);
});
