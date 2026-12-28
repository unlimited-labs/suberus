import { execSync } from "node:child_process";
import pg from "pg";
import type { TestProject } from "vitest/node";

declare module "vitest" {
	export interface ProvidedContext {
		pgBase: string;
		database: string;
	}
}

async function admin(pgBase: string, sql: string) {
	const client = new pg.Client({ connectionString: `${pgBase}/postgres` });
	await client.connect();
	try {
		await client.query(sql);
	} finally {
		await client.end();
	}
}

export default async function setup(project: TestProject) {
	const pgBase = project.getProvidedContext().pgBase;
	const database = project.getProvidedContext().database;
	await admin(pgBase, `CREATE DATABASE "${database}"`);
	await admin(
		pgBase,
		`ALTER DATABASE "${database}" SET synchronous_commit = off`,
	);
	const drop = () =>
		admin(pgBase, `DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
	try {
		execSync("pnpm exec prisma migrate deploy", {
			stdio: "pipe",
			env: { ...process.env, DATABASE_URL: `${pgBase}/${database}` },
		});
	} catch (error) {
		await drop();
		throw error;
	}
	return drop;
}
