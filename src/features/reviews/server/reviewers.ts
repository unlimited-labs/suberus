import { personName } from "@/shared/lib/person-name";
import { prisma } from "@/shared/server/db.server";

export interface ReviewerUser {
	id: string;
	name: string;
	email: string;
}

export async function getReviewerUsers(): Promise<ReviewerUser[]> {
	const users = await prisma.user.findMany({
		where: {
			role: {
				in: ["REVIEWER", "EDITOR", "ADMIN"],
			},
			isActive: true,
		},
		select: {
			id: true,
			firstName: true,
			lastName: true,
			email: true,
		},
		orderBy: { firstName: "asc" },
	});

	return users.map((user) => ({
		id: user.id,
		name: personName(user) || user.email,
		email: user.email,
	}));
}
