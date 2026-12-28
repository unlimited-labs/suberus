import { afterAll, beforeEach, vi } from "vitest";
import { prisma } from "@/shared/server/db.server";

// Only what leaves the process is faked; constraints and transactions are real.
vi.mock("@/shared/server/email", async (original) => ({
	...(await original<typeof import("@/shared/server/email")>()),
	sendEmail: vi.fn(async () => true),
	sendRawEmail: vi.fn(async () => {}),
}));
vi.mock("@/shared/server/storage", async (original) => ({
	...(await original<typeof import("@/shared/server/storage")>()),
	uploadFile: vi.fn(async () => {}),
	deleteFile: vi.fn(async () => {}),
	fileExists: vi.fn(async () => true),
}));
vi.mock("@/shared/server/queue", async (original) => ({
	...(await original<typeof import("@/shared/server/queue")>()),
	ensureQueueAndSend: vi.fn(async () => "job"),
}));

beforeEach(async () => {
	vi.clearAllMocks();
	const tables = await prisma.$queryRaw<{ name: string }[]>`
		SELECT quote_ident(tablename) AS name FROM pg_tables
		WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
	// DELETE with foreign keys off: TRUNCATE of every table takes seconds per test.
	await prisma.$transaction([
		prisma.$executeRaw`SET LOCAL session_replication_role = replica`,
		...tables.map((t) => prisma.$executeRawUnsafe(`DELETE FROM ${t.name}`)),
	]);
});

afterAll(() => prisma.$disconnect());
