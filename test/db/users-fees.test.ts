import { describe, expect, it } from "vitest";
import {
	executeBulkAction,
	getUserById,
	getUsers,
	markConfiguredFeePaid,
} from "@/features/users/server/users";
import { prisma } from "@/shared/server/db.server";
import { createUser } from "./fixtures";

const markFee = async (userIds: string[]) => {
	const admin = await createUser("ADMIN");
	return executeBulkAction(
		{
			action: "mark_fee",
			userIds,
			feeType: "Full",
			feeAmount: 250,
			feeCurrency: "EUR",
		},
		{ id: admin.id, role: "ADMIN" },
	);
};

describe("bulk fee marking", () => {
	it("skips people who already paid and keeps their payment", async () => {
		const [student, unmarked, fresh] = [
			await createUser(),
			await createUser(),
			await createUser(),
		];
		const paidAt = new Date("2027-03-01T09:00:00Z");
		await prisma.fee.create({
			data: {
				userId: student.id,
				paid: true,
				type: "Student",
				amount: 100,
				paidAt,
			},
		});
		await prisma.fee.create({
			data: { userId: unmarked.id, paid: false, type: "Student", amount: 100 },
		});

		expect(await markFee([student.id, unmarked.id, fresh.id])).toEqual({
			success: true,
			updated: 2,
			skipped: 1,
		});

		expect((await getUserById(student.id))?.fee).toMatchObject({
			paid: true,
			type: "Student",
			amount: 100,
			paidAt,
		});
		const { users } = await getUsers({ feePaid: true });
		expect(
			users.flatMap((u) => (u.fee?.type === "Full" ? [u.id] : [])).sort(),
		).toEqual([unmarked.id, fresh.id].sort());
		const logged = await prisma.activityLog.findMany({
			where: { type: "FEE_MARKED_PAID" },
			select: { userId: true },
		});
		expect(logged.map((l) => l.userId).sort()).toEqual(
			[unmarked.id, fresh.id].sort(),
		);
	});
});

it("corrects the type of one person's paid fee", async () => {
	const { id } = await createUser();
	await markFee([id]);
	await prisma.appSetting.create({
		data: {
			key: "FEE_TYPES",
			value: [{ id: "s", name: "Student", amount: 100, allowOnline: false }],
		},
	});

	await markConfiguredFeePaid({ id });

	expect((await getUserById(id))?.fee).toMatchObject({
		paid: true,
		type: "Student",
		amount: 100,
	});
});
