import { randomUUID } from "node:crypto"
import { loginAs } from "../helpers/auth"
import { createTestUser, deleteTestUser, getPrisma } from "../helpers/test-db"
import { SettingsPage } from "../profile/fixtures"
import { expect, getMailpitMessage, test, waitForEmail } from "./fixtures"

const PASSWORD = "CurrentOwner123!"
const NEW_PASSWORD = "ReplacedOwner456!"

test.describe("Sensitive account changes", () => {
	let user: { id: string; email: string }

	test.beforeEach(async ({ page }) => {
		user = await createTestUser({
			email: `security-${randomUUID().slice(0, 8)}@e2e.local`,
			password: PASSWORD,
		})
		await loginAs(page, { email: user.email, password: PASSWORD })
	})

	test.afterEach(async () => {
		await deleteTestUser(user.id)
	})

	async function expectNotice(text: RegExp) {
		const mail = await waitForEmail(user.email, "security", 30000)
		if (!mail) throw new Error(`No security notice for ${user.email}`)
		expect((await getMailpitMessage(mail.ID))?.Text).toMatch(text)
	}

	test("a session alone cannot change the email or password", async ({ page }) => {
		const headers = { origin: new URL(page.url()).origin }
		const email = await page.request.post("/api/auth/change-email", {
			data: { newEmail: `moved-${user.email}` },
			headers,
		})
		expect(email.status()).toBe(404)
		const password = await page.request.post("/api/auth/change-password", {
			data: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
			headers,
		})
		expect(password.status()).toBe(404)
	})

	test("an email change request is reported to the current address", async ({ page }) => {
		const settingsPage = new SettingsPage(page)
		await settingsPage.goto()
		await settingsPage.changeEmail(`moved-${user.email}`, PASSWORD)
		await settingsPage.expectToastSuccess(/verification email sent/i)
		await expectNotice(/e-mail address was requested/)
	})

	test("a password change is reported", async ({ page }) => {
		const settingsPage = new SettingsPage(page)
		await settingsPage.goto()
		await settingsPage.fillPasswordChange({
			currentPassword: PASSWORD,
			newPassword: NEW_PASSWORD,
			confirmPassword: NEW_PASSWORD,
		})
		await settingsPage.submitPasswordChange()
		await settingsPage.expectToastSuccess(/password changed/i)
		await expectNotice(/password was changed/)
	})

	test("removing a passkey is reported", async ({ page }) => {
		const passkey = await getPrisma().passkey.create({
			data: {
				userId: user.id,
				publicKey: "seeded",
				credentialID: randomUUID(),
				counter: 0,
				deviceType: "singleDevice",
				backedUp: false,
			},
		})
		const response = await page.request.post("/api/auth/passkey/delete-passkey", {
			data: { id: passkey.id },
			headers: { origin: new URL(page.url()).origin },
		})
		expect(response.ok()).toBe(true)
		await expectNotice(/passkey was removed/)
	})

	test("adding a passkey needs a recent sign-in", async ({ page }) => {
		const url = "/api/auth/passkey/generate-register-options"
		expect((await page.request.get(url)).status()).toBe(200)

		await getPrisma().session.updateMany({
			where: { userId: user.id },
			data: { createdAt: new Date(Date.now() - 11 * 60 * 1000) },
		})
		const stale = await page.request.get(url)
		expect(stale.status()).toBe(403)
		expect((await stale.json()).code).toBe("SESSION_NOT_FRESH")
	})
})
