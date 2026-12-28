import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/server/db.server";

const consultationSelect = {
	requestIdentifier: true,
	source: true,
	status: true,
	checkedAt: true,
} satisfies Prisma.VatIdConsultationSelect;

export type VatIdConsultationSummary = Prisma.VatIdConsultationGetPayload<{
	select: typeof consultationSelect;
}>;

export async function listVatIdConsultations(
	vatId: string | null,
): Promise<VatIdConsultationSummary[]> {
	if (!vatId) return [];
	return prisma.vatIdConsultation.findMany({
		where: { vatId },
		orderBy: { checkedAt: "desc" },
		select: consultationSelect,
	});
}

export async function latestVatIdConsultations(
	vatIds: string[],
): Promise<Map<string, VatIdConsultationSummary>> {
	const rows = await prisma.vatIdConsultation.findMany({
		where: { vatId: { in: vatIds } },
		distinct: ["vatId"],
		orderBy: { checkedAt: "desc" },
		select: { vatId: true, ...consultationSelect },
	});
	return new Map(rows.map(({ vatId, ...row }) => [vatId, row]));
}
