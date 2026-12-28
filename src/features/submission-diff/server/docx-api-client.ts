import { env } from "@/env";
import { docxApiAuthHeaders } from "@/shared/server/docx-api-auth";
import { createHealthCache } from "@/shared/server/health-cache";
import { probeSidecar, type SidecarHealth } from "@/shared/server/sidecar-http";
import {
	requestOrThrow,
	SIDECAR_TIMEOUT_MS,
	sidecarBase,
	sidecarHealth,
	sidecarNormalize,
} from "./http";

const base = () => sidecarBase(env.DOCX_API_URL, "DOCX_API_URL");

const healthCache = createHealthCache<SidecarHealth>(60_000);

export async function checkDocxApiHealth(): Promise<SidecarHealth> {
	const cached = healthCache.get();
	if (cached) return cached;

	const result = await probeSidecar(
		env.DOCX_API_URL,
		"DOCX_API_URL",
		"docx-api",
	);
	healthCache.set(result);
	return result;
}

export interface DocxApiHealth {
	pandocVersion: string | null;
	libreofficeVersion: string | null;
	xmldiffVersion: string | null;
	normalizerConfigHash: string;
	schemaVersion: number;
}

export function docxApiHealth(): Promise<DocxApiHealth> {
	return sidecarHealth<DocxApiHealth>(base(), "docx-api");
}

export function normalizeDocx(
	bytes: Buffer,
	fileName: string,
): Promise<Buffer> {
	return sidecarNormalize(
		base(),
		"/v1/normalize",
		"docx-api normalize",
		bytes,
		fileName,
		docxApiAuthHeaders(),
	);
}

/**
 * Structural redline between two normalized HTML fragments (xmldiff in the
 * sidecar). The result is UNTRUSTED HTML — the caller MUST DOMPurify-sanitize it
 * before persisting/rendering.
 */
export async function diffHtmlPair(
	htmlA: string,
	htmlB: string,
): Promise<string> {
	const res = await requestOrThrow(
		`${base()}/v1/diff`,
		{
			method: "POST",
			headers: { "content-type": "application/json", ...docxApiAuthHeaders() },
			body: JSON.stringify({ htmlA, htmlB }),
		},
		"docx-api diff",
		SIDECAR_TIMEOUT_MS.diff,
		"interactive",
	);
	// SAFETY: shape is the service's documented response contract; a mismatch surfaces on first field read.
	const data = (await res.json()) as { redline: string };
	return data.redline;
}
