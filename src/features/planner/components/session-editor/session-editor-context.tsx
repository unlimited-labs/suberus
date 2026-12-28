import { useSuspenseQuery } from "@tanstack/react-query";
import { useStore } from "@tanstack/react-store";
import {
	createContext,
	type ReactNode,
	type RefObject,
	useContext,
	useEffect,
} from "react";
import { allRoomsQueryOptions } from "@/features/planner/api/rooms";
import {
	allSessionsQueryOptions,
	deleteSessionFn,
} from "@/features/planner/api/sessions";
import { allProgramTracksQueryOptions } from "@/features/planner/api/tracks";
import { formatDurationMin } from "@/features/planner/tz-datetime";
import { conferenceSettingsQueryOptions } from "@/features/settings/api/settings";
import { useConfirmDelete } from "../program/use-confirm-delete";
import type { ChairCandidate, PlannerSession } from "../types";
import { useSessionEditorForm } from "./use-session-editor-form";
import { useSessionEditorMutations } from "./use-session-editor-mutations";

type Mutations = ReturnType<typeof useSessionEditorMutations>;
type SessionForm = ReturnType<typeof useSessionEditorForm>;

interface SessionEditorContextValue {
	session: PlannerSession;
	otherSessions: PlannerSession[];
	tz: string;
	rooms: Array<{ id: string; name: string; order: number }>;
	tracks: NonNullable<PlannerSession["track"]>[];
	users: ChairCandidate[];
	sortedPresentations: PlannerSession["presentations"];
	sessionDurationMin: number;
	usedMin: number;
	form: SessionForm;
	deletion: ReturnType<typeof useConfirmDelete>;
	mutations: Mutations;
}

const Context = createContext<SessionEditorContextValue | null>(null);

interface ProviderProps {
	sessionId: string;
	onClose: () => void;
	children: ReactNode;
	fallback: ReactNode;
	users: ChairCandidate[];
	dirtyRef?: RefObject<boolean>;
}

export function SessionEditorProvider({
	sessionId,
	onClose,
	children,
	fallback,
	users,
	dirtyRef,
}: ProviderProps) {
	const { data: sessions } = useSuspenseQuery(allSessionsQueryOptions());
	const { data: tracks } = useSuspenseQuery(allProgramTracksQueryOptions());
	const { data: rooms } = useSuspenseQuery(allRoomsQueryOptions());
	const { data: settings } = useSuspenseQuery(conferenceSettingsQueryOptions());
	const tz = settings.timezone || "UTC";
	const mutations = useSessionEditorMutations(sessionId);

	const session = sessions.find((s) => s.id === sessionId);
	const form = useSessionEditorForm(
		session,
		tz,
		settings.defaultPresentationMin,
		mutations,
	);
	const deletion = useConfirmDelete({
		onDelete: (id) => deleteSessionFn({ data: { id } }),
		successMessage: "Session deleted",
		fallbackErrorMessage: "Failed to delete session",
		onMutated: () => {
			mutations.invalidate();
			onClose();
		},
	});

	const isDirty = useStore(form.store, (s) => s.isDirty);
	useEffect(() => {
		if (dirtyRef) dirtyRef.current = isDirty;
	}, [dirtyRef, isDirty]);

	if (!session) return <>{fallback}</>;

	const sortedPresentations = session.presentations.toSorted(
		(a, b) => a.order - b.order,
	);
	const sessionDurationMin = formatDurationMin(
		new Date(session.startAt),
		new Date(session.endAt),
	);
	const usedMin = sortedPresentations.reduce((s, p) => s + p.durationMin, 0);

	const value: SessionEditorContextValue = {
		session,
		otherSessions: sessions.filter((s) => s.id !== sessionId),
		tz,
		rooms,
		tracks,
		users,
		sortedPresentations,
		sessionDurationMin,
		usedMin,
		form,
		deletion,
		mutations,
	};
	return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSessionEditor(): SessionEditorContextValue {
	const ctx = useContext(Context);
	if (!ctx) {
		throw new Error(
			"useSessionEditor must be used within SessionEditorProvider",
		);
	}
	return ctx;
}
