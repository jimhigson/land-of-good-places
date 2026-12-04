/**
 * **Under every railway bridge, one step never carries her further than a
 * step** — the facts behind `aStepUnderABridgeNeverCarriesHerFurtherThanAStep`
 * (issue #814).
 *
 * A bridge's vault is solid as 0.2 m slices across its span, each from the
 * soffit over it up to the road bed. `resolve` can only push her sideways, so
 * with her head up in those slices each push out of one landed her in the
 * next: one call carried her 5.3 m across the vault and out through the far
 * abutment's face into the masonry behind it, a hollow she cannot leave.
 * Nothing about the park's own building saw it; only a body put there could.
 *
 * So this puts one there, two ways, at every bridge:
 *
 * - **Rising.** Wherever she stands under the bridge (every 0.1 m across the
 *   span, five places along the line), she rises as the game's own `riseUnder`
 *   lets her — a jump strong enough to reach whatever caps it, standing in for
 *   any floor a prop under the bridge might one day give her — and at every
 *   height of that rise she stands still or steps each of eight ways at a
 *   creep, a walk and a sprint, at 30, 60 and 120 fps: one `resolveMovement`
 *   each. She began each one in nothing (the rise is asked separately, see
 *   `roseInto`), so each must end in nothing too.
 * - **Marching.** The game's own movement (`SimPlayer`): from every 0.4 m
 *   across the span, three places along the line, she creeps, walks and
 *   sprints each of eight ways at 30, 60 and 120 fps, hopping each time she
 *   lands — into the abutment faces and along the vault — and
 *   every `resolveMovement` she makes is watched.
 *
 * The threshold is the game's own: `PLAYER_LONGEST_STEP`, the furthest she
 * can move in one integration step. It holds every call that begins under a
 * bridge's soffit (`Bridge.soffitYAt`): the vault and its abutments. A march
 * out of a mouth goes on into the park, where what she meets is the park's
 * (seed 10: off the end of a plinth onto the fence's narrow rail and down
 * into it, one push of 0.933 m out of 0.76 m of fence); those calls are
 * counted and their furthest said, every run, and still held to the masonry
 * clause. The masonry is the bridge's own answer:
 * over the hump (`Bridge.covers`), with no tunnel overhead
 * (`Bridge.soffitYAt` is `null`), and the hump's surface more than a metre
 * over her feet.
 *
 * Imported dynamically by `parkFacts.ts`, after the seed's world is built,
 * and so free to import what it likes: nothing loads it at a test file's top.
 */
import { Vector3 } from 'three';
import type { World } from '../../src/world/World.ts';
import type { GroundSampler } from '../../scripts/playerSim.mts';

/** One `resolveMovement` that broke a clause. */
export interface BridgeCarryCase {
  readonly how: 'rising' | 'marching';
  /** Where the call began, world metres. */
  readonly at: readonly [number, number, number];
  /** The move it was asked for, metres, and the frame rate it was asked at. */
  readonly move: readonly [number, number];
  readonly fps: number;
  /** How far it carried her, and where it left her. */
  readonly moved: number;
  readonly to: readonly [number, number, number];
  /** How deep in stone it left her, metres. */
  readonly depth: number;
}

export interface BridgeCarryFacts {
  readonly bridges: number;
  /** Places under a bridge she stands free and rises from. */
  readonly spots: number;
  readonly heights: number;
  readonly marches: number;
  /** `resolveMovement` calls watched, rising and marching. */
  readonly resolves: number;
  /** `PLAYER_LONGEST_STEP`, the threshold. */
  readonly step: number;
  /** The furthest any one call that began under a bridge's soffit carried her. */
  readonly worst: number;
  /** Calls that began beyond the soffit — marched out of a mouth — and the furthest of them: counted, not held to a step. */
  readonly beyond: number;
  readonly beyondWorst: number;
  /** Calls that carried her further than a step: the count and the first few. */
  readonly carried: number;
  /** Of those, how many the game's own movement made (marching), rather than the rise. */
  readonly carriedMarching: number;
  readonly carriedCases: readonly BridgeCarryCase[];
  /** Calls that left her in a bridge's masonry. */
  readonly masonry: number;
  readonly masonryCases: readonly BridgeCarryCase[];
  /** Rising: calls that began in nothing and left her more than `WEDGE_DEPTH` in stone. */
  readonly leftInside: number;
  readonly leftInsideCases: readonly BridgeCarryCase[];
  /** Heights the rise itself left her more than `WEDGE_DEPTH` in stone at (her head up in a ceiling). */
  readonly roseInto: number;
  readonly roseIntoAt: readonly (readonly [number, number, number, number])[];
  readonly lab: BridgeCarryLab;
  /** The instrument's own control: it sees the masonry where it is, and not where it is not. */
  readonly control: {
    readonly masonryAsked: number;
    readonly masonrySeen: number;
    readonly tunnelAsked: number;
    readonly tunnelSeenAsMasonry: number;
  };
}

/**
 * The same questions in a world of their own: a ceiling of 0.2 m slices
 * stepping down 3 cm a slice, as a vault does towards its haunch.
 */
export interface BridgeCarryLab {
  /** The control: unguarded `resolve`, her head up in the slices, carried this far. The instrument must see a chain. */
  readonly chainUnguarded: number;
  /** Rising under the slices: where her head stopped, and the lowest underside over any of her there. */
  readonly roseTo: number;
  readonly lowestOverHer: number;
  /** From there, a step towards the low side at a walk: how far `resolveMovement` carried her. */
  readonly steppedMoved: number;
}

/** How many of each failing case to keep for the message. */
const KEEP = 4;

/**
 * **Each bridge's span, off its two abutment faces as the collision world
 * holds them**: the middle `(mx, mz)`, the unit way across from one face to
 * the other `(ux, uz)`, half the clear span between the faces, half a face's
 * length along the line, and half a face's thickness.
 */
export interface BridgeSpan { readonly mx: number; readonly mz: number; readonly ux: number; readonly uz: number; readonly span: number; readonly half: number; readonly thin: number }

export function bridgeSpans(world: World): BridgeSpan[] {
  const collision = world.collision;
  interface Face { readonly x: number; readonly z: number; readonly half: number; readonly thin: number }
  const faces: Face[] = [];
  collision.forEachSolid((solid) => {
    if (solid.kind !== 'bridge abutment') return;
    faces.push({ x: solid.centreX, z: solid.centreZ, thin: solid.halfWidth, half: Math.sqrt(Math.max(0, solid.reach * solid.reach - solid.halfWidth * solid.halfWidth)) });
  });
  const spans: BridgeSpan[] = [];
  const paired = new Set<Face>();
  for (const a of faces) {
    if (paired.has(a)) continue;
    let partner: Face | null = null;
    let nearest = Infinity;
    for (const b of faces) {
      if (b === a || paired.has(b)) continue;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d < nearest) {
        nearest = d;
        partner = b;
      }
    }
    if (!partner) continue;
    paired.add(a);
    paired.add(partner);
    spans.push({ mx: (a.x + partner.x) / 2, mz: (a.z + partner.z) / 2, ux: (partner.x - a.x) / nearest, uz: (partner.z - a.z) / nearest, span: nearest / 2 - a.thin, half: a.half, thin: a.thin });
  }

  return spans;
}

export async function measureBridgeCarry(world: World, sample: GroundSampler): Promise<BridgeCarryFacts> {
  const { CollisionWorld } = await import('../../src/world/Collision.ts');
  const { WEDGE_DEPTH, riseUnder } = await import('../../src/world/standing.ts');
  const { KID_HEIGHT } = await import('../../src/art/models/kidHeight.ts');
  const { GRAVITY, PLAYER_LONGEST_STEP, PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_MULTIPLIER } = await import('../../src/core/constants.ts');
  const { SimPlayer, playerHopProbe } = await import('../../scripts/playerSim.mts');
  const collision = world.collision;
  const R = PLAYER_RADIUS;
  const STEP = PLAYER_LONGEST_STEP;
  const SPEEDS = [0, 0.2 * PLAYER_MAX_SPEED, PLAYER_MAX_SPEED, PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER] as const;
  const FPS = [30, 60, 120] as const;
  const bridgeList = world.train.bridges;

  const inMasonry = (x: number, z: number, y: number): boolean =>
    bridgeList.some((bridge) => bridge.covers(x, z) && bridge.soffitYAt(x, z) === null && y + 1 < bridge.heightAt(x, z));

  const spans = bridgeSpans(world);

  const floorAt = (x: number, z: number): number => {
    const ground = sample(x, z, -1e9);
    return Math.max(sample(x, z, ground + 0.5), collision.highestTopAt(x, z, ground + 1.5));
  };
  const probe = new Vector3();
  const freeAt = (x: number, y: number, z: number, clearance: number): number => {
    probe.set(x, y, z);
    return collision.deepestSolidOverlap(probe, R, clearance, undefined, KID_HEIGHT, y, true);
  };

  let spots = 0;
  let heights = 0;
  let marches = 0;
  let resolves = 0;
  let worst = 0;
  let beyond = 0;
  let beyondWorst = 0;
  let carried = 0;
  let carriedMarching = 0;
  let masonry = 0;
  let leftInside = 0;
  let roseInto = 0;
  const carriedCases: BridgeCarryCase[] = [];
  const masonryCases: BridgeCarryCase[] = [];
  const leftInsideCases: BridgeCarryCase[] = [];
  const roseIntoAt: (readonly [number, number, number, number])[] = [];
  const note = (how: BridgeCarryCase['how'], x: number, y: number, z: number, dx: number, dz: number, fps: number, to: Vector3, depth: number): void => {
    resolves += 1;
    const moved = Math.hypot(to.x - x, to.z - z);
    const one = (): BridgeCarryCase => ({ how, at: [x, y, z], move: [dx, dz], fps, moved, to: [to.x, to.y, to.z], depth });
    const under = bridgeList.some((bridge) => bridge.soffitYAt(x, z) !== null);
    if (!under) {
      beyond += 1;
      beyondWorst = Math.max(beyondWorst, moved);
    } else worst = Math.max(worst, moved);
    if (under && moved > STEP) {
      carried += 1;
      if (how === 'marching') carriedMarching += 1;
      if (carriedCases.length < KEEP) carriedCases.push(one());
    }
    if (inMasonry(to.x, to.z, to.y)) {
      masonry += 1;
      if (masonryCases.length < KEEP) masonryCases.push(one());
    }
    if (how === 'rising' && depth > WEDGE_DEPTH) {
      leftInside += 1;
      if (leftInsideCases.length < KEEP) leftInsideCases.push(one());
    }
  };

  const body = new Vector3();
  const at = new Vector3();
  for (const s of spans) {
    const ax = -s.uz;
    const az = s.ux;
    // Rising, every 0.1 m across the span.
    for (let u = -s.span; u <= s.span + 1e-9; u += 0.1) {
      for (const f of [-0.8, -0.4, 0, 0.4, 0.8]) {
        const x = s.mx + s.ux * u + ax * f * s.half;
        const z = s.mz + s.uz * u + az * f * s.half;
        const floor = floorAt(x, z);
        if (freeAt(x, floor, z, 0) > WEDGE_DEPTH) continue;
        spots += 1;
        body.set(x, floor, z);
        let rising = Math.sqrt(2 * GRAVITY * 3);
        for (let frame = 0; frame < 120 && rising > 0; frame += 1) {
          rising -= GRAVITY / 60;
          rising = riseUnder(collision, body, rising, 1 / 60, KID_HEIGHT, R);
          const h = body.y - floor;
          heights += 1;
          if (freeAt(x, body.y, z, h) > WEDGE_DEPTH) {
            roseInto += 1;
            if (roseIntoAt.length < KEEP) roseIntoAt.push([x, body.y, z, h]);
            continue;
          }
          for (const fps of FPS) {
            const dt = 1 / fps;
            for (const speed of SPEEDS) {
              for (let k = 0; k < (speed === 0 ? 1 : 8); k += 1) {
                const bearing = (k * Math.PI) / 4;
                const dx = Math.cos(bearing) * speed * dt;
                const dz = Math.sin(bearing) * speed * dt;
                at.set(x, body.y, z);
                collision.resolveMovement(at, dx, dz, R, h, dt, undefined, undefined, KID_HEIGHT);
                note('rising', x, body.y, z, dx, dz, fps, at, collision.deepestSolidOverlap(at, R, h, undefined, KID_HEIGHT, at.y));
              }
            }
          }
        }
      }
    }

    // Marching, the game's own movement, hopping each time she lands.
    const watching = collision.resolveMovement.bind(collision);
    let fpsNow = 60;
    collision.resolveMovement = (position, deltaX, deltaZ, ...rest) => {
      const x = position.x;
      const y = position.y;
      const z = position.z;
      const result = watching(position, deltaX, deltaZ, ...rest);
      note('marching', x, y, z, deltaX, deltaZ, fpsNow, position, 0);
      return result;
    };
    try {
      for (let u = -s.span + 0.3; u <= s.span - 0.3 + 1e-9; u += 0.4) {
        for (const f of [-0.6, 0, 0.6]) {
          const x = s.mx + s.ux * u + ax * f * s.half;
          const z = s.mz + s.uz * u + az * f * s.half;
          const floor = floorAt(x, z);
          if (freeAt(x, floor, z, 0) > WEDGE_DEPTH) continue;
          for (let k = 0; k < 8; k += 1) {
            const bearing = (k * Math.PI) / 4;
            const dirX = s.ux * Math.cos(bearing) + ax * Math.sin(bearing);
            const dirZ = s.uz * Math.cos(bearing) + az * Math.sin(bearing);
            for (const fps of FPS) {
              // A creep (the stick a third of the way over), a walk and a sprint.
              for (const [stick, sprint] of [[0.3, false], [1, false], [1, true]] as const) {
                let press = false;
                const autoHop = playerHopProbe(collision);
                const sim = new SimPlayer(collision, {
                  ground: sample,
                  hopProbe: (p, feet, feetAt) => {
                    if (!press) return autoHop(p, feet, feetAt);
                    press = false;
                    return true;
                  },
                });
                sim.position.set(x, floor, z);
                sim.previousPosition.copy(sim.position);
                sim.groundHeight = floor;
                sim.groundY = floor;
                fpsNow = fps;
                const dt = 1 / fps;
                for (let frame = 0; frame < Math.round(1.5 / dt); frame += 1) {
                  if (!sim.airborne) press = true;
                  sim.step(dt, dirX * stick, dirZ * stick, sprint);
                }
                marches += 1;
              }
            }
          }
        }
      }
    } finally {
      collision.resolveMovement = watching;
    }
  }

  // The instrument's own control: a metre behind each abutment face, on the
  // bridge's centre line, is masonry; the middle of the tunnel is not.
  let masonryAsked = 0;
  let masonrySeen = 0;
  let tunnelAsked = 0;
  let tunnelSeenAsMasonry = 0;
  for (const s of spans) {
    for (const side of [-1, 1]) {
      const u = side * (s.span + 2 * s.thin + 1);
      const x = s.mx + s.ux * u;
      const z = s.mz + s.uz * u;
      masonryAsked += 1;
      if (inMasonry(x, z, sample(x, z, -1e9))) masonrySeen += 1;
    }
    tunnelAsked += 1;
    if (inMasonry(s.mx, s.mz, floorAt(s.mx, s.mz))) tunnelSeenAsMasonry += 1;
  }

  return {
    bridges: spans.length,
    spots,
    heights,
    marches,
    resolves,
    step: STEP,
    worst,
    beyond,
    beyondWorst,
    carried,
    carriedMarching,
    carriedCases,
    masonry,
    masonryCases,
    leftInside,
    leftInsideCases,
    roseInto,
    roseIntoAt,
    lab: await measureLab(),
    control: { masonryAsked, masonrySeen, tunnelAsked, tunnelSeenAsMasonry },
  };

  async function measureLab(): Promise<BridgeCarryLab> {
    // A ceiling of 0.2 m slices from x = 0 to 4, its underside stepping down
    // 3 cm a slice towards +x: a vault's haunch, in a world of its own.
    const underside = (i: number, top: number): number => top - 0.03 * i;
    const vault = (top: number): InstanceType<typeof CollisionWorld> => {
      const lab = new CollisionWorld();
      for (let i = 0; i < 20; i += 1) lab.addBox(0.1 + 0.2 * i, 0, 0.1, 2, 0, 0, underside(i, top) + 1, false, true, underside(i, top));
      return lab;
    };
    // The control: her head up in the slices (their undersides 2.20 m down to
    // 1.63 m, her head at 2.12 m), and `resolve` — the point test, no guard.
    const lab = vault(2.2);
    const control = new Vector3(1, 0, 0);
    lab.resolve(control, R, 0, Infinity, undefined, KID_HEIGHT);
    const chainUnguarded = Math.hypot(control.x - 1, control.z);
    // The claim: under slices 3.00 m down, from the floor at x = 1, she rises
    // as the game's `riseUnder` lets her, and her head stops at the lowest
    // underside over any of her; from there a step at a walk towards the low
    // side is one `resolveMovement`, and it carries her no further than a step.
    const high = vault(3);
    // Her column, x = 1 ± R, overlaps the slices whose 0.2 m runs it reaches into.
    let lowestOverHer = Infinity;
    for (let i = 0; i < 20; i += 1) if (0.2 * i + 0.2 > 1 - R && 0.2 * i < 1 + R) lowestOverHer = Math.min(lowestOverHer, underside(i, 3));
    const rise = new Vector3(1, 0, 0);
    let up = Math.sqrt(2 * GRAVITY * 4);
    for (let frame = 0; frame < 240 && up > 0; frame += 1) {
      up -= GRAVITY / 60;
      up = riseUnder(high, rise, up, 1 / 60, KID_HEIGHT, R);
    }
    const roseTo = rise.y + KID_HEIGHT;
    const stepped = rise.clone();
    high.resolveMovement(stepped, PLAYER_MAX_SPEED / 60, 0, R, rise.y, 1 / 60, undefined, undefined, KID_HEIGHT);
    return { chainUnguarded, roseTo, lowestOverHer, steppedMoved: Math.hypot(stepped.x - rise.x, stepped.z - rise.z) };
  }
}
