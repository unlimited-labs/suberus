/** For tests that need the optional converters: skip them when one does not answer. */
export async function servicesHealthy(
	...urls: (string | undefined)[]
): Promise<boolean> {
	try {
		for (const url of urls) {
			if (!url) return false;
			const res = await fetch(`${url.replace(/\/+$/, "")}/`);
			if (!res.ok) return false;
		}
		return true;
	} catch {
		return false;
	}
}
