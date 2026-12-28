import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import { adminRequestMiddleware } from "@/features/auth/server/middleware";
import { getSetting } from "@/features/settings/server/settings";
import { getSurveyQuestions } from "@/features/survey/server/survey";
import { buildUserExportRow } from "@/features/users/server/user-export-row";
import { getUsers } from "@/features/users/server/users";
import { latestVatIdConsultations } from "@/features/users/server/vat-id-consultations";
import type { UserRole } from "@/generated/prisma/enums";
import { formatDateTime } from "@/shared/lib/format-date";
import { writeXlsxBuffer } from "@/shared/server/xlsx-write";

export const Route = createFileRoute("/api/admin/users/export")({
	server: {
		middleware: [adminRequestMiddleware],
		handlers: {
			GET: async ({ request }) => {
				const url = new URL(request.url);
				const search = url.searchParams.get("search") ?? undefined;
				const roleParam = url.searchParams.get("role");
				const feePaidParam = url.searchParams.get("feePaid");

				// SAFETY: an unknown value matches no user; this filters a query, it is not stored.
				const role = roleParam
					? (roleParam.split(",") as UserRole[])
					: undefined;

				const feePaid =
					feePaidParam === "true"
						? true
						: feePaidParam === "false"
							? false
							: undefined;

				const [{ users }, questions, dateFormat, timeFormat] =
					await Promise.all([
						getUsers({ search, role, feePaid }),
						getSurveyQuestions(),
						getSetting("DATE_FORMAT"),
						getSetting("TIME_FORMAT"),
					]);

				const fmtDate = (date: Date | null | undefined) =>
					date ? formatDateTime(date, dateFormat, timeFormat) : "";

				const consultations = await latestVatIdConsultations(
					users.flatMap((u) => (u.vatId ? [u.vatId] : [])),
				);

				const rows = users.map((u) =>
					buildUserExportRow(
						{
							...u,
							latestVatIdConsultation:
								(u.vatId && consultations.get(u.vatId)) || null,
						},
						questions,
						fmtDate,
					),
				);

				const buffer = writeXlsxBuffer(rows, "Users");

				const filename = `users-export-${format(new Date(), "yyyy-MM-dd")}.xlsx`;

				return new Response(new Uint8Array(buffer), {
					headers: {
						"Content-Type":
							"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
						"Content-Disposition": `attachment; filename="${filename}"`,
					},
				});
			},
		},
	},
});
