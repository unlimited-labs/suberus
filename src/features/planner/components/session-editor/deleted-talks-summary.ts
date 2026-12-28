const talks = (n: number, kind = "") =>
	`${n} ${kind}${n === 1 ? "talk" : "talks"}`;

export function deletedTalksSummary(
	presentations: Array<{ invited: boolean }>,
): string {
	const total = presentations.length;
	if (total === 0) return "The session holds no talks.";
	const invited = presentations.filter((p) => p.invited).length;
	return [
		`The session holds ${talks(total)}. Attendees lose ${total === 1 ? "it" : "them"} from their favourites.`,
		total > invited &&
			`${talks(total - invited, "submitted ")} will return to the unscheduled list.`,
		invited > 0 && `${talks(invited, "invited ")} will be deleted for good.`,
	]
		.filter(Boolean)
		.join(" ");
}
