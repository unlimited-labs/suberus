import { useStore } from "@tanstack/react-store";
import { formatDurationShort } from "@/shared/lib/format-date";
import { Label } from "@/shared/ui/label";
import { SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { RoomSelect } from "../shared/room-select";
import { TrackSelect } from "../shared/track-select";
import { useSessionEditor } from "./session-editor-context";

export function SessionEditorHeader() {
	const { rooms, tracks, form, sessionDurationMin } = useSessionEditor();
	const slotCount = useStore(form.store, (s) => s.values.slotCount);
	const slotMin = useStore(form.store, (s) => s.values.slotMin);
	const untimedSlots = useStore(form.store, (s) => s.values.untimedSlots);
	const lengthEdited = useStore(
		form.store,
		(s) =>
			Boolean(s.fieldMeta.slotCount?.isDirty) ||
			Boolean(s.fieldMeta.slotMin?.isDirty) ||
			Boolean(s.fieldMeta.untimedSlots?.isDirty),
	);

	return (
		<SheetHeader className="gap-3 border-b p-4">
			<SheetTitle className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
				Session editor
			</SheetTitle>
			<form.AppField name="title">
				{(field) => (
					<field.InputField
						className="text-base font-medium"
						id="session-title"
						label="Session title"
						labelClassName="sr-only"
						onKeyDown={(e) =>
							e.key === "Enter" &&
							!e.nativeEvent.isComposing &&
							form.handleSubmit()
						}
						placeholder="Session title"
						testId="session-editor-title"
					/>
				)}
			</form.AppField>
			<form.AppField name="startLocal">
				{(field) => (
					<field.InputField
						className="h-8 text-sm"
						id="session-start"
						label="Start"
						labelClassName="text-muted-foreground text-xs"
						testId="session-editor-start"
						type="datetime-local"
					/>
				)}
			</form.AppField>
			<form.AppField name="untimedSlots">
				{(field) => (
					<field.SwitchField
						id="session-untimed"
						label="Untimed presentations (poster / lightning)"
						labelClassName="text-muted-foreground text-xs"
						switchPosition="end"
						testId="session-editor-untimed"
					/>
				)}
			</form.AppField>
			{untimedSlots ? (
				<form.AppField name="endLocal">
					{(field) => (
						<field.InputField
							className="h-8 text-sm"
							id="session-end"
							label="End"
							labelClassName="text-muted-foreground text-xs"
							testId="session-editor-end"
							type="datetime-local"
						/>
					)}
				</form.AppField>
			) : (
				<div className="grid grid-cols-2 gap-3">
					<form.AppField name="slotCount">
						{(field) => (
							<field.InputField
								className="h-8 text-sm"
								id="session-slot-count"
								label="Slots"
								labelClassName="text-muted-foreground text-xs"
								min={1}
								parse={(text) => Math.max(1, Number(text))}
								step={1}
								testId="session-editor-slots-count"
								type="number"
							/>
						)}
					</form.AppField>
					<form.AppField name="slotMin">
						{(field) => (
							<field.InputField
								className="h-8 text-sm"
								id="session-slot-min"
								label="Min / slot"
								labelClassName="text-muted-foreground text-xs"
								min={1}
								parse={(text) => Math.max(1, Number(text))}
								step={5}
								testId="session-editor-slots-min"
								type="number"
							/>
						)}
					</form.AppField>
				</div>
			)}
			{!untimedSlots && (
				<p className="text-muted-foreground text-[11px]">
					Session duration:{" "}
					<span className="text-foreground font-medium">
						{formatDurationShort(
							lengthEdited ? slotCount * slotMin : sessionDurationMin,
						)}
					</span>
					{lengthEdited && ` (${slotCount} × ${slotMin} min)`}
				</p>
			)}
			<div className="grid grid-cols-2 gap-3">
				<form.Field name="roomId">
					{(field) => (
						<div className="space-y-1">
							<Label
								className="text-muted-foreground text-xs"
								htmlFor="session-room"
							>
								Room
							</Label>
							<RoomSelect
								id="session-room"
								onValueChange={(v) => field.handleChange(v)}
								rooms={rooms}
								testId="session-editor-room"
								triggerClassName="h-8 text-sm"
								value={field.state.value}
							/>
						</div>
					)}
				</form.Field>
				<form.Field name="trackId">
					{(field) => (
						<div className="space-y-1">
							<Label
								className="text-muted-foreground text-xs"
								htmlFor="session-track"
							>
								Track
							</Label>
							<TrackSelect
								id="session-track"
								onValueChange={(v) => field.handleChange(v)}
								testId="session-editor-track"
								tracks={tracks}
								triggerClassName="h-8 text-sm"
								value={field.state.value}
							/>
						</div>
					)}
				</form.Field>
			</div>
		</SheetHeader>
	);
}
