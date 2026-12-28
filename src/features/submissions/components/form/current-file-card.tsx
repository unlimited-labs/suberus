import { IconDownload, IconFile } from "@tabler/icons-react";
import { Button } from "@/shared/ui/button";

export interface CurrentFile {
	id: string;
	originalName: string;
}

export function CurrentFileCard({ file }: { file: CurrentFile }) {
	return (
		<div className="border-border/50 bg-muted/30 flex items-center gap-3 rounded-lg border p-3">
			<IconFile className="text-primary-ink size-5" />
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm font-medium">{file.originalName}</p>
				<p className="text-muted-foreground text-xs">Current file</p>
			</div>
			<Button asChild className="gap-2" size="sm" variant="outline">
				<a data-testid="file-download-button" href={`/api/files/${file.id}`}>
					<IconDownload className="size-4" />
					Download
				</a>
			</Button>
		</div>
	);
}
