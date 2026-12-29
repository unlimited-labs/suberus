import { test, expect } from "../helpers/base-fixtures";

// CSRF middleware (src/start.ts) protects every server function: requests that
// cannot be proven same-origin via Sec-Fetch-Site / Origin / Referer are rejected
// with 403 before the function runs. The middleware fires for any /_serverFn/*
// path ahead of function-id resolution, so an arbitrary id exercises it: a passing
// CSRF check falls through to a non-403 (the dummy id yields 500).
const SERVER_FN = "/_serverFn/probe";

test.describe("Server function CSRF protection", () => {
	test("rejects calls with a cross-site Origin", async ({ request }) => {
		const res = await request.post(SERVER_FN, {
			headers: { "Sec-Fetch-Site": "cross-site", Origin: "https://evil.example.com" },
			data: {},
		});
		expect(res.status()).toBe(403);
	});

	test("rejects calls missing origin metadata", async ({ request }) => {
		const res = await request.post(SERVER_FN, { data: {} });
		expect(res.status()).toBe(403);
	});

	test("allows same-origin calls (CSRF passes)", async ({ request }) => {
		const res = await request.post(SERVER_FN, {
			headers: { "Sec-Fetch-Site": "same-origin" },
			data: {},
		});
		expect(res.status()).not.toBe(403);
	});
});

// Signed out on purpose: 403 comes from the origin check, 401 from the session
// check behind it, so no task ever runs.
test.describe("Cookie-authenticated API route CSRF protection", () => {
	for (const path of ["/api/admin/tasks/mails:reminder", "/api/documents/resign"]) {
		test(`${path} accepts only same-origin writes`, async ({ request }) => {
			const statusFor = async (headers: Record<string, string>) =>
				(await request.post(path, { headers })).status();

			expect(
				await statusFor({ "Sec-Fetch-Site": "same-site", Origin: "https://sibling.example.com" }),
			).toBe(403);
			expect(await statusFor({ Origin: "https://sibling.example.com" })).toBe(403);
			expect(await statusFor({})).toBe(403);
			expect(await statusFor({ "Sec-Fetch-Site": "same-origin" })).toBe(401);
		});
	}

	test("reads and token routes stay reachable without origin metadata", async ({ request }) => {
		expect((await request.get("/api/version")).status()).toBe(401);
		expect((await request.post("/api/submissions/upload/bogus")).status()).not.toBe(403);
		expect((await request.post("/api/documents/upload/bogus")).status()).not.toBe(403);
	});
});
