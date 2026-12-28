import { useStore } from "@tanstack/react-store";
import { isFieldErrorVisible } from "@/shared/hooks/use-field-error";
import { formatDurationShort } from "@/shared/lib/format-date";
import { Field, FieldError } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { Switch } from "@/shared/ui/switch";
import { RoomSelect } from "../shared/room-select";
import { TrackSelect } from "../shared/track-select";
import { useSessionEditor } from "./session-editor-context";

export function SessionEditorHeader() {
	const { rooms, tracks, form, sessionDurationMin } = useSessionEditor();
	const submissionAttempts = useStore(form.store, (s) => s.submissionAttempts);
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
			<form.Field name="title">
				{(field) => (
					<Field
						data-invalid={isFieldErrorVisible(
							field.state.meta,
							submissionAttempts,
						)}
					>
						<Input
							className="text-base font-medium"
							data-testid="session-editor-title"
							onBlur={field.handleBlur}
							onChange={(e) => field.handleChange(e.target.value)}
							onKeyDown={(e) =>
								e.key === "Enter" &&
								!e.nativeEvent.isComposing &&
								form.handleSubmit()
							}
							placeholder="Session title"
							value={field.state.value}
						/>
						<FieldError
							errors={
								isFieldErrorVisible(field.state.meta, submissionAttempts)
									? field.state.meta.errors
									: undefined
							}
						/>
					</Field>
				)}
			</form.Field>
			<form.Field name="startLocal">
				{(field) => (
					<div className="space-y-1">
						<Label
							className="text-muted-foreground text-xs"
							htmlFor="session-start"
						>
							Start
						</Label>
						<Input
							className="h-8 text-sm"
							data-testid="session-editor-start"
							id="session-start"
							onBlur={field.handleBlur}
							onChange={(e) => field.handleChange(e.target.value)}
							type="datetime-local"
							value={field.state.value}
						/>
					</div>
				)}
			</form.Field>
			<div className="flex items-center justify-between gap-3">
				<Label
					className="text-muted-foreground text-xs"
					htmlFor="session-untimed"
				>
					Untimed presentations (poster / lightning)
				</Label>
				<form.Field name="untimedSlots">
					{(field) => (
						<Switch
							checked={field.state.value}
							data-testid="session-editor-untimed"
							id="session-untimed"
							onCheckedChange={(v) => field.handleChange(v === true)}
						/>
					)}
				</form.Field>
			</div>
			{untimedSlots ? (
				<form.Field name="endLocal">
					{(field) => (
						<Field
							data-invalid={isFieldErrorVisible(
								field.state.meta,
								submissionAttempts,
							)}
						>
							<Label
								className="text-muted-foreground text-xs"
								htmlFor="session-end"
							>
								End
							</Label>
							<Input
								className="h-8 text-sm"
								data-testid="session-editor-end"
								id="session-end"
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(e.target.value)}
								type="datetime-local"
								value={field.state.value}
							/>
							<FieldError
								errors={
									isFieldErrorVisible(field.state.meta, submissionAttempts)
										? field.state.meta.errors
										: undefined
								}
							/>
						</Field>
					)}
				</form.Field>
			) : (
				<div className="grid grid-cols-2 gap-3">
					<form.Field name="slotCount">
						{(field) => (
							<div className="space-y-1">
								<Label
									className="text-muted-foreground text-xs"
									htmlFor="session-slot-count"
								>
									Slots
								</Label>
								<Input
									className="h-8 text-sm"
									data-testid="session-editor-slots-count"
									id="session-slot-count"
									min={1}
									onChange={(e) =>
										field.handleChange(Math.max(1, Number(e.target.value)))
									}
									step={1}
									type="number"
									value={field.state.value}
								/>
							</div>
						)}
					</form.Field>
					<form.Field name="slotMin">
						{(field) => (
							<div className="space-y-1">
								<Label
									className="text-muted-foreground text-xs"
									htmlFor="session-slot-min"
								>
									Min / slot
								</Label>
								<Input
									className="h-8 text-sm"
									data-testid="session-editor-slots-min"
									id="session-slot-min"
									min={1}
									onChange={(e) =>
										field.handleChange(Math.max(1, Number(e.target.value)))
									}
									step={5}
									type="number"
									value={field.state.value}
								/>
							</div>
						)}
					</form.Field>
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
							<Label className="text-muted-foreground text-xs">Room</Label>
							<RoomSelect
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
							<Label className="text-muted-foreground text-xs">Track</Label>
							<TrackSelect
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
