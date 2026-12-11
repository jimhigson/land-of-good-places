/**
 * **Walk her at solids and see where she stops** — the one march behind
 * `marches.mts` (every space) and `open-park.mts` (the park outside).
 *
 * Each target is a physics collider ({@link physicsSolids}). She is stood a
 * few metres off on `bearings` bearings and walked straight at the middle of
 * its bounds with the Rapier character body. Each walk ends one of:
 *
 * - **stopped** — she never got into it;
 * - **onto** — her feet got over it at its top: low enough to step up on;
 * - **under** — her middle got over it with her head below it (a canopy, a
 *   bowl at head height): she walked under, which is what it is there for;
 * - **through** — her capsule got more than {@link THROUGH} inside it. A
 *   character body that a solid stops sits a skin off it, so a solid that
 *   lets her in is one the controller does not see (a sensor, a person's
 *   group, a disabled collider) or one too thin for its own step;
 * - **no floor** / **no clear start** — nowhere to stand her on that bearing.
 *
 * Measured as the contact between her capsule and the collider's own shape
 * ({@link penetration}), so a 10 cm fence answers as surely as a wall.
 */
import { Vector3 } from 'three';
import { CharacterBody } from '../../../src/physics/CharacterBody.ts';
import { PLAYER_RADIUS } from '../../../src/core/constants.ts';
import { KID_HEIGHT } from '../../../src/art/models/kidHeight.ts';
import { upFor } from '../../../src/world/up.ts';
import type { Physics } from '../../../src/physics/Physics.ts';
import { over, penetration, type PhysicsSolid } from './physicsSolids.mts';

/** How far inside a solid her capsule must get to count as through, metres. */
export const THROUGH = 0.05;
const DT = 1 / 60;
const WALK = 7.4;
/**
 * Her feet start this far above the floor found under them: high enough
 * that a floor which leans (the castle's roof deck) does not already hold
 * her capsule at the start, low enough that the first frame lands her.
 */
const START_LIFT = 0.15;

export type Outcome = 'stopped' | 'onto' | 'under' | 'through' | 'no floor' | 'no clear start';
export const OUTCOMES: readonly Outcome[] = ['stopped', 'onto', 'under', 'through', 'no floor', 'no clear start'];
export const blank = (): Record<Outcome, number> => ({ stopped: 0, onto: 0, under: 0, through: 0, 'no floor': 0, 'no clear start': 0 });

export interface MarchOptions {
  readonly perKind: number;
  readonly bearings: number;
  /**
   * Take each solid out of the physics world while she is walked at it (and
   * only it: the floor under her and its neighbours stay), so every walk
   * that reaches it must come out **through** — or **under**, for what is
   * overhead. Proof the march can see a missing solid.
   */
  readonly control?: boolean;
}

export interface MarchResult {
  readonly totals: Map<string, Record<Outcome, number>>;
  readonly throughs: string[];
  readonly seconds: number;
}

export function march(physics: Physics, solids: readonly PhysicsSolid[], options: MarchOptions): MarchResult {
  const R = physics.R;
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'marcher');
  const up = new Vector3();
  const middle = new Vector3();

  /** The floor under (x, z), looked for along up from 3 m over `guess`; where the ray landed, or null. */
  const floorAt = (x: number, z: number, guess: number): Vector3 | null => {
    upFor(x, guess, z, up);
    const from = { x: x + up.x * 3, y: guess + up.y * 3, z: z + up.z * 3 };
    const hit = physics.world.castRay(new R.Ray(from, { x: -up.x, y: -up.y, z: -up.z }), 14, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
    return hit ? new Vector3(from.x - up.x * hit.timeOfImpact, from.y - up.y * hit.timeOfImpact, from.z - up.z * hit.timeOfImpact) : null;
  };
  const clearAt = (x: number, y: number, z: number): boolean => {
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
  };

  const byKind = new Map<string, PhysicsSolid[]>();
  for (const s of solids) {
    const key = `${s.owner}: ${s.kind || '(no kind)'}`;
    const list = byKind.get(key) ?? [];
    list.push(s);
    byKind.set(key, list);
  }
  const totals = new Map<string, Record<Outcome, number>>();
  const throughs: string[] = [];
  const started = performance.now();

  for (const [key, list] of [...byKind].sort((a, b) => a[0].localeCompare(b[0]))) {
    const tally = blank();
    totals.set(key, tally);
    const step = Math.max(1, Math.floor(list.length / options.perKind));
    for (let i = 0; i < list.length && i / step < options.perKind; i += step) {
      const s = list[i]!;
      const cx = s.centreX;
      const cz = s.centreZ;
      if (options.control) {
        s.collider.setEnabled(false);
        physics.stepWorld();
      }
      for (let b = 0; b < options.bearings; b += 1) {
        const a = (b / options.bearings) * Math.PI * 2 + 0.1;
        let outcome: Outcome = 'no floor';
        let where = '';
        for (const off of [s.reach + 1.6, s.reach + 2.6, s.reach + 3.6]) {
          const floor = floorAt(cx + Math.sin(a) * off, cz + Math.cos(a) * off, s.min.y); // flat-ok: the solid's own box base, only a guess the ray looks down from (3 m over it, 14 m reach), not a verdict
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
            const into = penetration(s, body.collider);
            if (into > THROUGH) {
              outcome = 'through';
              where = `from (${floor.x.toFixed(2)}, ${floor.y.toFixed(2)}, ${floor.z.toFixed(2)}) to feet (${body.feet.x.toFixed(2)}, ${body.feet.y.toFixed(2)}, ${body.feet.z.toFixed(2)}), ${into.toFixed(2)} m in`;
              break;
            }
            // Her middle along her own up, not plumb over her feet: out in
            // the park up leans 17-22°, and her middle is 0.3-0.4 m to one side.
            middle.copy(body.feet).addScaledVector(body.up, KID_HEIGHT / 2);
            if (over(s, body.feet.x, body.feet.z, 0.05) && body.feet.y >= s.max.y - 0.1) outcome = 'onto'; // flat-ok: classifying where she ended against the solid's own box top; 'through' is judged by penetration, not by this
            else if (outcome === 'stopped' && over(s, middle.x, middle.z, 0.05) && body.feet.y + KID_HEIGHT <= s.min.y + 0.05) outcome = 'under'; // flat-ok: as 'onto' above, a classification against the solid's own box, never a verdict
          }
          if (outcome === 'through') throughs.push(`${key} at (${cx.toFixed(2)}, ${cz.toFixed(2)}) ${(s.max.y - s.min.y).toFixed(2)} m tall, bearing ${b}: ${where}`); // flat-ok: the solid's own box height, printed in the report line
          break;
        }
        tally[outcome] += 1;
      }
      if (options.control) s.collider.setEnabled(true);
    }
  }
  body.dispose();
  return { totals, throughs, seconds: (performance.now() - started) / 1000 };
}

/** One line per kind, then the sum. */
export function report(result: MarchResult, heading: string, list: boolean): Record<Outcome, number> {
  const sum = blank();
  for (const [key, t] of result.totals) {
    for (const k of OUTCOMES) sum[k] += t[k];
    console.log(`${key.padEnd(52)} ${OUTCOMES.map((k) => `${k} ${String(t[k]).padStart(3)}`).join('  ')}`);
  }
  console.log(`\n${heading}walks: ${OUTCOMES.map((k) => `${k} ${sum[k]}`).join(', ')} (${result.seconds.toFixed(1)} s)`);
  if (list) for (const line of result.throughs) console.log('  through:', line);
  return sum;
}
