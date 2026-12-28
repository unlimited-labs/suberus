interface PersonNames {
	firstName?: string | null;
	lastName?: string | null;
}

const nameParts = (person: PersonNames | null | undefined) =>
	[person?.firstName, person?.lastName].flatMap((part) => part?.trim() || []);

/** Empty when the account has no name; the caller decides what to show then. */
export function personName(person: PersonNames | null | undefined): string {
	return nameParts(person).join(" ");
}

export function initials(person: PersonNames): string {
	return nameParts(person)
		.map((part) => part[0])
		.join("")
		.toUpperCase();
}
