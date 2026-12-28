import { createContext, useContext } from "react";
import type { ProgramBadge } from "@/features/settings/types";

export interface PreviewTarget {
	slotId: string;
	submissionTitle: string;
	sessionTitle: string;
	track: { name: string; color: string | null } | null;
	roomName: string | null;
	startAtISO: string;
	/** Set for untimed (poster / lightning) slots: show the block's window, not a per-talk time. */
	untimedEndISO?: string;
	badgeId?: string | null;
	tz?: string;
}

export interface ProgramInteractionValue {
	canInteract: boolean;
	showAuthorInfo: boolean;
	resolveBadge: (badgeId: string | null) => ProgramBadge | null;
	isFavorite: (slotId: string) => boolean;
	toggleFavorite: (slotId: string) => void;
	openPreview: (
		target: PreviewTarget,
		opts?: { authorOrderIndex?: number },
	) => void;
}

export const ProgramInteractionContext =
	createContext<ProgramInteractionValue | null>(null);

export function useProgramInteraction(): ProgramInteractionValue {
	const ctx = useContext(ProgramInteractionContext);
	if (!ctx) {
		throw new Error(
			"useProgramInteraction must be used within a ProgramInteractionProvider",
		);
	}
	return ctx;
}
