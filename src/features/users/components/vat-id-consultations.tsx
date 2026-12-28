import {
	vatIdConsultationSourceLabels,
	vatIdStatusLabels,
} from "@/features/users/labels";
import type { VatIdConsultationSummary } from "@/features/users/server/vat-id-consultations";
import { useDateFormat } from "@/shared/hooks/use-date-format";
import { lookup } from "@/shared/lib/lookup";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/shared/ui/accordion";

export function VatIdConsultations({
	consultations,
}: {
	consultations: VatIdConsultationSummary[];
}) {
	const { formatDateTime } = useDateFormat();
	if (consultations.length === 0) return null;
	return (
		<Accordion data-testid="vat-id-consultations">
			<AccordionItem value="consultations">
				<AccordionTrigger className="py-1 text-xs">
					Consultation numbers ({consultations.length})
				</AccordionTrigger>
				<AccordionContent>
					<ul className="space-y-2">
						{consultations.map((c) => (
							<li key={`${c.requestIdentifier}-${c.checkedAt.getTime()}`}>
								<span className="font-mono text-xs break-all">
									{c.requestIdentifier}
								</span>
								<span className="text-muted-foreground block text-xs">
									{formatDateTime(c.checkedAt)} ·{" "}
									{lookup(vatIdConsultationSourceLabels, c.source) ?? c.source}{" "}
									· {vatIdStatusLabels[c.status]}
								</span>
							</li>
						))}
					</ul>
				</AccordionContent>
			</AccordionItem>
		</Accordion>
	);
}
