import { IconTrash } from "@tabler/icons-react";
import { useStore } from "@tanstack/react-store";
import { useRef } from "react";
import { Form } from "@/shared/components/composable/form";
import { DeleteConfirmDialog } from "@/shared/components/delete-confirm-dialog";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@/shared/ui/sheet";
import {
	BreakEditorProvider,
	useBreakEditor,
} from "./break-editor/break-editor-context";
import { RoomSelect } from "./shared/room-select";

interface BreakEditorSheetProps {
	breakId: string | null;
	onClose: () => void;
}

export function BreakEditorSheet({ breakId, onClose }: BreakEditorSheetProps) {
	const dirtyRef = useRef(false);
	const requestClose = () => {
		if (dirtyRef.current && !window.confirm("Discard unsaved changes?")) return;
		onClose();
	};
	return (
		<Sheet
			onOpenChange={(open) => !open && requestClose()}
			open={breakId !== null}
		>
			<SheetContent
				className="flex flex-col gap-0 p-0 sm:max-w-md"
				data-testid="break-editor"
				side="right"
			>
				<SheetDescription className="sr-only">
					Edit the schedule item's details.
				</SheetDescription>
				{breakId !== null && (
					<BreakEditorProvider
						breakId={breakId}
						dirtyRef={dirtyRef}
						fallback={
							<div className="flex flex-1 items-center justify-center p-8">
								<p className="text-muted-foreground text-sm">Item not found</p>
							</div>
						}
						key={breakId}
						onClose={onClose}
					>
						<BreakEditorBody />
					</BreakEditorProvider>
				)}
			</SheetContent>
		</Sheet>
	);
}

function BreakEditorBody() {
	const { breakItem, rooms, form, deletion } = useBreakEditor();
	const isEvent = breakItem.kind === "EVENT";
	const isDirty = useStore(form.store, (s) => s.isDirty);

	return (
		<Form
			className="flex flex-1 flex-col"
			onSubmit={() => {
				void form.handleSubmit();
			}}
		>
			<SheetHeader className="gap-3 border-b p-4">
				<SheetTitle className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
					{isEvent ? "Event editor" : "Break editor"}
				</SheetTitle>
				<form.AppField name="title">
					{(field) => (
						<field.InputField
							className="text-base font-medium"
							id="break-title"
							label="Title"
							labelClassName="sr-only"
							testId="break-editor-title"
						/>
					)}
				</form.AppField>
				<form.AppField name="startLocal">
					{(field) => (
						<field.InputField
							className="h-8 text-sm"
							id="break-start"
							label="Start"
							labelClassName="text-muted-foreground text-xs"
							testId="break-editor-start"
							type="datetime-local"
						/>
					)}
				</form.AppField>
				{isEvent ? (
					<form.AppField name="endLocal">
						{(field) => (
							<field.InputField
								className="h-8 text-sm"
								id="break-end"
								label="End"
								labelClassName="text-muted-foreground text-xs"
								testId="break-editor-end"
								type="datetime-local"
							/>
						)}
					</form.AppField>
				) : (
					<form.AppField name="durationMin">
						{(field) => (
							<field.InputField
								className="h-8 text-sm"
								id="break-duration"
								label="Duration (min)"
								labelClassName="text-muted-foreground text-xs"
								min={1}
								parse={(text) => Math.max(1, Number(text))}
								step={5}
								testId="break-editor-duration"
								type="number"
							/>
						)}
					</form.AppField>
				)}
				{isEvent ? (
					<>
						<form.AppField name="description">
							{(field) => (
								<field.TextareaField
									className="text-sm"
									id="break-description"
									label="Description (optional)"
									labelClassName="text-muted-foreground text-xs"
									rows={3}
									testId="break-editor-description"
								/>
							)}
						</form.AppField>
						<form.AppField name="location">
							{(field) => (
								<field.InputField
									className="h-8 text-sm"
									id="break-location"
									label="Location (optional)"
									labelClassName="text-muted-foreground text-xs"
									testId="break-editor-location"
								/>
							)}
						</form.AppField>
						<form.AppField name="locationUrl">
							{(field) => (
								<field.InputField
									className="h-8 text-sm"
									id="break-location-url"
									label="Link (optional)"
									labelClassName="text-muted-foreground text-xs"
									testId="break-editor-location-url"
									type="url"
								/>
							)}
						</form.AppField>
					</>
				) : (
					<form.Field name="roomId">
						{(field) => (
							<div className="space-y-1">
								<Label
									className="text-muted-foreground text-xs"
									htmlFor="break-room"
								>
									Room (optional)
								</Label>
								<RoomSelect
									id="break-room"
									onValueChange={(v) => field.handleChange(v)}
									rooms={rooms}
									triggerClassName="h-8 text-sm"
									value={field.state.value}
								/>
							</div>
						)}
					</form.Field>
				)}
			</SheetHeader>

			<SheetFooter className="mt-auto flex flex-col gap-2 border-t p-4">
				<form.AppForm>
					<form.SubmitButton
						className="w-full"
						disabled={!isDirty}
						label="Save"
						submittingLabel="Saving…"
						testId="break-editor-save"
					/>
				</form.AppForm>
				<Button
					className="w-full"
					data-testid="break-editor-delete"
					disabled={deletion.pendingId !== null}
					onClick={() => deletion.askDelete(breakItem.id)}
					size="sm"
					type="button"
					variant="destructive"
				>
					<IconTrash size={14} />
					{isEvent ? "Delete event" : "Delete break"}
				</Button>
			</SheetFooter>
			<DeleteConfirmDialog
				confirmLabel={isEvent ? "Delete event" : "Delete break"}
				description="This cannot be undone."
				isChecking={false}
				isPending={false}
				onConfirm={() => deletion.remove(breakItem.id)}
				onOpenChange={(open) => !open && deletion.cancelDelete()}
				open={deletion.confirmId !== null}
				title={`Delete "${breakItem.title}"?`}
			>
				<p className="text-sm">
					{isEvent ? "The event" : "The break"} disappears from the program.
				</p>
			</DeleteConfirmDialog>
		</Form>
	);
}
