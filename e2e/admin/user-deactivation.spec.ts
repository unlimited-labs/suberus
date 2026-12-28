import { randomUUID } from "node:crypto"
import { loginAs } from "../helpers/auth"
import { createTestUser, deleteTestUser, getPrisma } from "../helpers/test-db"
import { expect, test } from "./fixtures"

const PASSWORD = "Deactivated123!"

test("deactivation ends existing sessions and blocks sign-in until reactivated", async ({
	browser,
	baseURL,
	userDetailPage,
}) => {
	const user = await createTestUser({
		email: `deactivated-${randomUUID().slice(0, 8)}@e2e.local`,
		password: PASSWORD,
	})
	const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })

	try {
		const page = await context.newPage()
		await loginAs(page, { email: user.email, password: PASSWORD })
		const session = async () => (await page.request.get("/api/auth/get-session")).json()
		expect(await session()).not.toBeNull()

		await userDetailPage.goto(user.id)
		await userDetailPage.openActions()
		await userDetailPage.deactivateButton.click()
		await expect(userDetailPage.page.getByText("Inactive", { exact: true })).toBeVisible()

		expect(await session()).toBeNull()

		await page.goto("/login")
		await page.getByLabel("E-mail").fill(user.email)
		await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
		await page.getByLabel("Password", { exact: true }).press("Enter")
		await expect(page.getByText(/account has been deactivated/i)).toBeVisible()
		expect(await getPrisma().session.count({ where: { userId: user.id } })).toBe(0)

		await userDetailPage.openActions()
		await userDetailPage.activateButton.click()
		await expect(userDetailPage.page.getByText("Inactive", { exact: true })).toHaveCount(0)
		await loginAs(page, { email: user.email, password: PASSWORD })
	} finally {
		await context.close()
		await deleteTestUser(user.id)
	}
})
