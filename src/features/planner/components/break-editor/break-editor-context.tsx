import { useSuspenseQuery } from "@tanstack/react-query";
import { useStore } from "@tanstack/react-store";
import {
	createContext,
	type ReactNode,
	type RefObject,
	useContext,
	useEffect,
} from "react";
import {
	allBreaksQueryOptions,
	deleteBreakFn,
} from "@/features/planner/api/breaks";
import { allRoomsQueryOptions } from "@/features/planner/api/rooms";
import { conferenceSettingsQueryOptions } from "@/features/settings/api/settings";
import { useConfirmDelete } from "../program/use-confirm-delete";
import type { PlannerBreak } from "../types";
import { useBreakEditorForm } from "./use-break-editor-form";
import { useBreakEditorMutations } from "./use-break-editor-mutations";

type BreakForm = ReturnType<typeof useBreakEditorForm>;

interface BreakEditorContextValue {
	breakItem: PlannerBreak;
	rooms: Array<{ id: string; name: string; order: number }>;
	form: BreakForm;
	deletion: ReturnType<typeof useConfirmDelete>;
}

const Context = createContext<BreakEditorContextValue | null>(null);

interface ProviderProps {
	breakId: string;
	onClose: () => void;
	children: ReactNode;
	fallback: ReactNode;
	dirtyRef?: RefObject<boolean>;
}

export function BreakEditorProvider({
	breakId,
	onClose,
	children,
	fallback,
	dirtyRef,
}: ProviderProps) {
	const { data: breaks } = useSuspenseQuery(allBreaksQueryOptions());
	const { data: rooms } = useSuspenseQuery(allRoomsQueryOptions());
	const { data: settings } = useSuspenseQuery(conferenceSettingsQueryOptions());
	const tz = settings.timezone || "UTC";
	const mutations = useBreakEditorMutations(breakId);

	const breakItem = breaks.find((b) => b.id === breakId);
	const form = useBreakEditorForm(breakItem, tz, mutations);
	const itemLabel = breakItem?.kind === "EVENT" ? "event" : "break";
	const deletion = useConfirmDelete({
		onDelete: (id) => deleteBreakFn({ data: { id } }),
		successMessage: `Deleted the ${itemLabel}`,
		fallbackErrorMessage: `Failed to delete the ${itemLabel}`,
		onMutated: () => {
			mutations.invalidate();
			onClose();
		},
	});

	const isDirty = useStore(form.store, (s) => s.isDirty);
	useEffect(() => {
		if (dirtyRef) dirtyRef.current = isDirty;
	}, [dirtyRef, isDirty]);

	if (!breakItem) return <>{fallback}</>;

	const value: BreakEditorContextValue = {
		breakItem,
		rooms,
		form,
		deletion,
	};
	return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useBreakEditor(): BreakEditorContextValue {
	const ctx = useContext(Context);
	if (!ctx) {
		throw new Error("useBreakEditor must be used within BreakEditorProvider");
	}
	return ctx;
}
