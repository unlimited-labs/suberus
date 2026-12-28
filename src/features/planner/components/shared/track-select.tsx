import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";

interface Track {
	id: string;
	name: string;
	color: string | null;
}

interface Props {
	value: string | null;
	onValueChange: (v: string | null) => void;
	tracks: Track[];
	id?: string;
	testId?: string;
	triggerClassName?: string;
}

const NONE = "__none__";

export function TrackSelect({
	value,
	onValueChange,
	tracks,
	id,
	testId,
	triggerClassName,
}: Props) {
	return (
		<Select
			items={[
				{ value: NONE, label: "No track" },
				...tracks.map((t) => ({ value: t.id, label: t.name })),
			]}
			onValueChange={(v) => onValueChange(v === NONE ? null : v)}
			value={value ?? NONE}
		>
			<SelectTrigger className={triggerClassName} data-testid={testId} id={id}>
				<SelectValue placeholder="No track" />
			</SelectTrigger>
			<SelectContent>
				<SelectItem value={NONE}>No track</SelectItem>
				{tracks.map((t) => (
					<SelectItem key={t.id} value={t.id}>
						<span className="flex items-center gap-2">
							{t.color && (
								<span
									className="size-2.5 shrink-0 rounded-full"
									style={{ backgroundColor: t.color }}
								/>
							)}
							{t.name}
						</span>
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
