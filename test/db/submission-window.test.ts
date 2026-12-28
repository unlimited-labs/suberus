import { expect, it } from "vitest";
import { checkSubmissionWindow } from "@/features/submissions/server/create-submission";
import { prisma } from "@/shared/server/db.server";
import { createUser } from "./fixtures";

const set = (key: string, value: string | boolean) =>
	prisma.appSetting.create({ data: { key, value } });

it("is open by default", async () => {
	expect(await checkSubmissionWindow((await createUser()).id)).toBeNull();
});

it.each([
	["SUBMISSIONS_LOCKED", true],
	["SUBMISSION_DEADLINE", "2020-01-01"],
])("%s closes it, except for a user allowed to be late", async (key, value) => {
	await set(key, value);
	const user = await createUser();
	expect(await checkSubmissionWindow(user.id)).toEqual(expect.any(String));

	await prisma.user.update({
		where: { id: user.id },
		data: { allowLateSubmission: true },
	});
	expect(await checkSubmissionWindow(user.id)).toBeNull();
});
