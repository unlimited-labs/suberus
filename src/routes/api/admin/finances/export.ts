import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import { adminRequestMiddleware } from "@/features/auth/server/middleware";
import { buildFinanceExportRows } from "@/features/finances/server/finance-export-rows";
import {
	getFeeSummary,
	listFinanceEntries,
} from "@/features/finances/server/finances";
import { writeXlsxBuffer } from "@/shared/server/xlsx-write";

export const Route = createFileRoute("/api/admin/finances/export")({
	server: {
		middleware: [adminRequestMiddleware],
		handlers: {
			GET: async () => {
				const [entries, feeSummary] = await Promise.all([
					listFinanceEntries(),
					getFeeSummary(),
				]);

				const rows = buildFinanceExportRows(entries, feeSummary);

				const buffer = writeXlsxBuffer(rows, "Finances");

				const filename = `finances-export-${format(new Date(), "yyyy-MM-dd")}.xlsx`;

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
