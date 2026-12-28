import { IconStar } from "@tabler/icons-react";
import { cn } from "@/shared/lib/utils";
import { SectionCard } from "@/shared/ui/section-card";
import type { ReviewFormApi } from "./hooks/use-review-form";

interface ScoringCriteriaFieldProps {
	form: ReviewFormApi;
	readOnly: boolean;
	scoringCriteria: { name: string; description: string }[];
}

export function ScoringCriteriaField({
	form,
	readOnly,
	scoringCriteria,
}: ScoringCriteriaFieldProps) {
	return (
		<SectionCard
			contentClassName="space-y-4"
			icon={IconStar}
			title="Evaluation Criteria"
		>
			{/* One field for the whole map: a criterion name may contain ".", which a field path would split. */}
			<form.Field name="scores">
				{(field) => (
					<div className="border-border divide-border divide-y rounded-lg border">
						{scoringCriteria.map((criterion) => {
							const currentScore = field.state.value[criterion.name];
							return (
								<div
									className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
									data-testid="scoring-criterion"
									key={criterion.name}
								>
									<div className="min-w-0 flex-1">
										<p className="text-foreground text-sm font-medium">
											{criterion.name}
										</p>
										{criterion.description && (
											<p className="text-muted-foreground text-xs">
												{criterion.description}
											</p>
										)}
									</div>
									<div
										aria-describedby="score-scale"
										aria-label={criterion.name}
										className="flex shrink-0 items-center gap-1"
										role="group"
									>
										{[1, 2, 3, 4, 5].map((score) => (
											<button
												aria-pressed={currentScore === score}
												className={cn(
													"size-9 rounded-md border text-sm font-medium transition-all",
													currentScore === score
														? "border-primary bg-primary text-primary-foreground shadow-sm"
														: readOnly
															? "border-border text-muted-foreground opacity-60"
															: "border-border hover:border-primary/50 text-muted-foreground hover:text-foreground",
												)}
												disabled={readOnly}
												key={score}
												onClick={() =>
													field.handleChange((scores) => ({
														...scores,
														[criterion.name]: score,
													}))
												}
												type="button"
											>
												{score}
											</button>
										))}
									</div>
								</div>
							);
						})}
					</div>
				)}
			</form.Field>
			<p className="text-muted-foreground px-1 text-xs" id="score-scale">
				1 = Poor &middot; 2 = Below Average &middot; 3 = Average &middot; 4 =
				Good &middot; 5 = Excellent
			</p>
		</SectionCard>
	);
}
