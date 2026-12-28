import latinize from "latinize";
import type { Prisma } from "@/generated/prisma/client";
import type { Author } from "@/shared/types/author";

function normalizeName(firstName: string, lastName: string): string {
	return `${latinize(firstName)} ${latinize(lastName)}`
		.trim()
		.toLowerCase()
		.replace(/\s+/g, " ");
}

/**
 * Replace a submission's canonical authors (delete + recreate), repoint
 * `presenterId`, and link authors to accounts. The clear-and-delete pair is a
 * no-op on a freshly created submission. Affiliations are upserted dedupe-by-name
 * and sequentially to avoid an intra-transaction race on the unique constraint.
 * Caller MUST run this inside a transaction.
 */
export async function replaceSubmissionAuthors(
	tx: Prisma.TransactionClient,
	submissionId: string,
	authorsInput: Author[],
): Promise<void> {
	const uniqueAffiliationNames = Array.from(
		new Set(
			authorsInput.flatMap((a) => (a.affiliationId ? [] : [a.affiliationName])),
		),
	);
	const affiliationByName = new Map<string, string>();
	for (const name of uniqueAffiliationNames) {
		const affiliation = await tx.affiliation.upsert({
			where: { name },
			update: {},
			create: { name },
		});
		affiliationByName.set(name, affiliation.id);
	}
	const authorAffiliations = authorsInput.map((a) => {
		if (a.affiliationId) return a.affiliationId;
		const id = affiliationByName.get(a.affiliationName);
		if (!id) {
			throw new Error(`Affiliation upsert missing for "${a.affiliationName}"`);
		}
		return id;
	});

	const linkedBefore = await tx.submissionAuthor.findMany({
		where: { submissionId, userId: { not: null } },
		select: { email: true, userId: true },
	});

	// Clear presenter reference before deleting authors (FK constraint)
	await tx.submission.update({
		where: { id: submissionId },
		data: { presenterId: null },
	});

	await tx.submissionAuthor.deleteMany({ where: { submissionId } });

	const authors = await Promise.all(
		authorsInput.map(async (author, index) =>
			tx.submissionAuthor.create({
				data: {
					submissionId,
					firstName: author.firstName,
					lastName: author.lastName,
					email: author.email,
					affiliationId: authorAffiliations[index],
					orderIndex: index,
					isPresenter: author.isPresenter,
				},
			}),
		),
	);

	const presenter = authors.find((a) => a.isPresenter);
	if (presenter) {
		await tx.submission.update({
			where: { id: submissionId },
			data: { presenterId: presenter.id },
		});
	}

	await linkAuthorsToAccounts(tx, submissionId, authors, linkedBefore);
}

interface AuthorRow {
	id: string;
	email: string;
	firstName: string;
	lastName: string;
}

async function linkAuthorsToAccounts(
	tx: Prisma.TransactionClient,
	submissionId: string,
	authors: AuthorRow[],
	linkedBefore: { email: string; userId: string | null }[],
): Promise<void> {
	const accounts = await tx.user.findMany({
		where: {
			email: { in: authors.map((a) => a.email), mode: "insensitive" },
			emailVerified: true,
		},
		select: { id: true, email: true },
	});
	// Links from before the edit survive a later change of the account's address.
	const accountByEmail = new Map([
		...linkedBefore.map((a) => [a.email.toLowerCase(), a.userId] as const),
		...accounts.map((u) => [u.email.toLowerCase(), u.id] as const),
	]);
	const accountOf = (a: AuthorRow) => accountByEmail.get(a.email.toLowerCase());

	const { user: submitter } = await tx.submission.findUniqueOrThrow({
		where: { id: submissionId },
		select: { user: { select: { id: true, firstName: true, lastName: true } } },
	});
	const links = authors.flatMap((a) => {
		const userId = accountOf(a);
		return userId ? [{ id: a.id, userId }] : [];
	});

	// Link the submitter's own author row even when they entered another e-mail.
	// Only when exactly one unlinked author carries the name (avoid namesakes).
	// Safe: the submitter already has access.
	if (!links.some((l) => l.userId === submitter.id)) {
		const target = normalizeName(
			submitter.firstName ?? "",
			submitter.lastName ?? "",
		);
		const namesakes = authors.filter(
			(a) => !accountOf(a) && normalizeName(a.firstName, a.lastName) === target,
		);
		if (target && namesakes.length === 1) {
			links.push({ id: namesakes[0].id, userId: submitter.id });
		}
	}

	for (const { id, userId } of links) {
		await tx.submissionAuthor.update({ where: { id }, data: { userId } });
	}
}
