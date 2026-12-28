/** Admins and editors: the people who run the conference and see the admin panel. */
export function isStaff(role: string | null | undefined): boolean {
	return role === "ADMIN" || role === "EDITOR";
}
