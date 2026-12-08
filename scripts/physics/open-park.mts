/**
 * **Drawn is solid in the open park: a march that can see thin things.**
 *
 * `marches.mts` calls a walk **through** when her middle gets 0.25 m into a
 * solid's old footprint. A lamp post is 0.12 m across, a fence 0.1 m thick and
 * a garden wall's footprint 0.14 m: her middle can never be 0.25 m inside any
 * of them, so its `--control` (every solid taken away) still reports them all
 * **stopped**. Measured on seed 5: lamp post, railway fence and post, wooden
 * wall and post, bridge parapet, station canopy post all stopped 100% with no
 * solids at all. A check that cannot fail.
 *
 * This walks her exactly as `marches.mts` does (the Rapier character body,
 * from a few metres off on eight bearings, straight at the footprint's
 * middle), and calls it **through** when her middle reaches the footprint's
 * own middle: deeper than half its thinnest half-width (or 0.25 m, whichever
 * is less), sampled every 2 cm along each frame's move so a 12 cm stride
 * cannot step over a 10 cm fence. A drawn solid in the footprint's place keeps
 * her middle a body's radius (0.62 m) off its face, so only a drawing that is
 * genuinely somewhere else lets her get there.
 *
 * Outcomes as `marches.mts`, plus **under**: she reached the middle with her
 * head below the solid's base (a canopy, a bowl at head height): she walked
 * under it, which is what it is there for.
 *
 * `--control` takes away every solid but the floors (the ground and every
 * deck, platform, ramp and bridge she walks on), so every walk with a floor
 * must come out **through** or **under**.
 *
 * Options as `marches.mts`: `--per-kind=N` (default 6), `--kind=text`,
 * `--owner=text` (`--owner=` alone for the open park's unlabelled solids),
 * `--bearings=N`, `--list`.
 *
 * Seed 5 (the harness's default park).
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import type { SolidView } from '../../src/world/Collision.ts';

const argOf = (name: string): string | undefined => {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found === undefined ? undefined : found.slice(name.length + 3);
};
const flag = (name: string): boolean => process.argv.includes(`--${name}`);
const PER_KIND = Number(argOf('per-kind') ?? 6);
const BEARINGS = Number(argOf('bearings') ?? 8);
const KIND = argOf('kind');
const OWNER = argOf('owner');
const CONTROL = flag('control');
const LIST = flag('list');
const DT = 1 / 60;
const WALK = 7.4;
const THROUGH = 0.25;
/** Sub-sample spacing along a frame's move, metres. */
const SAMPLE = 0.02;
/** Physics kinds that are floors: kept in the control. */
const FLOOR = /ground|deck|platform|ramp|floor|stair|step/;

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
if (CONTROL) {
  physics.world.forEachCollider((c) => {
    const info = physics.infoOf(c);
    if (info && !FLOOR.test(info.what)) c.setEnabled(false);
  });
  physics.stepWorld();
}

const solids: SolidView[] = [];
park.world.collision.forEachSolid((s) => {
  if (s.moving) return;
  if (KIND !== undefined && !s.kind.includes(KIND)) return;
  if (OWNER !== undefined && (OWNER === '' ? s.owner !== '' : !s.owner.includes(OWNER))) return;
  solids.push(s);
});
const byKind = new Map<string, SolidView[]>();
for (const s of solids) {
  const key = `${s.owner}: ${s.kind || '(no kind)'}`;
  const list = byKind.get(key) ?? [];
  list.push(s);
  byKind.set(key, list);
}

const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'marcher');
const R = physics.R;

/**
 * The floor straight below `(x, z)`, looking down from 3 m over `guess`.
 *
 * Straight down, not along the local up as `marches.mts` looks: that ray
 * starts over the solid's *top* and, where the planet leans a third of a
 * radian, has drifted 2 m sideways by the time it reaches the ground — onto
 * the top of a leaning trunk, say — while she is stood at `(x, z)` at the
 * height it found, in mid-air.
 */
function floorAt(x: number, z: number, guess: number): number {
  const from = { x, y: guess + 3, z };
  const hit = physics.world.castRay(new R.Ray(from, { x: 0, y: -1, z: 0 }), 24, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return hit ? from.y - hit.timeOfImpact : Number.NaN;
}

function clearAt(x: number, y: number, z: number): boolean {
  body.place(x, y + 0.02, z);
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

type Outcome = 'stopped' | 'onto' | 'under' | 'through' | 'no floor' | 'no clear start';
const OUTCOMES: readonly Outcome[] = ['stopped', 'onto', 'under', 'through', 'no floor', 'no clear start'];
const blank = (): Record<Outcome, number> => ({ stopped: 0, onto: 0, under: 0, through: 0, 'no floor': 0, 'no clear start': 0 });
const totals = new Map<string, Record<Outcome, number>>();
const throughs: string[] = [];
const started = performance.now();
const was = new Vector3();

for (const [key, list] of [...byKind].sort((a, b) => a[0].localeCompare(b[0]))) {
  const tally = blank();
  totals.set(key, tally);
  const step = Math.max(1, Math.floor(list.length / PER_KIND));
  for (let i = 0; i < list.length && i / step < PER_KIND; i += step) {
    const s = list[i]!;
    const cx = s.centreX;
    const cz = s.centreZ;
    const base = s.baseAt(cx, cz);
    const top = s.topAt(cx, cz);
    const deep = Math.min(THROUGH, s.halfWidth / 2);
    for (let b = 0; b < BEARINGS; b += 1) {
      const a = (b / BEARINGS) * Math.PI * 2 + 0.1;
      let outcome: Outcome = 'no floor';
      let where = '';
      for (const off of [s.reach + 1.6, s.reach + 2.6, s.reach + 3.6]) {
        const sx = cx + Math.sin(a) * off;
        const sz = cz + Math.cos(a) * off;
        const floor = floorAt(sx, sz, Number.isFinite(base) ? base : top);
        if (!Number.isFinite(floor)) continue;
        if (!clearAt(sx, floor, sz)) {
          outcome = 'no clear start';
          continue;
        }
        body.place(sx, floor + 0.02, sz);
        const seconds = (off + s.reach + 2) / WALK;
        outcome = 'stopped';
        walk: for (let t = 0; t < seconds; t += DT) {
          const dx = cx - body.feet.x;
          const dz = cz - body.feet.z;
          const d = Math.hypot(dx, dz) || 1;
          body.velocity.set((dx / d) * WALK, 0, (dz / d) * WALK);
          was.copy(body.feet);
          body.move(DT);
          physics.step();
          const moved = Math.hypot(body.feet.x - was.x, body.feet.z - was.z);
          const samples = Math.max(1, Math.ceil(moved / SAMPLE));
          for (let k = 1; k <= samples; k += 1) {
            const f = k / samples;
            const x = was.x + (body.feet.x - was.x) * f;
            // flat-ok: a point part way along her 3-D step, not a height
            const y = was.y + (body.feet.y - was.y) * f;
            const z = was.z + (body.feet.z - was.z) * f;
            if (s.depthAt(x, z, y + KID_HEIGHT / 2) <= deep) continue;
            if (y >= s.topAt(x, z) - 0.1) {
              outcome = 'onto';
              continue;
            }
            const under = s.baseAt(x, z);
            if (Number.isFinite(under) && y + KID_HEIGHT <= under + 0.05) {
              if (outcome === 'stopped') outcome = 'under';
              continue;
            }
            outcome = 'through';
            where = `from (${sx.toFixed(2)}, ${floor.toFixed(2)}, ${sz.toFixed(2)}) to feet (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}), top there ${s.topAt(x, z).toFixed(2)}`;
            break walk;
          }
        }
        if (outcome === 'through') {
          throughs.push(`${key} at (${cx.toFixed(2)}, ${cz.toFixed(2)}) top ${(top - (Number.isFinite(base) ? base : floor)).toFixed(2)} m, half-width ${s.halfWidth.toFixed(2)}, bearing ${b}: ${where}`);
        }
        break;
      }
      tally[outcome] += 1;
    }
  }
}

const sum = blank();
for (const [key, t] of totals) {
  for (const k of OUTCOMES) sum[k] += t[k];
  console.log(`${key.padEnd(48)} ${OUTCOMES.map((k) => `${k} ${String(t[k]).padStart(3)}`).join('  ')}`);
}
console.log(
  `\n${CONTROL ? 'CONTROL (solids removed, floors kept): ' : ''}${solids.length} solids, ${byKind.size} kinds; walks: ${OUTCOMES.map((k) => `${k} ${sum[k]}`).join(', ')} (${((performance.now() - started) / 1000).toFixed(1)} s)`,
);
if (LIST) for (const line of throughs) console.log('  through:', line);
