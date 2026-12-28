export interface FileSummary {
	id: string;
	fileName: string;
	originalName: string;
	mimeType: string;
	size: number;
}

export const fileSummarySelect = {
	id: true,
	fileName: true,
	originalName: true,
	mimeType: true,
	size: true,
} satisfies Record<keyof FileSummary, true>;
