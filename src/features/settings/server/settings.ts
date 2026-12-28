import { z } from "zod";
import {
	DEFAULT_EXHIBITOR_CONFIG,
	DEFAULT_FULL_PAPER_CONFIG,
	DEFAULT_ORAL_PRESENTATION_CONFIG,
	DEFAULT_POSTER_CONFIG,
	getDefaultSetting,
} from "@/features/settings/defaults";
import {
	SUPPORTED_FILE_EXTENSIONS,
	type SupportedFileExtension,
} from "@/features/settings/file-types";
import {
	type AppSettingsMap,
	SUBMISSION_TYPE_KEYS,
	SUBMISSION_TYPE_TO_KEY,
	type SubmissionLimits,
	type SubmissionTypeConfig,
	type SubmissionTypeKey,
} from "@/features/settings/types";
import type { SubmissionType } from "@/generated/prisma/enums";
import { prisma } from "@/shared/server/db.server";

const legacyScoringCriteria = z.array(z.string()).min(1);

function normalizeScoringCriteria(
	config: SubmissionTypeConfig,
): SubmissionTypeConfig {
	const legacy = legacyScoringCriteria.safeParse(config.scoringCriteria);
	if (!legacy.success) return config;
	return {
		...config,
		scoringCriteria: legacy.data.map((s) => ({ name: s, description: "" })),
	};
}

function normalizeAllowedExtensions(
	config: SubmissionTypeConfig,
): SubmissionTypeConfig {
	if (!Array.isArray(config.allowedExtensions)) return config;
	const supported = config.allowedExtensions.filter(
		(ext): ext is SupportedFileExtension =>
			// SAFETY: widening a const tuple only to test membership of an arbitrary string.
			(SUPPORTED_FILE_EXTENSIONS as readonly string[]).includes(ext),
	);
	// ponytail: single extension per type — collapse legacy multi-value configs
	// to the first element on read, so old ["pdf","docx"] data needs no migration.
	const single = supported.slice(0, 1);
	if (single.length === config.allowedExtensions.length) return config;
	return { ...config, allowedExtensions: single };
}

function normalizeSubmissionTypeConfig(
	config: SubmissionTypeConfig,
): SubmissionTypeConfig {
	return normalizeAllowedExtensions(normalizeScoringCriteria(config));
}

export async function getSetting<K extends keyof AppSettingsMap>(
	key: K,
): Promise<AppSettingsMap[K]> {
	const setting = await prisma.appSetting.findUnique({
		where: { key },
	});

	if (!setting) {
		return getDefaultSetting(key);
	}

	// SAFETY: appSetting rows are written only through setSetting, which types value by key.
	const value = setting.value as AppSettingsMap[K];

	if (
		// SAFETY: widening a const tuple only to test membership of an arbitrary string.
		(SUBMISSION_TYPE_KEYS as readonly string[]).includes(key) &&
		z.object({}).safeParse(value).success
	) {
		// SAFETY: guarded by the submission-type key check above.
		return normalizeSubmissionTypeConfig(
			value as SubmissionTypeConfig,
		) as AppSettingsMap[K];
	}

	return value;
}

export async function setSetting<K extends keyof AppSettingsMap>(
	key: K,
	value: AppSettingsMap[K],
): Promise<void> {
	await prisma.appSetting.upsert({
		where: { key },
		// SAFETY: every AppSettingsMap value is a JSON literal by construction.
		update: { value: value as object },
		create: {
			key,
			// SAFETY: every AppSettingsMap value is a JSON literal by construction.
			value: value as object,
		},
	});
}

export async function getSettings<K extends keyof AppSettingsMap>(
	keys: K[],
): Promise<Pick<AppSettingsMap, K>> {
	// Query settings individually to avoid Prisma enum validation issues with IN clause
	const settings = await Promise.all(
		keys.map((key) =>
			prisma.appSetting.findUnique({
				where: { key },
			}),
		),
	);

	// SAFETY: filled key by key in the loop below before it is returned.
	const result = {} as Pick<AppSettingsMap, K>;

	for (let i = 0; i < keys.length; i++) {
		const key = keys[i];
		const found = settings[i];
		// SAFETY: appSetting rows are written only through setSetting, which types value by key.
		result[key] = found
			? (found.value as AppSettingsMap[K])
			: getDefaultSetting(key);
	}

	return result;
}

export async function getSubmissionLimits(): Promise<SubmissionLimits> {
	const settings = await getSettings([
		"MIN_TITLE_LENGTH",
		"MAX_TITLE_LENGTH",
		"MIN_ABSTRACT_LENGTH",
		"MAX_ABSTRACT_LENGTH",
		"MIN_KEYWORDS",
		"MAX_KEYWORDS",
		"ENABLE_KEYWORDS",
	]);
	return {
		minTitleLength: settings.MIN_TITLE_LENGTH,
		maxTitleLength: settings.MAX_TITLE_LENGTH,
		minAbstractLength: settings.MIN_ABSTRACT_LENGTH,
		maxAbstractLength: settings.MAX_ABSTRACT_LENGTH,
		minKeywords: settings.MIN_KEYWORDS,
		maxKeywords: settings.MAX_KEYWORDS,
		enableKeywords: settings.ENABLE_KEYWORDS,
	};
}

export async function getSubmissionTypeConfigs(): Promise<{
	ORAL_PRESENTATION: SubmissionTypeConfig;
	POSTER: SubmissionTypeConfig;
	FULL_PAPER: SubmissionTypeConfig;
	EXHIBITOR: SubmissionTypeConfig;
}> {
	const keys: SubmissionTypeKey[] = [
		"SUBMISSION_TYPE_ORAL_PRESENTATION",
		"SUBMISSION_TYPE_POSTER",
		"SUBMISSION_TYPE_FULL_PAPER",
		"SUBMISSION_TYPE_EXHIBITOR",
	];

	const settings = await getSettings(keys);

	return {
		ORAL_PRESENTATION: normalizeSubmissionTypeConfig({
			...DEFAULT_ORAL_PRESENTATION_CONFIG,
			...settings.SUBMISSION_TYPE_ORAL_PRESENTATION,
		}),
		POSTER: normalizeSubmissionTypeConfig({
			...DEFAULT_POSTER_CONFIG,
			...settings.SUBMISSION_TYPE_POSTER,
		}),
		FULL_PAPER: normalizeSubmissionTypeConfig({
			...DEFAULT_FULL_PAPER_CONFIG,
			...settings.SUBMISSION_TYPE_FULL_PAPER,
		}),
		EXHIBITOR: normalizeSubmissionTypeConfig({
			...DEFAULT_EXHIBITOR_CONFIG,
			...settings.SUBMISSION_TYPE_EXHIBITOR,
		}),
	};
}

export async function isFileContentFormat(
	type: SubmissionType,
): Promise<boolean> {
	if (type === "INVITED") return false;
	const config = await getSetting(SUBMISSION_TYPE_TO_KEY[type]);
	return config.contentFormat === "FILE";
}

export async function getActiveSubmissionTypes(): Promise<
	Array<{
		type: "ABSTRACT" | "POSTER" | "FULL_PAPER";
		label: string;
		config: SubmissionTypeConfig;
	}>
> {
	const configs = await getSubmissionTypeConfigs();

	const result: Array<{
		type: "ABSTRACT" | "POSTER" | "FULL_PAPER";
		label: string;
		config: SubmissionTypeConfig;
	}> = [];

	if (configs.ORAL_PRESENTATION.isActive) {
		result.push({
			type: "ABSTRACT",
			label: "Oral Presentation",
			config: configs.ORAL_PRESENTATION,
		});
	}

	if (configs.POSTER.isActive) {
		result.push({
			type: "POSTER",
			label: "Poster",
			config: configs.POSTER,
		});
	}

	if (configs.FULL_PAPER.isActive) {
		result.push({
			type: "FULL_PAPER",
			label: "Full Paper",
			config: configs.FULL_PAPER,
		});
	}

	return result;
}
