/**
 * Optional PDF API client (docling-powered service).
 * Converts PDF and DOCX to markdown with better formatting than raw XML parsing.
 * Used as enhanced input for LLM extraction when PDF_API_URL is configured.
 * PDF extraction depends on it entirely; for DOCX it is an optional enhancement.
 *
 * Fail-fast: if the service is unavailable, logs error and returns null immediately.
 * DOCX callers then fall back to XML header text (parseDocx zones); PDF has no
 * fallback and the extraction job fails. No retries, no blocking.
 */
import { env } from "@/env";
import { createHealthCache } from "@/shared/server/health-cache";
import {
	probeSidecar,
	sharedServiceHeaders,
	type SidecarHealth,
} from "@/shared/server/sidecar-http";

const healthCache = createHealthCache<boolean>(60_000);

/** Base URL without trailing slash. Health probes hit the root; functional
 * endpoints are versioned under `/v1` (see services/pdf-api). */
function baseUrl(): string {
	return (env.PDF_API_URL ?? "").replace(/\/+$/, "");
}

export function checkPdfApiHealth(): Promise<SidecarHealth> {
	return probeSidecar(env.PDF_API_URL, "PDF_API_URL", "PDF API");
}

async function isPdfApiHealthy(): Promise<boolean> {
	const cached = healthCache.get();
	if (cached !== null) return cached;

	const { status, message } = await checkPdfApiHealth();
	const healthy = status === "healthy";
	healthCache.set(healthy);
	if (!healthy) console.warn(`[pdf-api] ${message} at`, env.PDF_API_URL);
	return healthy;
}

export async function getPdfApiMarkdown(
	buffer: Buffer,
	fileName: string,
): Promise<string | null> {
	if (!env.PDF_API_URL) return null;
	if (!(await isPdfApiHealthy())) return null;

	try {
		const form = new FormData();
		form.append("file", new Blob([new Uint8Array(buffer)]), fileName);

		const response = await fetch(`${baseUrl()}/v1/markdown`, {
			method: "POST",
			body: form,
			headers: sharedServiceHeaders("interactive"),
			signal: AbortSignal.timeout(120_000),
		});

		if (!response.ok) {
			console.error(`[pdf-api] Conversion failed: ${response.status}`);
			return null;
		}

		// SAFETY: shape is the service's documented response contract; a mismatch surfaces on first field read.
		const data = (await response.json()) as { markdown?: string };
		return data.markdown ?? null;
	} catch (error) {
		healthCache.set(false);
		console.error("[pdf-api] Request failed, disabling for 60s:", error);
		return null;
	}
}
