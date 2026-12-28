import {
	getSetting,
	isFileContentFormat,
} from "@/features/settings/server/settings";
import { prisma } from "@/shared/server/db.server";
import { PUBLIC_CONTENT } from "./public-content";
import { isScheduleVisible } from "./schedule";

export interface PresentationDetailAuthor {
	firstName: string;
	lastName: string;
	affiliationName: string | null;
	isPresenter: boolean;
	orderIndex: number;
	orcid: string | null;
	email: string | null;
	website: string | null;
	linkedin: string | null;
}

export interface PresentationDetail {
	content: string;
	acknowledgment: string | null;
	keywords: string[];
	authors: PresentationDetailAuthor[];
	cameraReadyUrl: string | null;
}

const HIDDEN_CONTENT = {
	content: "",
	acknowledgment: null,
	cameraReadyUrl: null,
	keywords: [],
};

export async function getFavoriteSlotIds(userId: string): Promise<string[]> {
	const rows = await prisma.presentationFavorite.findMany({
		where: { userId },
		select: { slotId: true },
	});
	return rows.map((r) => r.slotId);
}

export async function toggleFavorite(
	userId: string,
	slotId: string,
): Promise<boolean> {
	const existing = await prisma.presentationFavorite.findUnique({
		where: { slotId_userId: { slotId, userId } },
	});
	if (existing) {
		await prisma.presentationFavorite.delete({
			where: { slotId_userId: { slotId, userId } },
		});
		return false;
	}
	await prisma.presentationFavorite.create({ data: { slotId, userId } });
	return true;
}

export async function isParticipant(userId: string): Promise<boolean> {
	const fee = await prisma.fee.findUnique({
		where: { userId },
		select: { paid: true },
	});
	return fee?.paid === true;
}

export async function getPresentationDetail(
	slotId: string,
	viewerCanPreviewDraft = false,
	viewerIsParticipant = false,
): Promise<PresentationDetail | null> {
	if (!(await isScheduleVisible(viewerCanPreviewDraft))) return null;

	const [showAuthorInfo, slot, publicSlots] = await Promise.all([
		getSetting("PROGRAM_SHOW_AUTHOR_INFO"),
		prisma.presentationSlot.findUnique({
			where: { id: slotId },
			select: {
				submission: {
					select: {
						type: true,
						content: true,
						acknowledgment: true,
						cameraReadyFileId: true,
						authors: {
							orderBy: { orderIndex: "asc" },
							select: {
								firstName: true,
								email: true,
								lastName: true,
								isPresenter: true,
								orderIndex: true,
								affiliation: { select: { name: true } },
								user: {
									select: {
										orcid: true,
										contactConsent: true,
										website: true,
										linkedin: true,
									},
								},
							},
						},
						keywords: {
							select: { keyword: { select: { name: true } } },
						},
					},
				},
			},
		}),
		prisma.presentationSlot.count({
			where: { AND: [{ id: slotId }, PUBLIC_CONTENT] },
		}),
	]);
	if (!slot) return null;

	const includeAuthorInfo = showAuthorInfo && viewerIsParticipant;
	const { submission } = slot;
	const hasFile =
		submission.cameraReadyFileId !== null &&
		(await isFileContentFormat(submission.type));
	const content = {
		content: submission.content,
		acknowledgment: submission.acknowledgment,
		cameraReadyUrl: hasFile ? `/api/program/camera-ready/${slotId}` : null,
		keywords: submission.keywords.map((k) => k.keyword.name),
	};
	return {
		...(publicSlots > 0 ? content : HIDDEN_CONTENT),
		authors: submission.authors.map((a) => {
			const consented = includeAuthorInfo && a.user?.contactConsent === true;
			return {
				firstName: a.firstName,
				lastName: a.lastName,
				affiliationName: a.affiliation?.name ?? null,
				isPresenter: a.isPresenter,
				orderIndex: a.orderIndex,
				orcid: consented ? (a.user?.orcid ?? null) : null,
				email: consented ? a.email : null,
				website: consented ? (a.user?.website ?? null) : null,
				linkedin: consented ? (a.user?.linkedin ?? null) : null,
			};
		}),
	};
}
