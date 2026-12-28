import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	executeBulkAction,
	getUserById,
	getUsers,
	markConfiguredFeePaid,
	patchUser,
} from "@/features/users/server/users";
import { prisma } from "@/shared/server/db.server";
import { createUser } from "./fixtures";

const FEE_TYPES = [
	{ id: "f", name: "Full", amount: 250 },
	{ id: "s", name: "Student", amount: 100 },
];

beforeEach(async () => {
	await prisma.appSetting.createMany({
		data: [
			{ key: "FEE_TYPES", value: FEE_TYPES },
			{ key: "FEE_CURRENCY", value: "PLN" },
		],
	});
});

const markFee = async (userIds: string[], feeType = "Full") => {
	const admin = await createUser("ADMIN");
	return executeBulkAction(
		{ action: "mark_fee", userIds, feeType },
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

	it("keeps a payment someone else records while it runs", async () => {
		const { id } = await createUser();
		await prisma.fee.create({ data: { userId: id, paid: false } });
		let bulk: ReturnType<typeof markFee> | undefined;

		await prisma.$transaction(async (tx) => {
			await tx.fee.update({
				where: { userId: id },
				data: { paid: true, type: "Student", amount: 100 },
			});
			bulk = markFee([id]);
			await vi.waitFor(async () => {
				const waiting = await prisma.$queryRaw<unknown[]>`
					SELECT 1 FROM pg_stat_activity
					WHERE datname = current_database() AND wait_event_type = 'Lock'`;
				expect(waiting).toHaveLength(1);
			});
		});

		expect(await bulk).toMatchObject({ updated: 0, skipped: 1 });
		expect((await getUserById(id))?.fee).toMatchObject({
			type: "Student",
			amount: 100,
		});
	});
});

it("takes the amount and currency from the settings, not from the caller", async () => {
	const [one, many, admin] = [
		await createUser(),
		await createUser(),
		await createUser("ADMIN"),
	];
	const request = { feeType: "Full", feeAmount: -5000, feeCurrency: "XYZ" };

	await patchUser({ id: one.id, markFeePaid: true, ...request }, admin);
	await executeBulkAction(
		{ action: "mark_fee", userIds: [many.id], ...request },
		admin,
	);

	for (const { id } of [one, many]) {
		expect((await getUserById(id))?.fee).toMatchObject({
			paid: true,
			type: "Full",
			amount: 250,
			currency: "PLN",
		});
	}
});

it("refuses a fee type that is not configured and changes nothing", async () => {
	const { id } = await createUser();
	const admin = await createUser("ADMIN");

	await expect(
		patchUser(
			{ id, isActive: false, markFeePaid: true, feeType: "Made up" },
			admin,
		),
	).rejects.toMatchObject({ status: 400 });
	await expect(markFee([id], "Made up")).rejects.toMatchObject({ status: 400 });

	expect(await getUserById(id)).toMatchObject({ isActive: true, fee: null });
});

it("corrects the type of one person's paid fee", async () => {
	const { id } = await createUser();
	await markFee([id]);

	await markConfiguredFeePaid({ id, feeType: "Student" });

	expect((await getUserById(id))?.fee).toMatchObject({
		paid: true,
		type: "Student",
		amount: 100,
	});
});
