import { IconArrowLeft, IconUsers } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	billingDetailsConfigQueryOptions,
	feeCurrencyQueryOptions,
	feeTypesQueryOptions,
} from "@/features/settings/api/settings";
import { adminSurveyQuestionsQueryOptions } from "@/features/survey/api/survey";
import { adminUserDetailQueryOptions } from "@/features/users/api/users";
import { UserDetailCard } from "@/features/users/components/user-detail-card";
import { PageHeader } from "@/shared/components/layout/page-header";
import { ensureLoaded } from "@/shared/lib/ensure-loaded";
import { Button } from "@/shared/ui/button";

export const Route = createFileRoute("/_app/admin/_layout/users/$id")({
	staticData: { title: "User" },
	loader: async ({ params, context }) => {
		await Promise.all([
			ensureLoaded(context.queryClient, adminUserDetailQueryOptions(params.id)),
			ensureLoaded(context.queryClient, feeTypesQueryOptions()),
			ensureLoaded(context.queryClient, feeCurrencyQueryOptions()),
			ensureLoaded(context.queryClient, adminSurveyQuestionsQueryOptions()),
			ensureLoaded(context.queryClient, billingDetailsConfigQueryOptions()),
		]);
	},
	component: UserDetailPage,
});

function UserDetailPage() {
	const { id } = Route.useParams();
	const { data: user } = useSuspenseQuery(adminUserDetailQueryOptions(id));

	if (!user) {
		return (
			<div className="flex h-full flex-col">
				<PageHeader icon={IconUsers} title="User">
					<Link to="/admin/users">
						<Button size="sm" variant="outline">
							<IconArrowLeft className="mr-2 size-4" />
							Back
						</Button>
					</Link>
				</PageHeader>
				<div className="flex flex-1 items-center justify-center">
					<p className="text-muted-foreground">User not found</p>
				</div>
			</div>
		);
	}

	return (
		<div className="flex h-full flex-col">
			<PageHeader icon={IconUsers} title="User Details">
				<Link to="/admin/users">
					<Button size="sm" variant="outline">
						<IconArrowLeft className="mr-2 size-4" />
						Back
					</Button>
				</Link>
			</PageHeader>
			<div className="flex-1 overflow-auto p-6">
				<div className="mx-auto max-w-3xl">
					<UserDetailCard user={user} />
				</div>
			</div>
		</div>
	);
}
