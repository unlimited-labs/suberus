import { IconMailPlus } from "@tabler/icons-react";
import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { adminOnlyRouteMiddleware } from "@/features/auth/server/middleware";
import {
	adminInvitationsQueryOptions,
	cancelInvitationFn,
	resendInvitationFn,
} from "@/features/invitations/api/admin-invitations";
import { createInvitationColumns } from "@/features/invitations/components/columns";
import { InvitationMobileCard } from "@/features/invitations/components/invitation-mobile-card";
import { InviteUserDialog } from "@/features/invitations/components/invite-user-dialog";
import { PageHeader } from "@/shared/components/layout/page-header";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";
import { Button } from "@/shared/ui/button";
import { DataTable, DataTableToolbar } from "@/shared/ui/data-table";

export const Route = createFileRoute("/_app/admin/_layout/invitations/")({
	staticData: { title: "Invitations" },
	server: {
		middleware: [adminOnlyRouteMiddleware],
	},
	loader: async ({ context }) => {
		await ensureLoaded(context.queryClient, adminInvitationsQueryOptions());
	},
	component: InvitationsPage,
});

function InvitationsPage() {
	const queryClient = useQueryClient();
	const [dialogOpen, setDialogOpen] = useState(false);

	const { data: invitations } = useSuspenseQuery(
		adminInvitationsQueryOptions(),
	);

	const invalidate = () =>
		queryClient.invalidateQueries({
			queryKey: adminInvitationsQueryOptions().queryKey,
		});

	const { mutate: resend } = useMutation({
		mutationFn: (id: string) => resendInvitationFn({ data: { id } }),
		onSuccess: ({ success }) => {
			invalidate();
			if (success) {
				toast.success("Invitation resent");
			} else {
				toast.error(
					"Could not send the invitation email — check SMTP and that the “Invitation” template is enabled",
				);
			}
		},
		meta: { errorMessage: "Failed to resend invitation" },
	});

	const { mutate: cancel } = useMutation({
		mutationFn: (id: string) => cancelInvitationFn({ data: { id } }),
		onSuccess: ({ success }) => {
			invalidate();
			if (success) toast.success("Invitation cancelled");
			else toast.error("Failed to cancel invitation");
		},
		meta: { errorMessage: "Failed to cancel invitation" },
	});

	const columns = createInvitationColumns({
		onResend: resend,
		onCancel: cancel,
	});

	return (
		<div className="flex h-full flex-col">
			<PageHeader icon={IconMailPlus} title="Invitations">
				<Button onClick={() => setDialogOpen(true)} size="sm">
					<IconMailPlus className="mr-2 size-4" />
					Invite User
				</Button>
			</PageHeader>
			<div className="flex-1 overflow-auto p-6 md:flex md:min-h-0 md:flex-col md:overflow-hidden">
				<DataTable
					columns={columns}
					data={invitations}
					getRowId={(row) => row.id}
					mobileCard={(invitation) => (
						<InvitationMobileCard
							invitation={invitation}
							onCancel={cancel}
							onResend={resend}
						/>
					)}
					rowDataTestId="invitation-item"
					toolbar={(table) => (
						<DataTableToolbar
							searchKey="email"
							searchPlaceholder="Search invitations..."
							table={table}
						/>
					)}
				/>
			</div>

			<InviteUserDialog
				onOpenChange={setDialogOpen}
				onSuccess={invalidate}
				open={dialogOpen}
			/>
		</div>
	);
}
