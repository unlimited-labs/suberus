import type { z } from "zod";
import type { userPatchInput } from "@/features/users/validations";

export type PatchUserData = z.infer<typeof userPatchInput>;

export interface ConfiguredFeeType {
	id: string;
	name: string;
	amount: number;
}

/**
 * Exact name match; without one it resolves only when a single type exists —
 * guessing would record the wrong amount.
 */
export function selectFeeType(
	feeTypes: readonly ConfiguredFeeType[],
	name?: string,
): { type: ConfiguredFeeType } | { error: string } {
	if (feeTypes.length === 0) {
		return { error: "No fee types are configured" };
	}
	const names = feeTypes.map((type) => type.name).join(", ");
	if (!name) {
		return feeTypes.length === 1
			? { type: feeTypes[0] }
			: { error: `Several fee types are configured, name one: ${names}` };
	}
	// The screen sends the id, an assistant the name.
	const byId = feeTypes.find((type) => type.id === name);
	if (byId) return { type: byId };
	const matches = feeTypes.filter((type) => type.name === name);
	if (matches.length > 1) {
		return { error: `Several fee types are named "${name}", rename one first` };
	}
	return matches.length === 1
		? { type: matches[0] }
		: { error: `Unknown fee type "${name}". Configured: ${names}` };
}

export function summarizeUserChanges(data: PatchUserData): string {
	return [
		data.role !== undefined && `role=${data.role}`,
		data.isActive !== undefined && `active=${data.isActive}`,
		data.allowLateSubmission !== undefined &&
			`allowLateSubmission=${data.allowLateSubmission}`,
		data.markFeePaid && "feePaid",
		data.unmarkFeePaid && "feeUnpaid",
		data.verifyEmail && "emailVerified",
	]
		.filter(Boolean)
		.join(", ");
}
