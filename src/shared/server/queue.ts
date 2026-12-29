import { PgBoss } from "pg-boss";
import { env } from "@/env.ts";
import { logger } from "@/logger.ts";

const QUEUES = [
	"extraction",
	"extraction-purge",
	"autoplan",
	"bulk-email",
	"bulk-email-orphans",
	"email",
	"announcement-publish",
	"submission-diff",
	"document-generate",
	"vat-id-purge",
] as const;

declare global {
	var __pgBoss: Promise<PgBoss> | undefined;
}

async function initBoss(): Promise<PgBoss> {
	const boss = new PgBoss({
		connectionString: env.DATABASE_URL,
		monitorIntervalSeconds: 30,
	});

	boss.on("error", (err: Error) => logger.error("[pg-boss] error:", err));

	await boss.start({ attempts: 10 });
	logger.info("[pg-boss] started");

	for (const q of QUEUES) {
		await boss.createQueue(q).catch(() => {});
	}

	// Lazy import keeps feature code out of this shared module; the cycle
	// (queue→workers→feature→queue) closes only here, so there's no init-order hazard.
	// fallow-ignore-next-line circular-dependency
	const { registerAllWorkers } = await import("@/pg-boss-workers");
	await registerAllWorkers(boss);

	return boss;
}

// On globalThis: the nitro boot plugin and the request path load separate copies of
// this module, and both must share one boss or every worker registers twice.
export function getBoss(): Promise<PgBoss> {
	globalThis.__pgBoss ??= initBoss().catch((err) => {
		globalThis.__pgBoss = undefined;
		throw err;
	});
	return globalThis.__pgBoss;
}

export interface QueueSendOptions {
	retryLimit?: number;
	retryDelay?: number;
	retryBackoff?: boolean;
	retryDelayMax?: number;
	expireInSeconds?: number;
	heartbeatSeconds?: number;
	/** Compared against the DB clock, not ours. */
	startAfter?: Date;
}

// pg-boss refreshes this itself, so a job orphaned by a restart is retried within
// minutes instead of after expireInSeconds. Above the longest event-loop block (autoplan).
const HEARTBEAT_SECONDS = 120;

/** Needs a worker registered with `includeMetadata`. */
export function isLastAttempt(job: {
	retryCount: number;
	retryLimit: number;
}): boolean {
	return job.retryCount >= job.retryLimit;
}

// A Shared service answers 503 when busy; background jobs back off and retry instead of failing.
export const SHARED_SERVICE_BATCH_RETRY = {
	retryLimit: 10,
	retryBackoff: true,
	retryDelayMax: 600,
} as const;

export async function ensureQueueAndSend<Data extends object>(
	name: string,
	data: Data,
	options?: QueueSendOptions,
): Promise<string | null> {
	logger.info(`[pg-boss] ensureQueueAndSend: ${name}`);
	const boss = await getBoss();
	logger.info(`[pg-boss] got boss, checking queue: ${name}`);
	const queue = await boss.getQueue(name);
	if (!queue) {
		logger.info(`[pg-boss] queue ${name} not found, creating...`);
		await boss.createQueue(name);
	}
	const jobId = await boss.send(name, data, {
		heartbeatSeconds: HEARTBEAT_SECONDS,
		...options,
	});
	logger.info(`[pg-boss] sent job ${jobId} to ${name}`);
	return jobId;
}
