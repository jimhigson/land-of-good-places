/**
 * **`marches.mts`, with every `through` explained** — for the reptile house,
 * the library and the arcade (#891 step 2, the rooms slice).
 *
 * The same walk as `marches.mts` (she is stood a few metres off a solid the
 * old engine knows, on eight bearings, and walked at its middle with the
 * Rapier character body), but a walk whose middle gets into the old footprint
 * is looked at once more, at the deepest she got:
 *
 * - **under**: her head was below the old solid's underside — a banded solid
 *   (a roof crust, a lintel) she walked beneath, as she always could;
 * - **on the drawing**: standing on a solid of the same owner's, inside the
 *   old footprint and below its old top — the drawing is lower than the old
 *   solid was (a bed drawn 0.16 m tall, walled to 3.1 m), and she is on it;
 * - **against the drawing**: her capsule, grown by `TOUCH`, meets a solid of
 *   the same owner — the drawn thing stopped her, inside the old footprint,
 *   because the drawing is smaller than the footprint was (a disc a little
 *   wider than the cell it covers, a bed walled to 3.1 m that is drawn
 *   0.16 m tall). The report gives how far in she got and the old top;
 * - **overhead**: nothing of that owner touches her, but it is drawn over her
 *   head in that column (a sign hung from the tail, the head's chin) — the
 *   old solid went down to the ground under it, the drawing does not;
 * - **airborne**: she was falling (not standing on anything) as she passed
 *   into the footprint — walked off a roof the old solid was under, say;
 * - **clear**: standing, and nothing of that owner within `TOUCH` of her or
 *   over her head — nothing drawn is there, or there is a hole in what is.
 *   These are the ones that matter.
 *
 * `--control` takes every solid of the owner's out of the physics world
 * first (floors kept: any solid whose name ends in 'floor' or 'lawn', and the
 * park's ground), so every walk with a floor must come out `clear`.
 *
 * A start is found by looking down from 3 m over the old engine's own floor
 * there (`WalkSurfaces.sample` under the old solid's top: the ground, a
 * room's floor plate, a stair) when the old solid has no base — not from over
 * its top, as `marches.mts` does, which starts a walk at a column on the
 * roof above it and a walk at a pier post on the glass case beside it.
 * 'feet … m up' is above the old solid's base, or that floor.
 *
 * Options as `marches.mts`: `--owner=`, `--kind=`, `--per-kind=` (default 1000),
 * `--bearings=`, `--list` (every walk that is not stopped, onto or under).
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
const PER_KIND = Number(arg('per-kind') ?? 1000);
const BEARINGS = Number(arg('bearings') ?? 8);
const KIND = arg('kind');
const OWNER = arg('owner');
const CONTROL = flag('control');
const LIST = flag('list');
/** `--list` prints walks this bad and worse (default `clear`); `--list-from=against` prints more. */
const LIST_FROM = (arg('list-from') ?? 'clear') as Outcome;
const DT = 1 / 60;
const WALK = 7.4;
const THROUGH = 0.25;
/** How near a solid her capsule must come to count as touching it, metres (the controller's skin is 0.01). */
const TOUCH = 0.06;

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
/** A floor is named so: 'ground', or ending in 'floor' or 'lawn' ('floor rock' is a rock). */
const isFloor = (what: string): boolean => what === 'ground' || /(floor|lawn)$/.test(what);
/** `--drop=<what>`: takes the named solid out first — the missing-floor count's own control (`--drop='library floor'`). */
const DROP = arg('drop');
if (DROP) {
  let dropped = 0;
  physics.world.forEachCollider((c) => {
    if (physics.infoOf(c)?.what === DROP) {
      c.setEnabled(false);
      dropped += 1;
    }
  });
  physics.stepWorld();
  console.log(`dropped ${dropped} solid(s) named '${DROP}'`);
}
if (CONTROL) {
  physics.world.forEachCollider((c) => {
    const info = physics.infoOf(c);
    if (info && !isFloor(info.what) && (!OWNER || info.owner.includes(OWNER))) c.setEnabled(false);
  });
  physics.stepWorld();
}

const solids: SolidView[] = [];
park.world.collision.forEachSolid((s) => {
  if (s.moving) return;
  if (KIND && !s.kind.includes(KIND)) return;
  if (OWNER && !s.owner.includes(OWNER)) return;
  solids.push(s);
});
const byKind = new Map<string, SolidView[]>();
for (const s of solids) {
  // One row per kind, the index taken off a numbered one ("bed 'x' disc 4").
  const kind = (s.kind || '(no kind)').replace(/ \d+$/, ' N').replace(/ at \([^)]*\)$/, ' at …');
  const key = `${s.owner}: ${kind}`;
  const list = byKind.get(key) ?? [];
  list.push(s);
  byKind.set(key, list);
}

const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'marcher');
const up = new Vector3();
const R = physics.R;
const touchShape = new R.Capsule(Math.max(0, KID_HEIGHT / 2 - PLAYER_RADIUS), PLAYER_RADIUS + TOUCH);

function floorAt(x: number, z: number, guess: number): number {
  upFor(x, guess, z, up);
  const from = { x: x + up.x * 3, y: guess + up.y * 3, z: z + up.z * 3 };
  const hit = physics.world.castRay(new R.Ray(from, { x: -up.x, y: -up.y, z: -up.z }), 14, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return hit ? from.y - up.y * hit.timeOfImpact : Number.NaN;
}

function clearAt(x: number, y: number, z: number): boolean {
  body.place(x, y + 0.02, z);
  let blocked = false;
  physics.world.intersectionsWithShape(body.collider.translation(), body.collider.rotation(), body.collider.shape, () => {
    blocked = true;
    return false;
  }, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return !blocked;
}

/** Whether a solid of `owner`'s is drawn over her head, within `reach` metres up. */
function overhead(owner: string, reach = 6): boolean {
  const head = body.feet.clone().addScaledVector(body.up, KID_HEIGHT - 0.05);
  let met = false;
  physics.world.intersectionsWithRay(new R.Ray(head, body.up), reach, true, (hit) => {
    const info = physics.infoOf(hit.collider);
    if (info && info.owner === owner && !isFloor(info.what)) {
      met = true;
      return false;
    }
    return true;
  }, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return met;
}

/** What she stands on, if it is a solid of `owner`'s that is not a floor. */
function standingOn(owner: string): string | null {
  const ground = body.grounded ? body.ground : null;
  const info = ground ? physics.infoOf(ground) : null;
  return info && info.owner === owner && !isFloor(info.what) ? info.what : null;
}

/** How far her capsule would have to grow to meet a solid of `owner`'s (not a floor), metres; Infinity past 3 m. */
function gapTo(owner: string): number {
  const meets = (grow: number): boolean => {
    const shape = new R.Capsule(Math.max(0, KID_HEIGHT / 2 - PLAYER_RADIUS), PLAYER_RADIUS + grow);
    let met = false;
    physics.world.intersectionsWithShape(body.collider.translation(), body.collider.rotation(), shape, (c) => {
      const info = physics.infoOf(c);
      if (info && info.owner === owner && !isFloor(info.what)) {
        met = true;
        return false;
      }
      return true;
    }, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
    return met;
  };
  if (!meets(3)) return Infinity;
  let lo = 0;
  let hi = 3;
  for (let i = 0; i < 12; i += 1) {
    const mid = (lo + hi) / 2;
    if (meets(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** What of `owner`'s her grown capsule meets where she stands now, if anything. */
function touching(owner: string): string | null {
  let met: string | null = null;
  physics.world.intersectionsWithShape(body.collider.translation(), body.collider.rotation(), touchShape, (c) => {
    const info = physics.infoOf(c);
    if (info && info.owner === owner && !isFloor(info.what)) {
      met = info.what;
      return false;
    }
    return true;
  }, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return met;
}

type Outcome = 'stopped' | 'onto' | 'under' | 'on drawing' | 'against' | 'overhead' | 'airborne' | 'clear' | 'no floor' | 'no clear start';
const OUTCOMES: Outcome[] = ['stopped', 'onto', 'under', 'on drawing', 'against', 'overhead', 'airborne', 'clear', 'no floor', 'no clear start'];
/** How bad a walk's moment is: the worst moment of a walk is the walk's outcome. */
const RANK: Outcome[] = ['stopped', 'onto', 'under', 'on drawing', 'against', 'overhead', 'airborne', 'clear'];
const totals = new Map<string, Record<Outcome, number>>();
/**
 * The old engine's walk platforms (a room's floor plate, a den's, a stair):
 * a 'no floor' start on one of them is a floor the physics world is missing,
 * where a start over nothing (the far side of a room's wall, out in the
 * void its space floats in) is no floor anywhere.
 */
const oldPlatforms = (
  park.world.building.surfaces as unknown as { platforms: readonly { covers(x: number, z: number): boolean; surfaceY: number; surfaceYAt?(x: number, z: number): number }[] }
).platforms;
/** Whether the physics world has a surface within 0.3 m of `y` straight down the column at (x, z): every surface, from 60 m over it. */
function physicsSurfaceNear(x: number, z: number, y: number): boolean {
  let from = y + 60;
  for (let i = 0; i < 60; i += 1) {
    const hit = physics.world.castRay(new R.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 200, false, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
    if (!hit) return false;
    const at = from - hit.timeOfImpact;
    if (Math.abs(at - y) <= 0.3) return true;
    if (at < y - 0.3) return false;
    from = at - 0.002;
  }
  return false;
}
const missingFloors: string[] = [];
const lines: string[] = [];
const started = performance.now();

for (const [key, list] of [...byKind].sort((a, b) => a[0].localeCompare(b[0]))) {
  const tally = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;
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
      let note = '';
      const onOldPlatform: string[] = [];
      for (const off of [s.reach + 1.6, s.reach + 2.6, s.reach + 3.6]) {
        const sx = cx + Math.sin(a) * off;
        const sz = cz + Math.cos(a) * off;
        const floor = floorAt(sx, sz, Number.isFinite(base) ? base : park.world.building.surfaces.sample(sx, sz, top));
        if (!Number.isFinite(floor)) {
          // An old platform here with no physics surface at its height is a floor missing;
          // with one, it is the instrument's start ray that missed it (under a roof).
          const old = oldPlatforms.find((platform) => platform.covers(sx, sz));
          if (old) {
            const oldY = old.surfaceYAt ? old.surfaceYAt(sx, sz) : old.surfaceY;
            if (!physicsSurfaceNear(sx, sz, oldY)) onOldPlatform.push(`(${sx.toFixed(2)}, ${sz.toFixed(2)}) old floor ${oldY.toFixed(2)}`);
          }
          continue;
        }
        if (!clearAt(sx, floor, sz)) {
          outcome = 'no clear start';
          continue;
        }
        body.place(sx, floor + 0.02, sz);
        const seconds = (off + s.reach + 2) / WALK;
        outcome = 'stopped';
        let deepest = -Infinity;
        let deepestNote = '';
        let deepestOutcome: Outcome = 'stopped';
        for (let t = 0; t < seconds; t += DT) {
          const dx = cx - body.feet.x;
          const dz = cz - body.feet.z;
          const d = Math.hypot(dx, dz) || 1;
          body.velocity.set((dx / d) * WALK, 0, (dz / d) * WALK);
          body.move(DT);
          physics.step();
          const middleY = body.feet.y + KID_HEIGHT / 2;
          const depth = s.depthAt(body.feet.x, body.feet.z, middleY);
          if (depth > THROUGH) {
            const solidTop = s.topAt(body.feet.x, body.feet.z);
            const solidBase = s.baseAt(body.feet.x, body.feet.z);
            let here: Outcome;
            if (body.feet.y >= solidTop - 0.1) here = 'onto';
            else if (body.feet.y + KID_HEIGHT <= solidBase + 0.05) here = 'under';
            else if (standingOn(s.owner)) here = 'on drawing';
            else if (touching(s.owner)) here = 'against';
            else if (overhead(s.owner)) here = 'overhead';
            else if (!body.grounded) here = 'airborne';
            else here = 'clear';
            const rank = (o: Outcome): number => RANK.indexOf(o);
            if (rank(here) > rank(deepestOutcome) || (here === deepestOutcome && depth > deepest)) {
              deepestOutcome = here;
              deepest = depth;
              const met = here === 'against' ? touching(s.owner) : here === 'on drawing' ? standingOn(s.owner) : null;
              const gap = here === 'clear' || here === 'airborne' || here === 'overhead' ? gapTo(s.owner) : Number.NaN;
              deepestNote =
                `${depth.toFixed(2)} m into the old footprint (reach ${s.reach.toFixed(2)}), feet ${(body.feet.y - (Number.isFinite(base) ? base : floor)).toFixed(2)} m up, old top ${(solidTop - (Number.isFinite(base) ? base : floor)).toFixed(2)} m` +
                (met ? `, ${here === 'on drawing' ? 'on' : 'against'} '${met}'` : '') +
                (Number.isNaN(gap) ? '' : `, nearest drawn solid ${Number.isFinite(gap) ? `${gap.toFixed(2)} m` : 'over 3 m'} off her capsule`);
            }
          }
        }
        outcome = deepestOutcome;
        note = deepestNote;
        break;
      }
      tally[outcome] += 1;
      if (outcome === 'no floor' && onOldPlatform.length > 0) missingFloors.push(`${key} at (${cx.toFixed(2)}, ${cz.toFixed(2)}) bearing ${b}: starts ${onOldPlatform.join(', ')}`);
      if (LIST && RANK.indexOf(outcome) >= RANK.indexOf(LIST_FROM)) lines.push(`${outcome.padEnd(7)} ${key} at (${cx.toFixed(2)}, ${cz.toFixed(2)}) bearing ${b}: ${note}`);
    }
  }
}

const sum = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;
for (const [key, t] of totals) {
  for (const k of OUTCOMES) sum[k] += t[k];
  console.log(`${key.padEnd(56)} ${OUTCOMES.map((o) => `${o} ${String(t[o]).padStart(3)}`).join('  ')}`);
}
console.log(`\n${CONTROL ? 'CONTROL (owner solids removed): ' : ''}${solids.length} solids, ${byKind.size} kinds; walks: ${OUTCOMES.map((o) => `${o} ${sum[o]}`).join(', ')} (${((performance.now() - started) / 1000).toFixed(1)} s)`);
console.log(`'no floor' walks with a start on an old-engine platform and no physics surface at its height (a floor the physics world is missing): ${missingFloors.length}`);
for (const line of missingFloors.slice(0, 20)) console.log('   missing floor:', line);
for (const line of lines) console.log('  ', line);
