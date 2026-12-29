import { readFileSync } from "node:fs";
import path from "path";
import {
	setAppSetting,
	setFullPaperAllowedExtensions,
} from "../helpers/test-db";
import {
	test,
	expect,
	SAMPLE_DOCX,
	SAMPLE_PDF,
	EXTRACTION_FIXTURES_DIR,
} from "./fixtures";
import { loginAs } from "../helpers/auth";
import { REVIEWER_USER } from "../helpers/test-users";

test.describe("Extraction Queue", () => {
	test.beforeAll(async () => {
		await setAppSetting("EXTRACTION_ENABLED", true);
		await setAppSetting("EXTRACTION_HEURISTIC", true);
		await setAppSetting("EXTRACTION_AI", true);
	});

	test.afterAll(async () => {
		await setAppSetting("EXTRACTION_ENABLED", false);
		await setAppSetting("EXTRACTION_AI", false);
	});

	test("DOCX upload triggers extraction and fills title", async ({
		extractionPage,
	}) => {
		await extractionPage.gotoFullPaperForm();
		await extractionPage.uploadFile(SAMPLE_DOCX);

		// Wait for title to be filled — extraction may be instant for DOCX
		await expect(extractionPage.titleInput).not.toHaveValue("", {
			timeout: 30_000,
		});
	});

	test("PDF upload triggers extraction and fills title", async ({
		extractionPage,
	}) => {
		// PDF is AI-only (pdf-api markdown → real LLM). The LLM client alone allows
		// up to 60s; the default 30s test budget silently capped the wait below the
		// pipeline's real latency. Lift the test budget so the whole round-trip fits.
		test.setTimeout(150_000);
		// Full Paper is DOCX-only by default; switch it to PDF for this test
		// (single allowed extension per type — can't accept both at once).
		const { restore } = await setFullPaperAllowedExtensions(["pdf"]);
		try {
			await extractionPage.gotoFullPaperForm();
			await extractionPage.uploadFile(SAMPLE_PDF);

			await expect(extractionPage.titleInput).not.toHaveValue("", {
				timeout: 120_000,
			});
		} finally {
			await restore();
		}
	});

	test("DOCX extraction fills author fields", async ({ extractionPage }) => {
		await extractionPage.gotoFullPaperForm();
		await extractionPage.uploadFile(SAMPLE_DOCX);

		await extractionPage.waitForExtractionStart();
		await extractionPage.waitForExtractionComplete();

		const firstNameInput = extractionPage
			.getAuthorCard(0)
			.getByLabel("First name");
		await expect(firstNameInput).not.toHaveValue("");
	});

	test("unsupported format does not trigger extraction", async ({
		extractionPage,
	}) => {
		await extractionPage.gotoFullPaperForm();

		const txtFile = path.join(EXTRACTION_FIXTURES_DIR, "document.txt");
		await extractionPage.uploadFile(txtFile);

		await extractionPage.page.waitForTimeout(2000);
		await expect(extractionPage.extractionOverlay).not.toBeVisible();
	});

	test("form remains usable after extraction completes", async ({
		extractionPage,
	}) => {
		await extractionPage.gotoFullPaperForm();
		await extractionPage.uploadFile(SAMPLE_DOCX);

		await extractionPage.waitForExtractionComplete();

		await extractionPage.submissionPage.fillTitle("Manual Override Title");
		const title = await extractionPage.getExtractedTitle();
		expect(title).toBe("Manual Override Title");
	});

	test("the server refuses a file while switched off and shows a result to its owner only", async ({
		extractionPage,
		page,
	}) => {
		const serverFnRequest = (method: string, marker: string) =>
			page.waitForRequest(
				(r) =>
					r.method() === method &&
					r.url().includes("/_serverFn/") &&
					(method === "GET"
						? decodeURIComponent(r.url()).includes(marker)
						: (r.headers()["content-type"] ?? "").includes(marker)),
			);
		await extractionPage.gotoFullPaperForm();
		const uploading = serverFnRequest("POST", "multipart/form-data");
		const reading = serverFnRequest("GET", "jobId");
		await extractionPage.uploadFile(SAMPLE_DOCX);
		const [upload, read] = [await uploading, await reading];
		await expect(extractionPage.titleInput).not.toHaveValue("");
		const title = await extractionPage.getExtractedTitle();

		const { "content-type": _, "content-length": __, ...headers } = upload.headers();
		const uploadAgain = async () => {
			const response = await page.request.post(upload.url(), {
				headers: { ...headers, "sec-fetch-site": "same-origin" },
				multipart: {
					file: {
						name: "again.docx",
						mimeType:
							"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
						buffer: readFileSync(SAMPLE_DOCX),
					},
				},
			});
			return response.status();
		};
		const readAgain = async () => {
			const response = await page.request.get(read.url(), {
				headers: { ...read.headers(), "sec-fetch-site": "same-origin" },
			});
			expect(response.status()).toBe(200);
			return response.text();
		};

		expect(await uploadAgain()).toBe(200);
		await setAppSetting("EXTRACTION_ENABLED", false);
		try {
			expect(await uploadAgain()).toBe(403);
		} finally {
			await setAppSetting("EXTRACTION_ENABLED", true);
		}

		expect(await readAgain()).toContain(title);
		await loginAs(page, REVIEWER_USER, { clearCookies: true });
		const refused = await readAgain();
		expect(refused).toContain("notFound");
		expect(refused).not.toContain(title);
	});
});
