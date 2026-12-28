import { useSession } from "@/shared/hooks/use-session";
import { isStaff } from "@/shared/lib/roles";

export function useAdminAuth() {
	const { user, isPending } = useSession();

	const isAdmin = isStaff(user?.role);
	const isOnlyAdmin = user?.role === "ADMIN";

	return {
		user,
		isPending,
		isAdmin,
		isOnlyAdmin,
		// Editors may change roles, but only ADMINs may grant/revoke the ADMIN
		// role or modify another admin (enforced server-side too).
		canChangeRoles: isAdmin,
		canAssignAdminRole: isOnlyAdmin,
		canEditProfiles: isOnlyAdmin,
		canDeleteUsers: isOnlyAdmin,
	};
}
