import { getSetting } from "@/features/settings/server/settings";
import { isDeadlinePassed } from "@/shared/lib/deadline";

export async function getRegistrationStatus(): Promise<{
	closed: boolean;
	locked: boolean;
	deadlinePassed: boolean;
}> {
	const [deadline, locked, timezone] = await Promise.all([
		getSetting("REGISTRATION_DEADLINE"),
		getSetting("REGISTRATION_LOCKED"),
		getSetting("CONFERENCE_TIMEZONE"),
	]);
	const deadlinePassed = deadline
		? isDeadlinePassed(deadline, timezone, new Date())
		: false;
	return { closed: locked || deadlinePassed, locked, deadlinePassed };
}
