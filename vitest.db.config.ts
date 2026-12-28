import { defineConfig } from "vitest/config";

// A database per run, so parallel checkouts and sessions never share rows.
const base =
	process.env.TEST_PG_BASE ??
	"postgresql://suberus:suberus_dev_password@127.0.0.1:5432";
const database = `suberus_vitest_${process.pid}`;

export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: {
		include: ["test/db/**/*.test.ts"],
		globalSetup: ["test/db/global-setup.ts"],
		setupFiles: ["test/db/setup.ts"],
		fileParallelism: false,
		testTimeout: 30_000,
		provide: { pgBase: base, database },
		env: {
			DATABASE_URL: `${base}/${database}`,
			APP_BASE_URL: "http://localhost:3001",
			SMTP_HOST: "localhost",
			SMTP_PORT: "1",
			SMTP_FROM_EMAIL: "noreply@suberus.local",
			BULK_EMAIL_DELAY_SECONDS: "0",
			LOG_LEVEL: "error",
			AUTH_SECRET: "db-test-secret-that-is-at-least-32-chars",
		},
	},
});
