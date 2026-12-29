import { randomUUID } from "node:crypto"
import type { Browser, Page } from "@playwright/test"
import { loginAs } from "../helpers/auth"
import {
	connectAssistant,
	countAssistantGrants,
	createTestUser,
	deleteTestUser,
	getPrisma,
} from "../helpers/test-db"
import { SettingsPage } from "../profile/fixtures"
import { expect, getMailpitMessage, LoginPage, test, waitForEmail } from "./fixtures"

const REGISTRANT_PASSWORD = "RegistrantPass123!"
const OWNER_PASSWORD = "MailboxOwner123!"

async function mailedLink(address: string, subject: string, pattern: RegExp) {
	const mail = await waitForEmail(address, subject, 60000)
	if (!mail) throw new Error(`No "${subject}" mail for ${address}`)
	const link = pattern.exec((await getMailpitMessage(mail.ID))?.Text ?? "")?.[0]
	if (!link) throw new Error(`No link in the "${subject}" mail`)
	return link
}

async function requestVerification(page: Page, email: string) {
	expect((await page.request.post("/api/auth/send-verification-email", { data: { email } })).ok()).toBe(true)
}

const verificationLink = (address: string) =>
	mailedLink(address, "verify", /https?:\/\/\S*verify-email\S*/)

const newVisitor = async (browser: Browser, baseURL: string | undefined) =>
	(await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })).newPage()

async function userByEmail(email: string) {
	return getPrisma().user.findUnique({
		where: { email },
		select: { id: true, emailVerified: true },
	})
}

test.describe("Verification link belongs to the registering party", () => {
	test("a stranger's click does not verify; signing in to the account does", async ({ page }) => {
		const email = `verify-owner-${randomUUID().slice(0, 8)}@e2e.local`
		const user = await createTestUser({ email, password: REGISTRANT_PASSWORD, emailVerified: false })

		try {
			await requestVerification(page, email)
			await page.goto(await verificationLink(email))
			await expect(page.getByTestId("verify-sign-in-notice")).toBeVisible()
			expect((await userByEmail(email))?.emailVerified).toBe(false)

			await new LoginPage(page).login(email, REGISTRANT_PASSWORD)
			await expect
				.poll(async () => (await userByEmail(email))?.emailVerified, { timeout: 15000 })
				.toBe(true)
			await expect(page).toHaveURL("/")
		} finally {
			await deleteTestUser(user.id)
		}
	})

	test("a session of another account is refused", async ({ page }) => {
		const id = randomUUID().slice(0, 8)
		const target = await createTestUser({ email: `verify-target-${id}@e2e.local`, emailVerified: false })
		const other = await createTestUser({
			email: `verify-other-${id}@e2e.local`,
			password: REGISTRANT_PASSWORD,
		})

		try {
			await requestVerification(page, target.email)
			const link = await verificationLink(target.email)
			await loginAs(page, { email: other.email, password: REGISTRANT_PASSWORD })
			await page.goto(link)
			await expect(page.getByText(/belongs to a different account/i)).toBeVisible()
			expect((await userByEmail(target.email))?.emailVerified).toBe(false)
		} finally {
			await deleteTestUser(target.id)
			await deleteTestUser(other.id)
		}
	})

	test("an email-change link opened by the new mailbox's owner changes nothing", async ({
		page,
		browser,
		baseURL,
	}) => {
		const id = randomUUID().slice(0, 8)
		const user = await createTestUser({
			email: `verify-mover-${id}@e2e.local`,
			password: REGISTRANT_PASSWORD,
		})
		const victimEmail = `verify-moved-${id}@e2e.local`

		try {
			await loginAs(page, { email: user.email, password: REGISTRANT_PASSWORD })
			const settingsPage = new SettingsPage(page)
			await settingsPage.goto()
			await settingsPage.changeEmail(victimEmail, REGISTRANT_PASSWORD)
			await settingsPage.expectToastSuccess(/verification email sent/i)

			const victim = await newVisitor(browser, baseURL)
			await victim.goto(await verificationLink(victimEmail))
			await expect(victim.getByTestId("verify-sign-in-notice")).toBeVisible()
			await victim.context().close()
			expect(await userByEmail(victimEmail)).toBeNull()
		} finally {
			await deleteTestUser(user.id)
		}
	})

	test("password reset evicts the registrant's session, passkey and assistant", async ({
		page,
		browser,
		baseURL,
		forgotPasswordPage,
		resetPasswordPage,
	}) => {
		const email = `verify-evict-${randomUUID().slice(0, 8)}@e2e.local`
		const user = await createTestUser({ email, password: REGISTRANT_PASSWORD, emailVerified: false })
		const db = getPrisma()

		try {
			const registrant = await newVisitor(browser, baseURL)
			await loginAs(registrant, { email, password: REGISTRANT_PASSWORD })
			await db.passkey.create({
				data: {
					userId: user.id,
					publicKey: "planted",
					credentialID: randomUUID(),
					counter: 0,
					deviceType: "singleDevice",
					backedUp: false,
				},
			})
			await connectAssistant(user.id)
			expect(await countAssistantGrants(user.id)).toBe(3)

			await forgotPasswordPage.goto()
			await forgotPasswordPage.fillEmail(email)
			await forgotPasswordPage.submit()
			await page.goto(await mailedLink(email, "reset", /https?:\/\/\S*reset-password\S*/))
			await resetPasswordPage.fillPasswords(OWNER_PASSWORD, OWNER_PASSWORD)
			await resetPasswordPage.submit()
			await expect(resetPasswordPage.successHeading).toBeVisible()

			expect(await (await registrant.request.get("/api/auth/get-session")).json()).toBeNull()
			await registrant.context().close()
			expect(await db.passkey.count({ where: { userId: user.id } })).toBe(0)
			expect(await countAssistantGrants(user.id)).toBe(0)
		} finally {
			await deleteTestUser(user.id)
		}
	})
})
