/**
 * **How forgiving is her walk against things that stand still?**
 *
 * ```
 * pnpm run measure:forgiving-movement            # every part
 * pnpm run measure:forgiving-movement -- --part=slide
 * pnpm run measure:forgiving-movement -- --part=solids
 * ```
 *
 * Jim, 17 Dec 2026: *"I'd like more sliding collision and helpful movement
 * around objects that are stationary and the character walks into, to make
 * input more forgiving, eg walking up the slide shouldn't need such a precise
 * direction inputting"* — and *"the player should basically be a cylinder with
 * low friction collision-wise"*.
 *
 * Drives the **real** `Player` (`realPlayer.mts`) at 60 fps with the stick held
 * one way, and prints one table:
 *
 * - **The slide's way up** (the real park, `LGP_SEED`, default the canonical
 *   one): from 3 m out in the ball pit, square to the chute's mouth, the stick
 *   held at -40°..+40° off the chute in 10° steps. Up is the chute's own
 *   parameter reaching {@link UP_T} (5.5 m of chute climbed). And the control:
 *   ±70°, which walks past the mouth and must still miss. Then, inside the
 *   chute, the stick held 20° and 40° off its line where she is: how far up
 *   it she gets in 8 s.
 * - **Sliding along**: a long wall and a railing of 1.5 m pieces, met at 30°
 *   and 60°: her speed along it over the last second, as a share of her walk.
 *   And the control: head-on (90°) must still stop her.
 * - **Round a post**: a lamp post (r 0.1) and a tree trunk (r 0.3), her path
 *   0 m, 0.3 m and 0.6 m off its middle: how far she gets in 2 s as a share of
 *   the open ground's. And round a box's corner, clipped by 0.2 m and 0.4 m.
 *
 * A measurement, not a check: it prints what it sees and exits 0.
 */
import { Quaternion, Vector3 } from 'three';
import { Physics } from '../src/physics/Physics.ts';
import { PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../src/core/constants.ts';
import { terrainHeight, upAt } from '../src/world/terrain.ts';
import { RealPlayer, layTerrainGround } from './realPlayer.mts';
import { PLANT_SINK, inBoxFrame, plantBox } from './lib/plantedBox.mts';

const PART = process.argv.find((a) => a.startsWith('--part='))?.slice('--part='.length) ?? 'all';
const DT = 1 / 60;
const say = (line: string): void => console.log(line);
const pct = (share: number): string => `${Math.round(share * 100)}%`;

// ---------------------------------------------------------------------------
// Sliding along a wall or a railing, and round a post: a bare world
// ---------------------------------------------------------------------------

/** How far either side of the middle the wall and the railing go, metres. */
const REACH = 20;
const PIECE = 1.5;
// flat-ok: Rapier's cylinder stands along its own local +Y, turned onto the planet's up below.
const LOCAL_UP = new Vector3(0, 1, 0);

/** Walks her along `(dirX, dirZ)` from `(x, z)` for `seconds`; returns her feet each frame. */
function walk(her: RealPlayer, x: number, z: number, dirX: number, dirZ: number, seconds: number): Vector3[] {
  her.teleportTo(x, terrainHeight(x, z), z, Math.atan2(dirX, dirZ));
  for (let f = 0; f < 3; f += 1) her.step(DT, 0, 0, false);
  const track: Vector3[] = [];
  for (let t = 0; t < seconds; t += DT) {
    her.step(DT, dirX, dirZ, false);
    track.push(her.position.clone());
  }
  return track;
}

/** Her speed along x over the last second of `track`, as a share of her walk. */
function alongShare(track: readonly Vector3[]): number {
  const n = Math.round(1 / DT);
  const a = track[track.length - 1 - n]!;
  const b = track[track.length - 1]!;
  return (b.x - a.x) / (n * DT) / PLAYER_MAX_SPEED;
}

/**
 * Met at `angle` degrees between her walk and the wall's face (90 is head-on):
 * the wall along x at z = 0, she comes from -z heading +x and +z.
 */
function slideAlong(kind: 'wall' | 'railing', angle: number): { share: number; through: boolean } {
  const physics = new Physics();
  layTerrainGround(physics, -REACH - 4, REACH + 4, -REACH - 4, REACH + 4, 0.5);
  const half = kind === 'wall' ? 0.22 : 0.05;
  const height = kind === 'wall' ? 2 : 1;
  const colliders = [];
  if (kind === 'wall') colliders.push(plantBox(physics, 0, 0, { halfX: REACH, halfZ: half, height }, 'wall'));
  else for (let x = -REACH; x < REACH; x += PIECE) colliders.push(plantBox(physics, x + PIECE / 2, 0, { halfX: PIECE / 2, halfZ: half, height }, 'railing'));
  const a = (angle * Math.PI) / 180;
  const dirX = Math.cos(a);
  const dirZ = Math.sin(a);
  // She reaches the wall about 1 s in, at x ≈ -12 + …, well inside its reach.
  const back = 4;
  const her = new RealPlayer(physics, -12 - dirX * back, -half - PLAYER_RADIUS - dirZ * back);
  const track = walk(her, -12 - dirX * back, -half - PLAYER_RADIUS - dirZ * back, dirX, dirZ, 3);
  const through = track.some((p) => inBoxFrame(colliders[0]!, p.x, p.y, p.z).z > -half && p.z > 0);
  return { share: alongShare(track), through };
}

/** A round post of `radius` at the origin, her path `offset` metres off its middle along +z: her distance in 2 s as a share of the open ground's. */
function roundPost(radius: number, offset: number): { share: number; past: boolean; inside: boolean } {
  const run = (withPost: boolean): { track: Vector3[]; physics: Physics } => {
    const physics = new Physics();
    layTerrainGround(physics, -8, 8, -12, 16, 0.5);
    if (withPost) {
      const ground = new Vector3(0, terrainHeight(0, 0), 0);
      const up = upAt(ground.x, ground.y, ground.z);
      const turn = new Quaternion().setFromUnitVectors(LOCAL_UP, up);
      const centre = ground.clone().addScaledVector(up, (3 - PLANT_SINK) / 2);
      physics.addStatic(
        physics.R.ColliderDesc.cylinder((3 + PLANT_SINK) / 2, radius)
          .setTranslation(centre.x, centre.y, centre.z)
          .setRotation({ x: turn.x, y: turn.y, z: turn.z, w: turn.w }),
        'post',
      );
      physics.stepWorld();
    }
    const her = new RealPlayer(physics, offset, -6);
    return { track: walk(her, offset, -6, 0, 1, 2), physics };
  };
  const open = run(false).track;
  const posted = run(true).track;
  const share = (posted[posted.length - 1]!.z + 6) / (open[open.length - 1]!.z + 6);
  const past = posted[posted.length - 1]!.z > radius + PLAYER_RADIUS;
  const inside = posted.some((p) => Math.hypot(p.x, p.z) < radius + PLAYER_RADIUS - 0.05);
  return { share, past, inside };
}

/** A 2 m box with a corner at the origin (it fills +x, +z), her path along +z clipping it by `clip` metres: her distance in 2 s as a share of the open ground's. */
function boxCorner(clip: number): { share: number; past: boolean } {
  const run = (withBox: boolean): Vector3[] => {
    const physics = new Physics();
    layTerrainGround(physics, -8, 8, -12, 16, 0.5);
    if (withBox) plantBox(physics, 1, 1, { halfX: 1, halfZ: 1, height: 2 }, 'box');
    const x = -PLAYER_RADIUS + clip;
    const her = new RealPlayer(physics, x, -6);
    return walk(her, x, -6, 0, 1, 2);
  };
  const open = run(false);
  const boxed = run(true);
  const end = boxed[boxed.length - 1]!;
  return { share: (end.z + 6) / (open[open.length - 1]!.z + 6), past: end.z > 2 };
}

function solids(): void {
  say('\nSLIDING ALONG (speed kept along it over the last second, share of her walk; pure projection would keep cos of the angle)');
  for (const kind of ['wall', 'railing'] as const) {
    for (const angle of [30, 60, 90]) {
      const r = slideAlong(kind, angle);
      say(`  ${kind.padEnd(7)} at ${String(angle).padStart(2)}°${angle === 90 ? ' (control: head-on)' : ''}: ${pct(r.share)} (projection ${pct(Math.cos((angle * Math.PI) / 180))})${r.through ? '  THROUGH IT' : ''}`);
    }
  }
  say('\nROUND A POST (distance in 2 s, share of open ground)');
  for (const [what, radius] of [
    ['lamp post r0.1', 0.1],
    ['tree trunk r0.3', 0.3],
  ] as const) {
    for (const offset of [0, 0.3, 0.6]) {
      const r = roundPost(radius, offset);
      say(`  ${what}, path ${offset.toFixed(1)} m off${offset === 0 ? ' (head-on)' : ''}: ${pct(r.share)}${r.past ? ', past it' : ', held'}${r.inside ? '  INSIDE IT' : ''}`);
    }
  }
  say('\nROUND A BOX CORNER (distance in 2 s, share of open ground)');
  for (const clip of [0.2, 0.4]) {
    const r = boxCorner(clip);
    say(`  clipping it by ${clip.toFixed(1)} m: ${pct(r.share)}${r.past ? ', past it' : ', held'}`);
  }
}

// ---------------------------------------------------------------------------
// The slide's way up: the real park
// ---------------------------------------------------------------------------

/** Up the slide: the chute's own parameter (0 top, 1 mouth) this far up, metres of chute ≈ (1 - UP_T) × its length. */
const UP_T = 0.93;
/** How far out from the mouth she starts, metres. */
const OUT = 3;
const SLIDE_SECONDS = 6;

async function slide(): Promise<void> {
  const { buildHeadlessPark } = await import('./park-harness.mts');
  const park = buildHeadlessPark();
  const world = park.world;
  const chute = world.building.ginormousSlide;
  const samples: Vector3[] = [];
  const N = 800;
  for (let i = 0; i <= N; i += 1) samples.push(chute.pointAt(i / N, new Vector3()));
  /** Her place on the chute: its parameter, and how far she is off its centre line. */
  const onChute = (p: Vector3): { t: number; off: number } => {
    let best = Infinity;
    let at = 1;
    for (let i = 0; i <= N; i += 1) {
      const d = samples[i]!.distanceToSquared(p);
      if (d < best) {
        best = d;
        at = i / N;
      }
    }
    return { t: at, off: Math.sqrt(best) };
  };
  const mouth = chute.pointAt(1, new Vector3());
  const down = chute.tangentAt(1, new Vector3());
  const flat = Math.hypot(down.x, down.z);
  // Up the chute, flat: back the way a rider comes down.
  const ux = -down.x / flat;
  const uz = -down.z / flat;
  const sx = mouth.x - ux * OUT;
  const sz = mouth.z - uz * OUT;
  const facing = (Math.atan2(ux, uz) * 180) / Math.PI;
  const floor = world.physics.groundBelow(sx, mouth.y + 3, sz, 10)?.y ?? terrainHeight(sx, sz);
  say(`\nTHE SLIDE'S WAY UP (seed's park; mouth at ${mouth.x.toFixed(2)}, ${mouth.z.toFixed(2)}; start ${sx.toFixed(2)}, ${sz.toFixed(2)} facing ${facing.toFixed(0)}°; up = chute t ≤ ${UP_T}, ${((1 - UP_T) * chute.length).toFixed(1)} m of chute)`);
  say(`  /spawn?pos=${sx.toFixed(2)},${sz.toFixed(2)}&facing=${facing.toFixed(0)}`);
  const her = new RealPlayer(world.physics, sx, sz);
  let up = 0;
  let tried = 0;
  const line: string[] = [];
  for (const off of [-70, -40, -30, -20, -10, 0, 10, 20, 30, 40, 70]) {
    const a = (off * Math.PI) / 180;
    // Turned `off` degrees about up from the chute's way up.
    const dx = ux * Math.cos(a) + uz * Math.sin(a);
    const dz = -ux * Math.sin(a) + uz * Math.cos(a);
    her.teleportTo(sx, floor, sz, Math.atan2(dx, dz));
    for (let f = 0; f < 30; f += 1) her.step(DT, 0, 0, false);
    let best = 1;
    for (let t = 0; t < SLIDE_SECONDS; t += DT) {
      her.step(DT, dx, dz, false);
      const c = onChute(her.position);
      if (c.off < 1.5 && c.t < best) best = c.t;
      if (best <= UP_T) break;
    }
    const got = best <= UP_T;
    if (Math.abs(off) <= 40) {
      tried += 1;
      if (got) up += 1;
    }
    line.push(`${off > 0 ? '+' : ''}${off}°:${got ? 'UP' : `no (${((1 - best) * chute.length).toFixed(1)} m)`}`);
  }
  say(`  ${line.join('  ')}`);
  say(`  up the slide from -40°..+40°: ${up} of ${tried}; ±70° are the control (must miss)`);

  // Inside the chute: from 4 m up it, the stick held off the chute's own line
  // where she is (a thumb that roughly follows it), for 8 s.
  say(`\nUP THE CHUTE, PUSHING OFF ITS LINE (metres of chute climbed in ${CLIMB_SECONDS} s from t = ${CLIMB_FROM}; dead on its line climbs ${(PLAYER_MAX_SPEED * CLIMB_SECONDS).toFixed(0)})`);
  const p0 = chute.pointAt(CLIMB_FROM, new Vector3());
  const climbs: string[] = [];
  for (const off of [0, -20, 20, -40, 40]) {
    const a = (off * Math.PI) / 180;
    her.teleportTo(p0.x, p0.y + 0.1, p0.z, 0);
    for (let f = 0; f < 30; f += 1) her.step(DT, 0, 0, false);
    let best = CLIMB_FROM;
    let stalled = 0;
    for (let t = 0; t < CLIMB_SECONDS; t += DT) {
      const c = onChute(her.position);
      const tan = chute.tangentAt(c.t, new Vector3());
      const f = Math.hypot(tan.x, tan.z);
      const vx = -tan.x / f;
      const vz = -tan.z / f;
      her.step(DT, vx * Math.cos(a) + vz * Math.sin(a), -vx * Math.sin(a) + vz * Math.cos(a), false);
      if (c.off < 1.5) best = Math.min(best, c.t);
      if (Math.hypot(her.insides.velocity.x, her.insides.velocity.z) < 1) stalled += DT;
    }
    climbs.push(`${off > 0 ? '+' : ''}${off}°: ${((CLIMB_FROM - best) * chute.length).toFixed(1)} m${stalled > 0.2 ? ` (under 1 m/s for ${stalled.toFixed(1)} s)` : ''}`);
  }
  say(`  ${climbs.join('  ')}`);
}

const CLIMB_FROM = 0.95;
const CLIMB_SECONDS = 8;

if (PART === 'all' || PART === 'solids') solids();
if (PART === 'all' || PART === 'slide') await slide();
