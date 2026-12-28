import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { auth } from "@/features/auth/server/auth.server";
import { isParticipant } from "@/features/planner/server/favorites";
import {
	getPublicParticipants,
	type PublicParticipant,
} from "@/features/planner/server/participants";
import { isStaff } from "@/shared/lib/roles";

export type { PublicParticipant };

export const getPublicParticipantsFn = createServerFn({
	method: "GET",
}).handler(async (): Promise<PublicParticipant[] | null> => {
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	const canPreviewDraft = isStaff(session?.user?.role);
	const viewerIsParticipant = session?.user
		? canPreviewDraft || (await isParticipant(session.user.id))
		: false;
	return getPublicParticipants(canPreviewDraft, viewerIsParticipant);
});

export const publicParticipantsQueryOptions = () =>
	queryOptions({
		queryKey: ["participants", "public"],
		queryFn: () => getPublicParticipantsFn(),
	});
