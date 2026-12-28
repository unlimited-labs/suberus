import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

// Verbosity + Erosion, per https://earendil.com/posts/measuring-code-sloppiness/
// The article's ast-grep heuristics were never published, so absolute values are
// NOT comparable to its 0.15/0.33 and 0.31/0.68 bands — track the trend instead.

const NULL_DEVICE = process.platform === "win32" ? "NUL" : "/dev/null";
const BASELINE_PATH = "sloppiness-baseline.json";
const EXCLUDED = [/^src\/routeTree\.gen\.ts$/, /^src\/generated\//, /^src\/shared\/ui\//];
const isTest = (p: string) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(p);
const inScope = (p: string) => p.startsWith("src/") && !EXCLUDED.some((r) => r.test(p));

// fallow and oxlint both exit non-zero when they report anything; stdout still holds the report.
function run(cmd: string, args: string[]): string {
	try {
		return execSync(`${cmd} ${args.join(" ")} 2>${NULL_DEVICE}`, {
			encoding: "utf8",
			maxBuffer: 256 << 20,
		});
	} catch (error) {
		const stdout = (error as { stdout?: string }).stdout;
		if (typeof stdout === "string" && stdout) return stdout;
		throw error;
	}
}

// fallow emits NDJSON with a leading agent-environment notice record.
function fallowJson(args: string[]): Record<string, unknown> {
	const out = run("fallow", [...args, "--format", "json"]);
	for (const line of out.split("\n")) {
		if (!line.trim()) continue;
		const parsed: unknown = JSON.parse(line);
		if (parsed && typeof parsed === "object" && "kind" in parsed) {
			// SAFETY: guarded above — object carrying fallow's `kind` discriminator.
			return parsed as Record<string, unknown>;
		}
	}
	throw new Error(`no fallow result record in: ${args.join(" ")}`);
}

type Report<T> = { rule: string; details: T };
type Finding = { path: string; cyclomatic: number; line_count: number };
type CloneInstance = { file: string; start_line: number; end_line: number };

// Tests are excluded from the gated count only: growing them is the outcome we want.
function sloc(): { all: number; nonTest: number } {
	const files = run("git", ["ls-files", "src"]).split("\n").map((f) => f.trim()).filter(inScope);
	let all = 0;
	let nonTest = 0;
	for (const file of files) {
		let lines = 0;
		for (const line of readFileSync(file, "utf8").split("\n")) if (line.trim()) lines++;
		all += lines;
		if (!isTest(file)) nonTest += lines;
	}
	return { all, nonTest };
}

function erosion(): { value: number; hot: number; total: number } {
	const health = fallowJson([
		"health", "--complexity",
		"--max-cyclomatic", "0", "--max-cognitive", "65535", "--max-crap", "100000",
	]);
	// SAFETY: fallow v4 report — high-cyclomatic-complexity details carry path/cyclomatic/line_count.
	const findings = (health.findings as Report<Finding>[])
		.filter((f) => f.rule === "high-cyclomatic-complexity")
		.map((f) => f.details)
		.filter((f) => inScope(f.path));
	const mass = (f: Finding) => f.cyclomatic * Math.sqrt(Math.max(f.line_count, 1));
	const total = findings.reduce((sum, f) => sum + mass(f), 0);
	const hot = findings.filter((f) => f.cyclomatic > 10).reduce((sum, f) => sum + mass(f), 0);
	return { value: hot / total, hot, total };
}

function flaggedLines(): { lines: Set<string>; cloneLines: number; lintLines: number } {
	const dupes = fallowJson([
		"duplication", "--min-occurrences", "2", "--min-lines", "5", "--min-tokens", "50",
	]);
	const lines = new Set<string>();
	// SAFETY: fallow v4 report — code-duplication details carry instances[] with file/start_line/end_line.
	for (const { details } of dupes.findings as Report<{ instances: CloneInstance[] }>[]) {
		for (const i of details.instances) {
			if (!inScope(i.file)) continue;
			for (let n = i.start_line; n <= i.end_line; n++) lines.add(`${i.file}:${n}`);
		}
	}
	const cloneLines = lines.size;

	const lint = run("oxlint", ["-c", "oxlint.verbosity.jsonc", "--format", "unix", "src"]);
	for (const line of lint.split("\n")) {
		const match = /^(.+?):(\d+):\d+:/.exec(line.trim());
		if (match && inScope(match[1].replaceAll("\\", "/"))) {
			lines.add(`${match[1].replaceAll("\\", "/")}:${match[2]}`);
		}
	}
	return { lines, cloneLines, lintLines: lines.size - cloneLines };
}

type Baseline = { hotMass: number; cloneLines: number; locNonTest: number };

const loc = sloc();
const e = erosion();
const v = flaggedLines();
const current: Baseline = {
	hotMass: Math.round(e.hot),
	cloneLines: v.cloneLines,
	locNonTest: loc.nonTest,
};
const pct = (n: number) => n.toFixed(3);

console.log(`scope        src/ minus generated + shared/ui — ${loc.all} non-blank lines`);
console.log(`verbosity    ${pct(v.lines.size / loc.all)}  (${v.cloneLines} clone + ${v.lintLines} lint lines)`);
console.log(`erosion      ${pct(e.value)}  (CC>10 mass ${current.hotMass} of ${e.total.toFixed(0)})`);

if (!existsSync(BASELINE_PATH)) process.exit(0);

// SAFETY: every key is checked to be a number below; a bad file exits non-zero.
const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as Partial<
	Record<keyof Baseline, unknown>
>;

// Only the two sloppiness numerators gate. locNonTest is reported, never enforced:
// a codebase that grows is not a codebase that got sloppy, and a gate that fires
// on every feature branch gets switched off.
const GATED = ["hotMass", "cloneLines"] as const;

let regressed = false;
console.log("");
for (const key of ["hotMass", "cloneLines", "locNonTest"] as const) {
	const previous = baseline[key];
	if (typeof previous !== "number") {
		console.error(`${BASELINE_PATH} is missing a numeric \`${key}\`.`);
		process.exit(1);
	}
	const delta = current[key] - previous;
	const sign = delta > 0 ? "+" : "";
	const gated = GATED.some((k) => k === key);
	console.log(
		`${key.padEnd(12)} ${current[key]}  (${sign}${delta} vs baseline ${previous})${gated ? "" : "  [reported only]"}`,
	);
	if (gated && delta > 0) regressed = true;
}
if (regressed) {
	console.error(
		`
Above baseline. Cut the numerator, or re-baseline in ${BASELINE_PATH} and say why there.`,
	);
	process.exit(1);
}
