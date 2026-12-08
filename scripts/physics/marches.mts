/**
 * **Drawn is solid: walk her at every solid and see where she stops.**
 *
 * For every solid today's engine knows (`CollisionWorld.forEachSolid`, the
 * list of things the park says are solid), she is stood a few metres off on
 * eight bearings and walked straight at its middle with the Rapier character
 * body. Each walk ends one of three ways:
 *
 * - **stopped** — she never got her middle into its footprint: something in
 *   the physics world was in the way;
 * - **onto** — she got over it with her feet at its top: it is low enough to
 *   step up on, and she did;
 * - **through** — her middle went well into its footprint below its top:
 *   nothing in the physics world is there. Either the builder has not yet
 *   made that solid from its drawing, or its drawing is not where the old
 *   footprint said.
 *
 * Walks with no floor under the start (a room whose floor is not made yet)
 * are counted apart, as **no floor**.
 *
 * `--control` takes the marched kinds' own solids out of the physics world
 * first (and nothing else: the floors stay), so walks must come out
 * **through**: proof the instrument can see a missing solid. A few still
 * stop, against a neighbour of another kind (a pillar beside a wall).
 *
 * **What it can and cannot see.** It measures against the old engine's
 * footprints, so it answers "is anything there at all?" well and "is the
 * drawing where the footprint was?" not at all (a leaning tower, a plumb
 * post). It cannot call a solid thinner than its 0.25 m depth test (a
 * counter, a rail) **through**: each area's own probe (`castle.mts`,
 * `stalls.mts`, `open-park-drawn.mts`, …) measures those against the
 * drawing. Her middle is taken along her own up.
 *
 * Options: `--per-kind=N` (default 6) solids of each kind; `--kind=text` only
 * kinds containing `text`; `--owner=text` likewise; `--bearings=N` (default
 * 8); `--list` prints every walk that went through.
 *
 * Seed 5 (the harness's default park).
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { upFor } from '../../src/world/up.ts';
import type { SolidView } from '../../src/world/Collision.ts';

const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const flag = (name: string): boolean => process.argv.includes(`--${name}`);
const PER_KIND = Number(arg('per-kind') ?? 6);
const BEARINGS = Number(arg('bearings') ?? 8);
const KIND = arg('kind');
const OWNER = arg('owner');
const CONTROL = flag('control');
const LIST = flag('list');
const DT = 1 / 60;
const WALK = 7.4;
/** How far into the old footprint her middle must get to count as through, metres. */
const THROUGH = 0.25;
/**
 * Her feet start this far above the floor found under them: high enough
 * that a floor which leans (the castle's roof deck) does not already hold
 * her capsule at the start, low enough that the first frame lands her.
 */
const START_LIFT = 0.15;

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
// People are not what this measures: a child of the crowd standing by a wall
// would stop a walk the wall itself might not.
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  if (what.startsWith('child: ') || what.startsWith('companion: ')) c.setEnabled(false);
});
physics.stepWorld();
const solids: SolidView[] = [];
park.world.collision.forEachSolid((s) => {
  if (s.moving) return;
  if (KIND && !s.kind.includes(KIND)) return;
  if (OWNER && !s.owner.includes(OWNER)) return;
  solids.push(s);
});
// The control takes out exactly what is measured — every physics solid
// labelled as one of the marched kinds — and leaves everything else, the
// floors they stand on included. Every walk with a floor must then go through.
if (CONTROL) {
  const kinds = new Set(solids.map((s) => s.kind));
  let off = 0;
  physics.world.forEachCollider((c) => {
    const info = physics.infoOf(c);
    if (info && kinds.has(info.what)) {
      c.setEnabled(false);
      off += 1;
    }
  });
  physics.stepWorld();
  console.log(`control: ${off} physics solids of the ${kinds.size} marched kinds taken out`);
}
const byKind = new Map<string, SolidView[]>();
for (const s of solids) {
  const key = `${s.owner}: ${s.kind || '(no kind)'}`;
  const list = byKind.get(key) ?? [];
  list.push(s);
  byKind.set(key, list);
}

const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'marcher');
const up = new Vector3();
const R = physics.R;

/** The floor under (x, z) near height `guess`, from the physics world; NaN if none. */
function floorAt(x: number, z: number, guess: number): Vector3 | null {
  upFor(x, guess, z, up);
  const from = { x: x + up.x * 3, y: guess + up.y * 3, z: z + up.z * 3 };
  const hit = physics.world.castRay(new R.Ray(from, { x: -up.x, y: -up.y, z: -up.z }), 14, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  // Where the ray landed, not (x, z): along a leaning up the ray drifts
  // sideways the further down it goes, and the start is where it found floor.
  return hit ? new Vector3(from.x - up.x * hit.timeOfImpact, from.y - up.y * hit.timeOfImpact, from.z - up.z * hit.timeOfImpact) : null;
}

/** Is her capsule clear of everything with its feet at (x, y, z)? */
function clearAt(x: number, y: number, z: number): boolean {
  body.place(x, y + START_LIFT, z);
  let blocked = false;
  physics.world.intersectionsWithShape(
    body.collider.translation(),
    body.collider.rotation(),
    body.collider.shape,
    () => {
      blocked = true;
      return false;
    },
    R.QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    body.collider,
  );
  return !blocked;
}

const _middle = new Vector3();
/** Her middle: half her height up from her feet along her own up. */
function middleOf(walker: CharacterBody): Vector3 {
  return _middle.copy(walker.feet).addScaledVector(walker.up, KID_HEIGHT / 2);
}

type Outcome = 'stopped' | 'onto' | 'through' | 'no floor' | 'no clear start';
const totals = new Map<string, Record<Outcome, number>>();
const throughs: string[] = [];
const started = performance.now();

for (const [key, list] of [...byKind].sort((a, b) => a[0].localeCompare(b[0]))) {
  const tally: Record<Outcome, number> = { stopped: 0, onto: 0, through: 0, 'no floor': 0, 'no clear start': 0 };
  totals.set(key, tally);
  const step = Math.max(1, Math.floor(list.length / PER_KIND));
  for (let i = 0; i < list.length && i / step < PER_KIND; i += step) {
    const s = list[i]!;
    const cx = s.centreX;
    const cz = s.centreZ;
    const base = s.baseAt(cx, cz);
    const top = s.topAt(cx, cz);
    for (let b = 0; b < BEARINGS; b += 1) {
      const a = (b / BEARINGS) * Math.PI * 2 + 0.1;
      let outcome: Outcome = 'no floor';
      for (const off of [s.reach + 1.6, s.reach + 2.6, s.reach + 3.6]) {
        const sx = cx + Math.sin(a) * off;
        const sz = cz + Math.cos(a) * off;
        // Solids standing on the ground have no base of their own: look down from their top.
        // Solids standing on the ground have no base of their own: look down
        // from their top. (A start under an overhang — an awning, a brace —
        // then starts on its roof and walks off it: a known blind spot.)
        const floor = floorAt(sx, sz, Number.isFinite(base) ? base : top);
        if (!floor) continue;
        if (!clearAt(floor.x, floor.y, floor.z)) {
          outcome = 'no clear start';
          continue;
        }
        body.place(floor.x, floor.y + START_LIFT, floor.z);
        const seconds = (off + s.reach + 2) / WALK;
        outcome = 'stopped';
        for (let t = 0; t < seconds; t += DT) {
          const dx = cx - body.feet.x;
          const dz = cz - body.feet.z;
          const d = Math.hypot(dx, dz) || 1;
          body.velocity.set((dx / d) * WALK, 0, (dz / d) * WALK);
          body.move(DT);
          physics.step();
          // Her middle along her own up, not plumb over her feet: out in the
          // park up leans 17-22°, and her middle is 0.3-0.4 m to one side.
          const middle = middleOf(body);
          const depth = s.depthAt(middle.x, middle.z, middle.y);
          if (depth > THROUGH) {
            outcome = body.feet.y >= s.topAt(body.feet.x, body.feet.z) - 0.1 ? 'onto' : 'through';
            if (outcome === 'through') break;
          }
        }
        if (outcome === 'through') throughs.push(`${key} at (${cx.toFixed(2)}, ${cz.toFixed(2)}) top ${(top - base).toFixed(2)} m, from bearing ${b}`);
        break;
      }
      tally[outcome] += 1;
    }
  }
}

const sum: Record<Outcome, number> = { stopped: 0, onto: 0, through: 0, 'no floor': 0, 'no clear start': 0 };
for (const [key, t] of totals) {
  for (const k of Object.keys(sum) as Outcome[]) sum[k] += t[k];
  console.log(`${key.padEnd(52)} stopped ${String(t.stopped).padStart(3)}  onto ${String(t.onto).padStart(3)}  through ${String(t.through).padStart(3)}  no floor ${String(t['no floor']).padStart(3)}  no clear start ${String(t['no clear start']).padStart(3)}`);
}
console.log(`\n${CONTROL ? 'CONTROL (solids removed): ' : ''}${solids.length} solids, ${byKind.size} kinds; walks: stopped ${sum.stopped}, onto ${sum.onto}, through ${sum.through}, no floor ${sum['no floor']}, no clear start ${sum['no clear start']} (${((performance.now() - started) / 1000).toFixed(1)} s)`);
if (LIST) for (const line of throughs) console.log('  through:', line);
