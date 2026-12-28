import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
	batchProgressQueryOptions,
	documentTemplatesQueryOptions,
	previewBulkFn,
	startBulkFn,
} from "@/features/documents/api/documents";
import type { BulkPreview } from "@/features/documents/server/bulk";

export type Step = "template" | "review" | "progress";

export function useBulkGenerate(userIds: string[], onDone?: () => void) {
	const [step, setStep] = useState<Step>("template");
	const [templateId, setTemplateId] = useState<string | null>(null);
	const [preview, setPreview] = useState<BulkPreview | null>(null);
	const [batchId, setBatchId] = useState<string | null>(null);

	const { data: templates = [] } = useQuery(documentTemplatesQueryOptions());
	const { data: progress } = useQuery({
		...batchProgressQueryOptions(batchId),
		refetchInterval: (query) =>
			query.state.data && query.state.data.pending > 0 ? 1500 : false,
	});

	const reset = () => {
		setStep("template");
		setTemplateId(null);
		setPreview(null);
		setBatchId(null);
	};

	const review = useMutation({
		mutationFn: (id: string) =>
			previewBulkFn({ data: { templateId: id, userIds } }),
		onSuccess: (data) => {
			setPreview(data);
			setStep("review");
		},
		meta: { errorMessage: "Failed to check participants" },
	});

	const start = useMutation({
		mutationFn: (id: string) =>
			startBulkFn({ data: { templateId: id, userIds } }),
		onSuccess: (data) => {
			setBatchId(data.batchId);
			setStep("progress");
			onDone?.();
		},
		meta: { errorMessage: "Failed to start generation" },
	});

	const done = progress ? progress.ready + progress.failed : 0;
	const pct =
		progress && progress.total > 0 ? (done / progress.total) * 100 : 0;
	const stepIndex = step === "template" ? 1 : step === "review" ? 2 : 3;

	return {
		step,
		setStep,
		templateId,
		setTemplateId,
		templates,
		preview,
		progress,
		busy: review.isPending || start.isPending,
		pct,
		stepIndex,
		reset,
		review: () => {
			if (templateId) review.mutate(templateId);
		},
		start: () => {
			if (templateId) start.mutate(templateId);
		},
	};
}
