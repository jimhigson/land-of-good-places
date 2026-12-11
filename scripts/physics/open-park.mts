/**
 * **Drawn is solid in the open park: every solid outside, walked at.**
 *
 * The open park's share of `marches.mts` (`lib/march.mts`): every physics
 * solid the park outside owns — the park's own, the boundary wall's and the
 * booths' — walked at from a few metres off on eight bearings with the
 * Rapier character body. **through** is her capsule more than 5 cm inside
 * the collider, which sees a 10 cm fence or a 12 cm lamp post as surely as
 * a wall (the old footprint-depth test this replaced could not: its control
 * called every lamp post, fence and garden wall `stopped` with no solids at
 * all).
 *
 * Whether those solids cover the *drawing* is `open-park-drawn.mts` (posts,
 * leaning as drawn) and `stalls.mts` §0 (every shadow-casting mesh of the
 * booths); this is whether each solid stops her.
 *
 * `--control` takes each solid out while she is walked at it (its floor and
 * neighbours stay), so every walk that reaches it must come out **through**
 * or **under**.
 *
 * Options: `--per-kind=N` (default 6), `--kind=text`, `--bearings=N`,
 * `--list`.
 *
 * Seed 5 (the harness's default park).
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { physicsSolids } from './lib/physicsSolids.mts';
import { march, report } from './lib/march.mts';

const argOf = (name: string): string | undefined => {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found === undefined ? undefined : found.slice(name.length + 3);
};
const flag = (name: string): boolean => process.argv.includes(`--${name}`);
const KIND = argOf('kind');
const CONTROL = flag('control');
/** Who owns the park outside's solids. */
const OUTSIDE = new Set(['park', 'boundary wall', 'booth']);

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  if (what.startsWith('child: ') || what.startsWith('companion: ')) c.setEnabled(false);
});
const { solids, unread } = physicsSolids(physics, (owner, kind) => OUTSIDE.has(owner) && kind !== 'ground' && (KIND === undefined || kind.includes(KIND)));
physics.stepWorld();
const result = march(physics, solids, { perKind: Number(argOf('per-kind') ?? 6), bearings: Number(argOf('bearings') ?? 8), control: CONTROL });
const kinds = new Set(solids.map((s) => `${s.owner}: ${s.kind}`)).size;
const sum = report(result, `${CONTROL ? 'CONTROL (each solid taken out as she walks at it): ' : ''}${solids.length} solids, ${kinds} kinds${unread ? ` (${unread} with bounds it cannot read)` : ''}; `, flag('list'));
// The march itself fails nothing; this does, so a run can gate.
if (!CONTROL && sum.through > 0) process.exitCode = 1;
if (CONTROL && sum.through === 0) process.exitCode = 1;
