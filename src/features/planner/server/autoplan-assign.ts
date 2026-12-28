import { overlaps } from "./schedule-issues";

export interface AssignSession {
	startAt: Date;
	endAt: Date;
}

function sharesAuthor(a: Set<string>, b: Set<string>): boolean {
	const [small, big] = a.size < b.size ? [a, b] : [b, a];
	for (const k of small) if (big.has(k)) return true;
	return false;
}

interface Conflicts {
	/** 1 where two clusters share an author, by cluster. */
	shared: number[][];
	/** 1 where two sessions run at the same time, by session. */
	parallel: number[][];
}

function findConflicts(
	clusterKeys: Set<string>[],
	sessions: AssignSession[],
): Conflicts {
	return {
		shared: clusterKeys.map((a, i) =>
			clusterKeys.map((b, j) => (i !== j && sharesAuthor(a, b) ? 1 : 0)),
		),
		parallel: sessions.map((a) =>
			sessions.map((b) => (overlaps(a, b) ? 1 : 0)),
		),
	};
}

/** `load[i][s]`: clashes cluster i has when held in session s, the others staying put. */
function clashLoad(
	assign: number[],
	{ shared, parallel }: Conflicts,
): number[][] {
	return shared.map((sharedWith) =>
		parallel.map((parallelTo) =>
			assign.reduce((sum, s, k) => sum + sharedWith[k] * parallelTo[s], 0),
		),
	);
}

function findBestSwap(
	assign: number[],
	load: number[][],
	{ shared, parallel }: Conflicts,
): { i: number; j: number; delta: number } | null {
	let best: { i: number; j: number; delta: number } | null = null;
	for (let i = 0; i < assign.length; i++) {
		for (let j = i + 1; j < assign.length; j++) {
			const [a, b] = [assign[i], assign[j]];
			// i and j trade places, so their own clash stays; load counted it as changed.
			const own =
				shared[i][j] * (parallel[a][a] + parallel[b][b] - 2 * parallel[a][b]);
			const delta = load[i][b] - load[i][a] + load[j][a] - load[j][b] - own;
			if (delta < (best?.delta ?? 0)) best = { i, j, delta };
		}
	}
	return best;
}

function swapInPlace(
	assign: number[],
	load: number[][],
	{ shared, parallel }: Conflicts,
	i: number,
	j: number,
): void {
	const [a, b] = [assign[i], assign[j]];
	for (let k = 0; k < load.length; k++) {
		const moved = shared[k][i] - shared[k][j];
		if (moved === 0) continue;
		for (let s = 0; s < parallel.length; s++) {
			load[k][s] += moved * (parallel[s][b] - parallel[s][a]);
		}
	}
	assign[i] = b;
	assign[j] = a;
}

/** Reorders `assign` in place and returns the conflict count it settled at. */
function hillClimbInPlace(assign: number[], conflicts: Conflicts): number {
	const load = clashLoad(assign, conflicts);
	let cost = assign.reduce((sum, s, i) => sum + load[i][s], 0) / 2;
	while (cost > 0) {
		const best = findBestSwap(assign, load, conflicts);
		if (!best) break;
		swapInPlace(assign, load, conflicts, best.i, best.j);
		cost += best.delta;
	}
	return cost;
}

function mulberry32(seed: number): () => number {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function shuffledIndices(n: number, rng: () => number): number[] {
	const a = Array.from({ length: n }, (_, i) => i);
	for (let i = n - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

const RESTARTS = 20;

// Runs inside the web process: 100 sessions take well under a second. Fixed seed keeps
// proposals reproducible. Back-to-back within-buffer clashes stay advisory-only.
export function assignClustersToSessions(
	clusterKeys: Set<string>[],
	sessions: AssignSession[],
): number[] {
	const conflicts = findConflicts(clusterKeys, sessions);
	let best = clusterKeys.map((_, i) => i);
	let bestCost = hillClimbInPlace(best, conflicts);

	const rng = mulberry32(0x5eed);
	for (let r = 0; r < RESTARTS && bestCost > 0; r++) {
		const cand = shuffledIndices(clusterKeys.length, rng);
		const cost = hillClimbInPlace(cand, conflicts);
		if (cost < bestCost) {
			bestCost = cost;
			best = cand;
		}
	}

	return best;
}
