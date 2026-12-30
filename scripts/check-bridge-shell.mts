/**
 * **Every bridge in every shipped park is one closed piece of masonry, bent
 * without a fold** — and the model it was bent from is the game's own.
 *
 * ```
 * pnpm run check:bridge-shell
 * ```
 *
 * Jim, 7 Dec 2026: one bridge model, authored once and bent by the game onto
 * every crossing (`src/world/train/bridgeDeform.ts`). Closure is meant to hold
 * by construction — the bend is one function of the model's own position —
 * and this is the measurement that it did, on the mesh each park drew:
 *
 * 1. **The model is current.** `art/blend/bridge_shell_build.py` stamps the
 *    hash of the canonical skeleton it modelled into the `.glb`; the game's
 *    canonical bridge (`bridgeCanonical.ts`) is hashed again here, and a model
 *    built from a skeleton the game no longer has is refused — rebuild it with
 *    `pnpm run blend:bridge-shell`.
 * 2. **Every bridge of every park** ({@link SUPPORTED_PARK_SEEDS}, each in its
 *    own process), at both its levels — the model up close and its far level
 *    (`src/world/train/bridgeLod.ts`): one piece, no open edge, no edge shared
 *    by more than two faces, no face turned over against the bend
 *    (`scripts/lib/bridge-shell-measure.mts`, the same measurement the procgen
 *    invariant makes).
 * 3. **The instrument, controlled on every park**: a fold and a hole made in
 *    that park's first bridge must both be seen, or the park's clean reading
 *    is reported as proving nothing.
 *
 * The old bridge — a swept shell, a coping strip and a kit of stones, before
 * 7 Dec 2026 — read 4 meshes, 148 pieces, 453 open edges and 171 edges shared
 * by more than two faces on seed 5, by an independent instrument
 * (`art/blend/bridge_shell_check.py` on `scripts/export-bridge-obj.mts`'s
 * export of main 676cba47); the bent bridge reads 1 piece, 0 open, 0 crowded
 * by the same instrument.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { SUPPORTED_PARK_SEEDS } from '../src/world/parkSeedPool.ts';
import { canonicalSkeleton } from './lib/bridgeCanonicalSkeleton.mts';
import { bridgeShellSkeletonSha } from '../src/art/models/bridgeShell.ts';
import { stones } from './lib/lateModels.mts';
import type { BridgeShellDocument } from './measure-bridge-shell.mts';

const started = performance.now();
const failures: string[] = [];

// 1. The model is the game's own.
const want = canonicalSkeleton().sha256;
const have = bridgeShellSkeletonSha(stones());
console.log(`check:bridge-shell — the model was built from skeleton ${have.slice(0, 12)}; the game's canonical bridge is ${want.slice(0, 12)}`);
if (want !== have) {
  failures.push(
    `the bridge model is stale: built from skeleton ${have.slice(0, 12)}, but the game's canonical bridge now hashes to ${want.slice(0, 12)}. ` +
      'Rebuild it: pnpm run blend:bridge-shell',
  );
}

// 2 and 3. Every park, each in a process of its own.
const seeds = [...new Set(SUPPORTED_PARK_SEEDS)].sort((a, b) => a - b);
const scratch = mkdtempSync(join(tmpdir(), 'bridge-shell-'));
const lanes = Math.max(2, Math.min(4, cpus().length));
const queue = [...seeds].reverse();
const run = promisify(execFile);
const docs: BridgeShellDocument[] = [];
try {
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (let seed = queue.pop(); seed !== undefined; seed = queue.pop()) {
        const out = join(scratch, `seed-${seed}.json`);
        await run(process.execPath, ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', 'scripts/measure-bridge-shell.mts'], {
          env: { ...process.env, LGP_SEED: String(seed), OUT: out },
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        });
        const doc = JSON.parse(readFileSync(out, 'utf8')) as BridgeShellDocument;
        if (doc.seed !== seed) throw new Error(`check:bridge-shell: asked for seed ${seed}, measured seed ${doc.seed}`);
        docs.push(doc);
      }
    }),
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
docs.sort((a, b) => a.seed - b.seed);

let bridgeCount = 0;
let worstCos = 1;
for (const doc of docs) {
  for (const name of doc.missing) failures.push(`seed ${doc.seed} ${name}: no bent shell drawn for this crossing — measured nothing there`);
  if (!doc.control?.passed) failures.push(`seed ${doc.seed}: the instrument failed its controls (${doc.control?.report ?? 'no bridge to run them on'}) — this park's reading proves nothing`);
  if (doc.bridges.length === 0) failures.push(`seed ${doc.seed}: no bridge measured`);
  for (const b of doc.bridges) {
    bridgeCount += 1;
    worstCos = Math.min(worstCos, b.worstCos);
    const ok = b.pieces === 1 && b.open === 0 && b.crowded === 0 && b.folded === 0;
    console.log(
      `  seed ${String(doc.seed).padStart(2)} ${b.name.padEnd(17)} ${ok ? 'ok  ' : 'FAIL'} ${b.triangles} triangles, ${b.pieces} piece, ${b.open} open, ` +
        `${b.crowded} crowded, ${b.folded} folded, least face cosine ${b.worstCos.toFixed(3)}`,
    );
    if (!ok) {
      failures.push(
        `seed ${doc.seed} ${b.name}: ${b.pieces} piece(s), ${b.open} open edge(s), ${b.crowded} crowded edge(s), ${b.folded} folded face(s)` +
          (b.firstFold ? ` (first at ${b.firstFold})` : ''),
      );
    }
  }
  console.log(`  seed ${String(doc.seed).padStart(2)} control: ${doc.control?.report ?? 'none'}`);
}

console.log(
  `\ncheck:bridge-shell — ${bridgeCount} bridge(s) over ${docs.length} park(s), least face cosine ${worstCos.toFixed(3)}, ` +
    `${((performance.now() - started) / 1000).toFixed(1)} s`,
);
if (failures.length > 0) {
  console.error(`\n✗ check:bridge-shell: ${failures.length} failure(s):\n${failures.map((f) => `  - ${f}`).join('\n')}`);
  process.exit(1);
}
console.log('✓ check:bridge-shell: every bridge is one closed, unfolded shell, bent from the current model');
