/**
 * **Drawn is solid: walk her at every solid and see where she stops.**
 *
 * For every solid in the physics world (`lib/physicsSolids.mts`: not a
 * sensor, not one of the crowd, not moving, not the ground), she is stood a
 * few metres off on eight bearings and walked straight at its middle with
 * the Rapier character body (`lib/march.mts`). A walk is **through** when her
 * capsule gets more than 5 cm inside the collider — something the
 * controller does not stop her on. `onto`, `under`, `stopped` are the right
 * answers; the library's header says what each means.
 *
 * It used to march at the old engine's footprints and ask whether a physics
 * solid stood there. Those footprints are gone wherever a builder makes its
 * solids from its drawing, so the targets are the physics world's own; that
 * the drawing is covered is each area's own probe (`open-park-drawn.mts`,
 * `stalls.mts` §0, `castle.mts`, …), measured against the drawing.
 *
 * `--control` takes each marched solid out of the physics world while she is
 * walked at it (and nothing else: the floor under her stays), so every walk
 * with a floor must come out **through** (or **under**, for what is
 * overhead): proof the instrument can see a missing solid. A few still stop,
 * against a neighbour (a pillar beside a wall).
 *
 * Options: `--per-kind=N` (default 6) solids of each kind; `--kind=text` only
 * kinds containing `text`; `--owner=text` likewise; `--bearings=N` (default
 * 8); `--list` prints every walk that went through.
 *
 * Seed 5 (the harness's default park).
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { physicsSolids } from './lib/physicsSolids.mts';
import { march, report } from './lib/march.mts';

const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const flag = (name: string): boolean => process.argv.includes(`--${name}`);
const KIND = arg('kind');
const OWNER = arg('owner');
const CONTROL = flag('control');

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
// People are not what this measures: a child of the crowd standing by a wall
// would stop a walk the wall itself might not.
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  if (what.startsWith('child: ') || what.startsWith('companion: ')) c.setEnabled(false);
});
const { solids, unread } = physicsSolids(
  physics,
  (owner, kind) => kind !== 'ground' && (!KIND || kind.includes(KIND)) && (!OWNER || owner.includes(OWNER)),
);
physics.stepWorld();
const result = march(physics, solids, { perKind: Number(arg('per-kind') ?? 6), bearings: Number(arg('bearings') ?? 8), control: CONTROL });
const kinds = new Set(solids.map((s) => `${s.owner}: ${s.kind}`)).size;
const sum = report(result, `${CONTROL ? 'CONTROL (each solid taken out as she walks at it): ' : ''}${solids.length} solids, ${kinds} kinds${unread ? ` (${unread} with bounds it cannot read)` : ''}; `, flag('list'));
if (!CONTROL && sum.through > 0) process.exitCode = 1;
if (CONTROL && sum.through === 0) process.exitCode = 1;
