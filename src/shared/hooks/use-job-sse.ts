import { useEffect, useRef, useState } from "react";

export interface JobSSEState {
	status: "pending" | "running" | "done" | "error" | null;
	stage: string;
	current: number;
	total: number;
	error: string | null;
	connected: boolean;
}

const initialState: JobSSEState = {
	status: null,
	stage: "",
	current: 0,
	total: 0,
	error: null,
	connected: false,
};

export function useJobSSE(jobId: string | null): JobSSEState {
	const [state, setState] = useState<JobSSEState>(initialState);
	const [prevJobId, setPrevJobId] = useState(jobId);
	const esRef = useRef<EventSource | null>(null);

	if (jobId !== prevJobId) {
		setPrevJobId(jobId);
		setState(initialState);
	}

	useEffect(() => {
		if (!jobId) return;

		const es = new EventSource(`/api/jobs/sse/${jobId}`);
		esRef.current = es;

		es.onopen = () => {
			setState((prev) => ({ ...prev, connected: true }));
		};

		es.onmessage = (event: MessageEvent<string>) => {
			try {
				// SAFETY: this payload is written by us in the matching serializer.
				const data = JSON.parse(event.data) as {
					status: JobSSEState["status"];
					stage: string;
					current: number;
					total: number;
					error: string | null;
				};

				setState((prev) => ({
					...prev,
					status: data.status,
					stage: data.stage,
					current: data.current,
					total: data.total,
					error: data.error,
				}));

				if (data.status === "done" || data.status === "error") {
					es.close();
					setState((prev) => ({ ...prev, connected: false }));
				}
			} catch {}
		};

		// Carries data when our server reports a failure, none when the connection breaks.
		es.addEventListener("error", (event: MessageEvent<string>) => {
			if (event.data) {
				es.close();
				// SAFETY: this payload is written by us in the matching serializer.
				const { error } = JSON.parse(event.data) as { error: string };
				setState((prev) => ({
					...prev,
					status: "error",
					error,
					connected: false,
				}));
			} else if (es.readyState === es.CLOSED) {
				setState((prev) => ({
					...prev,
					status: "error",
					error: "Lost connection to the server",
					connected: false,
				}));
			} else {
				// The browser reconnects by itself and the server resends the full state.
				setState((prev) => ({ ...prev, connected: false }));
			}
		});

		return () => {
			es.close();
			esRef.current = null;
		};
	}, [jobId]);

	return state;
}
