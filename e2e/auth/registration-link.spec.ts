import { randomUUID } from "node:crypto"
import { TEST_USER, expect, getMailpitMessage, test, waitForEmail } from "./fixtures"

const signUpBody = (email: string, emailToken?: string) => ({
	email,
	emailToken,
	password: "ValidPassword123!",
	name: "Person",
	firstName: "New",
	affiliationId: randomUUID(),
	country: "Poland",
	acceptTerms: true,
})

test.describe("Registration link", () => {
	test("a new address gets a link that opens the form for it", async ({ registerPage }) => {
		const { page } = registerPage
		const email = `link-new-${randomUUID().slice(0, 8)}@e2e.local`

		await registerPage.goto()
		await page.getByLabel("E-mail *").fill(email)
		await registerPage.sendLinkButton.click()
		await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible()

		const mail = await waitForEmail(email, "registration", 15000)
		const text = (await getMailpitMessage(mail!.ID))?.Text ?? ""
		await page.goto(/https?:\/\/\S*emailToken=\S+/.exec(text)![0])
		await expect(page.getByLabel("E-mail *")).toHaveValue(email)
		await expect(page.getByLabel("E-mail *")).not.toBeEditable()
		await expect(registerPage.continueButton).toBeVisible()
	})

	test("a taken address sees the same page; only its owner is told, by e-mail", async ({ registerPage }) => {
		const { page } = registerPage

		await registerPage.goto()
		await page.getByLabel("E-mail *").fill(TEST_USER.email)
		await registerPage.sendLinkButton.click()
		await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible()

		const mail = await waitForEmail(TEST_USER.email, "already", 15000)
		const text = (await getMailpitMessage(mail!.ID))?.Text ?? ""
		expect(text).toContain("/login")
		expect(text).not.toContain("emailToken")
	})

	test("sign-up without the mailed link answers the same for taken and free addresses", async ({ page }) => {
		const { createEmailToken } = await import("../../src/features/auth/server/registration-link")
		const answers = []
		for (const email of [TEST_USER.email, `free-${randomUUID()}@e2e.local`]) {
			for (const token of [undefined, "forged.token", createEmailToken("other@e2e.local")]) {
				const response = await page.request.post("/api/auth/sign-up/email", {
					data: signUpBody(email, token),
				})
				answers.push({ status: response.status(), code: (await response.json()).code })
			}
		}
		expect(new Set(answers.map((a) => JSON.stringify(a)))).toEqual(
			new Set([JSON.stringify({ status: 400, code: "EMAIL_NOT_CONFIRMED" })]),
		)
	})

	test("an invalid link asks for the address again", async ({ page }) => {
		await page.goto("/register?emailToken=forged.token")

		await expect(page.getByTestId("registration-link-invalid")).toBeVisible()
		await expect(page.getByLabel("E-mail *")).toBeEditable()
	})
})
