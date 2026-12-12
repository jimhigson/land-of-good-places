/**
 * **Where can she get to, jumping included — and can she always get back?**
 * The reachability instrument behind `check:solids`' census, on her body
 * (#891: the physics port).
 *
 * Everything is asked of the physics world the game runs on, and of nothing
 * else: no old collision engine, no walk sampler, no lattice.
 *
 * - **Walking** is a flood over a half-metre grid ({@link Flood}): from where
 *   she stands, the next cell is where her body (`PLAYER_RADIUS`,
 *   `KID_HEIGHT`) comes to rest there — dropped onto the floor from a step up
 *   (`BUILDING_STEP_UP`, the step her character controller climbs), or from
 *   level with her feet (so a lintel over a doorway does not shut it), and
 *   only if it fits standing there (`Physics.fitsLetDown`). Walking down is
 *   any drop; walking up is never more than the step. A wall thinner than a
 *   cell still blocks: her body is 1.24 m round, so a cell either side of a
 *   10 cm fence is a cell she does not fit in.
 *
 *   The flood is directed — a drop is one way — and every edge is kept, so
 *   **home** ({@link Census.home}) is the ground she can walk to from the
 *   start *and walk back from*. Everything else she reaches is somewhere she
 *   must be shown to get back from.
 * - **Jumping** is asked of **the real `Player`**, on her body, frame by
 *   frame with the world stepped as `Game.tick` steps it ({@link Girl}, over
 *   `scripts/realPlayer.mts`): run at a place and press jump, and a place
 *   counts as reached only where she actually came down. Where to try is
 *   found from the flood's edge: every cell she walks to with something she
 *   cannot walk onto beside it is a place to jump from, and every spot within
 *   a jump's height and a few metres beyond, where her body fits and the
 *   flood has not been, is a place to jump to. The formula picks where to
 *   try; only her body says yes. (CLAUDE.md: a flood that agrees with you for
 *   the wrong reason is worse than none — and a jump is exactly where a
 *   formula would.)
 *
 * Every landing is asked whether her body ended inside anything: the
 * character controller never puts her there, and that is the claim measured
 * ({@link Census.inside}).
 */
import { Quaternion, Vector3 } from 'three';
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { PEOPLE_GROUPS, type Collider, type Physics } from '../../src/physics/Physics.ts';
import { BUILDING_STEP_UP, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { JUMP_APEX_HEIGHT } from '../../src/entities/Player.ts';
import { upFor } from '../../src/world/up.ts';
import { SPACE_GARDEN, spaceAt } from '../../src/world/spaces.ts';
import { localToWorld } from '../../src/world/spaceOrigins.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { RealPlayer } from '../realPlayer.mts';

/** Her body, as the physics knows it. */
export const HER = { radius: PLAYER_RADIUS, height: KID_HEIGHT } as const;
/** Questions about where she fits: past the people, who move, and past her own body. */
const PAST_PEOPLE = { people: false } as const;

export interface Stand {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** What a collider is, for a census line: its `what` and its owner, or 'nothing'. */
export interface What {
  readonly what: string;
  readonly owner: string;
  readonly collider: Collider | null;
}

const NOTHING: What = { what: 'nothing', owner: '', collider: null };

/**
 * **The floor a spot without a height means** — the ground in the garden, an
 * interior's own floor plate anywhere else: what `Player.teleport` stands her
 * on (its `floorOfSpaceAt`, which is private).
 */
export function floorOfSpace(x: number, z: number): number {
  const space = spaceAt(x, z);
  if (space === SPACE_GARDEN) return terrainHeight(x, z);
  return localToWorld(space, x, 0, z)?.y ?? terrainHeight(x, z);
}

/** Where her body stands nearest `(x, z)` on the floor of its space, within `reach` metres — or null. */
export function standOnFloor(physics: Physics, x: number, z: number, reach = 3): Stand | null {
  return physics.standingSpot(HER, x, floorOfSpace(x, z), z, reach, PAST_PEOPLE);
}

/** The filter that asks past the people: every solid but her, the crowd and the pets (`Physics`'s own `ASK_PAST_PEOPLE`). */
export const PAST_PEOPLE_GROUPS = ((0xffff << 16) | (0xffff & ~(PEOPLE_GROUPS >>> 16))) >>> 0;

/** Is `collider` one of the people (her, the crowd, the pets)? */
export const isPerson = (collider: Collider): boolean => collider.collisionGroups() === PEOPLE_GROUPS;

/** What `collider` is. */
export function whatOf(physics: Physics, collider: Collider): What {
  const info = physics.infoOf(collider);
  return { what: info?.what ?? '(unnamed)', owner: info?.owner ?? '', collider };
}

/** What is under `(x, y, z)`, straight down along up, within `reach`: a ray from her middle. */
export function whatIsUnder(physics: Physics, at: Stand, reach = 0.4): What {
  const hit = physics.groundBelow(at.x, at.y + 0.1, at.z, reach + 0.1);
  return hit ? whatOf(physics, hit.collider) : NOTHING;
}

const _up = new Vector3();
const _centre = new Vector3();
const _turn = new Quaternion();
// flat-ok: a capsule's own axis in its own frame, turned onto up as Physics turns hers.
const _Y = new Vector3(0, 1, 0);
const capsules = new Map<string, RAPIER_NS.Capsule>();
function capsuleOf(physics: Physics, radius: number, height: number): RAPIER_NS.Capsule {
  const key = `${radius.toFixed(4)}:${height.toFixed(4)}`;
  let capsule = capsules.get(key);
  if (!capsule) capsules.set(key, (capsule = new physics.R.Capsule(Math.max(0, height / 2 - radius), radius)));
  return capsule;
}
/** A body `height` tall stood along up with its feet at `at`: its middle and turn, into `_centre` and `_turn`. */
function standBody(at: Stand, height: number): void {
  upFor(at.x, at.y, at.z, _up);
  _centre.set(at.x, at.y, at.z).addScaledVector(_up, height / 2);
  _turn.setFromUnitVectors(_Y, _up);
}

/**
 * **What her body stands on, standing with its feet at `at`**: her capsule,
 * a shade slimmer than she is (so a wall she is touching is not what she
 * stands on), swept down from a half-skin over her feet — the first solid it
 * meets within 0.2 m. Exact where a ray from her middle is not: at a ledge she
 * stands on its edge with her middle over the drop.
 */
export function standsOn(physics: Physics, at: Stand, shape: { radius: number; height: number } = HER): What {
  physics.flush();
  const slim = capsuleOf(physics, shape.radius - 0.005, shape.height);
  standBody(at, shape.height);
  _centre.addScaledVector(_up, 0.005);
  const hit = physics.world.castShape(
    _centre,
    _turn,
    { x: -_up.x, y: -_up.y, z: -_up.z },
    slim,
    0,
    0.2,
    true,
    physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
    PAST_PEOPLE_GROUPS,
  );
  return hit ? whatOf(physics, hit.collider) : NOTHING;
}

/**
 * **Every solid a body standing with its feet at `at` is inside of, by more
 * than `margin` metres**, deepest first — anything but the people, `exclude`,
 * and what `only` says no to. `depth` is the penetration Rapier reports
 * between the body's capsule and the solid. The character controller keeps
 * her a skin clear of everything, so a body deeper than a contact's rounding
 * is somewhere a child cannot be.
 */
export function insideOf(
  physics: Physics,
  at: Stand,
  margin = 0.02,
  exclude: Collider | null = null,
  only?: (collider: Collider) => boolean,
  shape: { radius: number; height: number } = HER,
): (What & { depth: number })[] {
  physics.flush();
  const body = capsuleOf(physics, shape.radius, shape.height);
  standBody(at, shape.height);
  const found: (What & { depth: number })[] = [];
  physics.world.intersectionsWithShape(
    _centre,
    _turn,
    body,
    (collider) => {
      if (collider === exclude || isPerson(collider) || (only && !only(collider))) return true;
      const contact = collider.contactShape(body, _centre, _turn, 0);
      const depth = contact ? -contact.distance : 0;
      if (depth > margin) found.push({ ...whatOf(physics, collider), depth });
      return true;
    },
    physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
  );
  return found.sort((a, b) => b.depth - a.depth);
}

/** The room over feet at `at`, metres: a ray straight up along up, past the people, to the first solid; `Infinity` if open to the sky within `reach`. */
export function roomOver(physics: Physics, at: Stand, reach = 60): number {
  physics.flush();
  upFor(at.x, at.y, at.z, _up);
  const ray = new physics.R.Ray({ x: at.x + _up.x * 0.02, y: at.y + _up.y * 0.02, z: at.z + _up.z * 0.02 }, { x: _up.x, y: _up.y, z: _up.z });
  const hit = physics.world.castRay(ray, reach, false, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, PAST_PEOPLE_GROUPS);
  return hit ? hit.timeOfImpact + 0.02 : Infinity;
}

/** A solid's extent in the world: its bounding box, from its own shape and pose. */
export interface Extent {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** The middle of its box in plan. */
  readonly x: number;
  readonly z: number;
  /** Half its box's diagonal in plan. */
  readonly reach: number;
}

const _q = new Quaternion();
/** Every point that bounds `collider`'s shape, in the world: a box's corners, a hull's or a mesh's vertices, a capsule's or a ball's box. */
export function pointsOf(collider: Collider): Vector3[] {
  const t = collider.translation();
  const r = collider.rotation();
  _q.set(r.x, r.y, r.z, r.w);
  const local: [number, number, number][] = [];
  const half = collider.halfExtents();
  const vertices = half ? null : collider.vertices();
  if (half) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) local.push([sx * half.x, sy * half.y, sz * half.z]);
  } else if (vertices && vertices.length) {
    for (let i = 0; i + 2 < vertices.length; i += 3) local.push([vertices[i]!, vertices[i + 1]!, vertices[i + 2]!]);
  } else {
    const radius = collider.radius() || 0;
    const halfHeight = collider.halfHeight() || 0;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) local.push([sx * radius, sy * (radius + halfHeight), sz * radius]);
  }
  return local.map(([x, y, z]) => new Vector3(x, y, z).applyQuaternion(_q).add(new Vector3(t.x, t.y, t.z)));
}

/** `collider`'s extent in the world ({@link pointsOf}'s box). */
export function extentOf(collider: Collider): Extent {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pointsOf(collider)) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return { minX, maxX, minY, maxY, minZ, maxZ, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, reach: Math.hypot(maxX - minX, maxZ - minZ) / 2 };
}

/** Every collider in the physics world, with what it is. */
export function everyCollider(physics: Physics): What[] {
  physics.flush();
  const all: What[] = [];
  physics.world.forEachCollider((collider) => {
    all.push(whatOf(physics, collider));
  });
  return all;
}

// ------------------------------------------------------------------ the girl

/** The stick: a world direction in plan, at full tilt (or none), sprinting or not, and jump pressed this frame. */
export interface Stick {
  readonly dx: number;
  readonly dz: number;
  readonly sprint?: boolean;
  readonly jump?: boolean;
}

/**
 * **The real child, for the census's runs and jumps**: one `Player`
 * (`RealPlayer`), stood wherever a run starts — through `teleportTo`, the
 * put-down rule every placement in the game goes through — and driven frame
 * by frame, the world stepped after each, as `Game.tick` drives her.
 */
export class Girl {
  readonly real: RealPlayer;
  readonly physics: Physics;
  /** Frames she has been driven, for a cost line. */
  frames = 0;
  /** Runs started, for a cost line. */
  runs = 0;
  constructor(physics: Physics, x: number, z: number) {
    this.real = new RealPlayer(physics, x, z);
    this.physics = physics;
  }
  get body(): RealPlayer['insides']['body'] {
    return this.real.insides.body;
  }
  get collider(): Collider {
    return this.body.collider;
  }
  get feet(): Stand {
    const p = this.real.position;
    return { x: p.x, y: p.y, z: p.z };
  }
  get airborne(): boolean {
    return this.real.player.isAirborne;
  }
  /** Stands her at `at` (through the put-down rule), still. */
  place(at: Stand): void {
    this.runs += 1;
    this.real.teleportTo(at.x, at.y, at.z);
  }
  /** One frame. */
  step(dt: number, stick: Stick): void {
    this.frames += 1;
    this.real.step(dt, stick.dx, stick.dz, stick.sprint ?? false, stick.jump ?? false);
  }
  /** What she is standing on now. */
  on(): What {
    const ground = this.body.ground;
    if (!ground || this.airborne) return NOTHING;
    const info = this.physics.infoOf(ground);
    return { what: info?.what ?? '(unnamed)', owner: info?.owner ?? '', collider: ground };
  }
  /** What her body is inside of where she stands now, past her own body, deeper than `margin`. */
  inside(margin = 0.02): (What & { depth: number })[] {
    return insideOf(this.physics, this.feet, margin, this.collider);
  }
}

/** Where a run ended: her feet, what she stands on, and whether she was on her feet at all. */
export interface Landing extends Stand {
  readonly on: What;
  readonly grounded: boolean;
}

/**
 * **One run-and-jump, by her**: from `from`, sprint at `aim`, press jump once
 * — when within `jumpAt` of it, or the moment her run stalls against
 * something (a child running at a fence jumps there) — keep steering at it
 * until she has landed, then let her settle. Where she came to rest, or null
 * if she never jumped or never landed.
 */
export function runAndJump(girl: Girl, from: Stand, aim: { x: number; z: number }, jumpAt: number, fps = 60, trail?: { x: number; z: number }[]): Landing | null {
  const dt = 1 / fps;
  girl.place(from);
  let jumped = false;
  let leftTheGround = false;
  let landedAt = -1;
  let grounded = 0;
  const recent: number[] = [];
  const stall = Math.max(1, Math.round(0.12 / dt));
  const settle = Math.ceil(0.25 / dt);
  // On her feet this long before it is a landing: her controller's step can
  // put her on a top for a frame mid-jump and she rises on off it.
  const landed = Math.max(1, Math.ceil(0.05 / dt));
  const frames = Math.ceil(3.5 / dt);
  trail?.push({ x: girl.feet.x, z: girl.feet.z });
  for (let frame = 0; frame < frames; frame += 1) {
    const p = girl.real.position;
    const dx = aim.x - p.x;
    const dz = aim.z - p.z;
    const d = Math.hypot(dx, dz);
    recent.push(d);
    const stalled = recent.length > stall && (recent[recent.length - 1 - stall] ?? d) - d < 0.02;
    const press = !jumped && !girl.airborne && (d <= jumpAt || stalled);
    if (press) jumped = true;
    const steer = landedAt < 0 && d > 0.2;
    girl.step(dt, { dx: steer ? dx / d : 0, dz: steer ? dz / d : 0, sprint: true, jump: press });
    trail?.push({ x: girl.feet.x, z: girl.feet.z });
    if (jumped && girl.airborne) leftTheGround = true;
    grounded = girl.airborne ? 0 : grounded + 1;
    if (leftTheGround && landedAt < 0 && grounded >= landed) landedAt = frame;
    if (landedAt >= 0 && frame >= landedAt + settle) break;
  }
  if (!jumped || landedAt < 0 || girl.airborne) return null;
  return { ...girl.feet, on: girl.on(), grounded: true };
}

/**
 * **Does she walk from `from` to within `near` of `to`?** Steered straight at
 * it, a walk, for up to `seconds`.
 */
export function walksTo(girl: Girl, from: Stand, to: { x: number; z: number }, seconds = 4, near = 0.5, fps = 60): Landing {
  const dt = 1 / fps;
  girl.place(from);
  for (let t = 0; t < seconds; t += dt) {
    const p = girl.real.position;
    const dx = to.x - p.x;
    const dz = to.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < near * 0.6) break;
    girl.step(dt, { dx: dx / d, dz: dz / d });
  }
  for (let t = 0; t < 0.25; t += dt) girl.step(dt, { dx: 0, dz: 0 });
  return { ...girl.feet, on: girl.on(), grounded: !girl.airborne };
}

// ------------------------------------------------------------------ the flood

/** The flood's grid, metres. */
export const CELL = 0.5;
/** The furthest a walk off an edge is followed down, metres. */
const FALL = 30;
const DIRS: readonly (readonly [number, number])[] = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
];

export interface Node extends Stand {
  readonly i: number;
  readonly j: number;
  /** Which growth found it: 0 the start's, then one per landing that opened new ground. */
  readonly growth: number;
  /** Cells she walks to from here (directed: a drop is one way). */
  readonly next: number[];
  /** Directions (indexes into the eight) she cannot walk to from here: something she does not walk onto stands there. */
  blocked: number;
}

/**
 * **Where she walks**, on the physics world: a directed flood over a
 * {@link CELL} grid, every cell where her body stands, every edge a walk from
 * one to the next (a step up at most `BUILDING_STEP_UP`, a drop any
 * distance).
 */
export class Flood {
  readonly nodes: Node[] = [];
  private readonly cells = new Map<string, number[]>();
  /** Cells asked, for a cost line. */
  asked = 0;
  private readonly physics: Physics;
  private readonly inSpace: (x: number, z: number) => boolean;
  /** At most this many nodes; a flood that reaches it says so. */
  readonly limit: number;
  overflowed = false;
  constructor(physics: Physics, inSpace: (x: number, z: number) => boolean, limit = 900_000) {
    this.physics = physics;
    this.inSpace = inSpace;
    this.limit = limit;
  }
  private key(i: number, j: number): string {
    return `${i},${j}`;
  }
  /** The node in cell `(i, j)` at the level of `y`, if any. */
  private at(i: number, j: number, y: number): number {
    const list = this.cells.get(this.key(i, j));
    if (!list) return -1;
    for (const index of list) if (Math.abs(this.nodes[index]!.y - y) < 0.3) return index;
    return -1;
  }
  /** Is there a node within `reach` in plan of `(x, z)`, at the level of `y` (within `dy`)? */
  has(x: number, z: number, y: number, reach = CELL * 0.75, dy = 0.35): boolean {
    return this.nearest(x, z, y, reach, dy) >= 0;
  }
  /** The nearest node within `reach` in plan at the level of `y`, or -1. */
  nearest(x: number, z: number, y: number, reach = CELL * 0.75, dy = 0.35): number {
    const ci = Math.round(x / CELL);
    const cj = Math.round(z / CELL);
    const span = Math.ceil(reach / CELL);
    let best = -1;
    let bestD = reach;
    for (let i = ci - span; i <= ci + span; i += 1) {
      for (let j = cj - span; j <= cj + span; j += 1) {
        for (const index of this.cells.get(this.key(i, j)) ?? []) {
          const n = this.nodes[index]!;
          if (Math.abs(n.y - y) > dy) continue;
          const d = Math.hypot(n.x - x, n.z - z);
          if (d <= bestD) {
            bestD = d;
            best = index;
          }
        }
      }
    }
    return best;
  }
  /** Every node within `reach` in plan of `(x, z)`. */
  around(x: number, z: number, reach: number): number[] {
    const ci = Math.round(x / CELL);
    const cj = Math.round(z / CELL);
    const span = Math.ceil(reach / CELL);
    const out: number[] = [];
    for (let i = ci - span; i <= ci + span; i += 1) {
      for (let j = cj - span; j <= cj + span; j += 1) {
        for (const index of this.cells.get(this.key(i, j)) ?? []) {
          const n = this.nodes[index]!;
          if (Math.hypot(n.x - x, n.z - z) <= reach) out.push(index);
        }
      }
    }
    return out;
  }

  /**
   * Where her body comes to rest at `(x, z)` walking there from feet at `y`:
   * the floor a step up if there is one she fits on, else the floor level
   * with her or below; null where she does not fit.
   */
  restAt(x: number, y: number, z: number): Stand | null {
    this.asked += 1;
    const physics = this.physics;
    const level = physics.floorBelow(HER, x, y + 0.05, z, FALL, PAST_PEOPLE);
    const stepUp = physics.floorBelow(HER, x, y + BUILDING_STEP_UP, z, BUILDING_STEP_UP + 0.1, PAST_PEOPLE);
    const to = stepUp && (!level || stepUp.y > level.y + 0.02) ? stepUp : level;
    // Asked as a body just let down is (`fitsLetDown`, measured): the yes/no
    // overlap refused every cell of the castle's leaning courtyard floor a
    // millimetre out, so each landing there was a place on its own (12 Dec 2026).
    if (!to || !physics.fitsLetDown(HER, to, PAST_PEOPLE)) return null;
    return to;
  }

  /** Adds a node, or finds the one already there. */
  private add(stand: Stand, i: number, j: number, growth: number): { index: number; fresh: boolean } {
    const found = this.at(i, j, stand.y);
    if (found >= 0) return { index: found, fresh: false };
    const index = this.nodes.length;
    this.nodes.push({ x: stand.x, y: stand.y, z: stand.z, i, j, growth, next: [], blocked: 0 });
    const key = this.key(i, j);
    const list = this.cells.get(key);
    if (list) list.push(index);
    else this.cells.set(key, [index]);
    return { index, fresh: true };
  }

  /**
   * **Grows the flood from `from`** (where she stands) as growth number
   * `growth`: every cell she walks to that it does not have. Returns the
   * nodes added; `stop` ends it at the first node it says yes to.
   */
  grow(from: Stand, growth: number, stop?: (node: Node) => boolean): { added: number[]; stopped: boolean; seed: number } {
    const added: number[] = [];
    // The seed: her own spot, in its own cell.
    const si = Math.round(from.x / CELL);
    const sj = Math.round(from.z / CELL);
    const seeded = this.add(from, si, sj, growth);
    if (seeded.fresh) added.push(seeded.index);
    if (stop?.(this.nodes[seeded.index]!)) return { added, stopped: true, seed: seeded.index };
    const queue: number[] = seeded.fresh ? [seeded.index] : [];
    let head = 0;
    while (head < queue.length) {
      if (this.nodes.length >= this.limit) {
        this.overflowed = true;
        break;
      }
      const index = queue[head++]!;
      const n = this.nodes[index]!;
      for (let d = 0; d < DIRS.length; d += 1) {
        const [di, dj] = DIRS[d]!;
        const i = n.i + di;
        const j = n.j + dj;
        const x = i * CELL;
        const z = j * CELL;
        if (!this.inSpace(x, z)) continue;
        const to = this.restAt(x, n.y, z);
        if (!to) {
          n.blocked |= 1 << d;
          continue;
        }
        // Something she walks onto, not the floor: it stood higher than a
        // step over where she would walk round it — a wall's face she
        // cannot climb is `blocked`; a top a step up is walked onto.
        const { index: next, fresh } = this.add(to, i, j, growth);
        if (!n.next.includes(next)) n.next.push(next);
        if (fresh) {
          added.push(next);
          if (stop?.(this.nodes[next]!)) return { added, stopped: true, seed: seeded.index };
          queue.push(next);
        }
      }
    }
    return { added, stopped: false, seed: seeded.index };
  }

}

// ------------------------------------------------------------------ the census

export interface CensusOptions {
  readonly girl: Girl;
  readonly start: Stand;
  /** Only cells this says are in the space: where a census may walk, and jump to. */
  readonly inSpace: (x: number, z: number) => boolean;
  readonly fps?: number;
  /** Stop at the first place she stands that this says yes to (a search, not a census: nothing about getting back is asked). */
  readonly until?: (at: Stand) => boolean;
  /** At most this many runs (a search's budget); a census has none. */
  readonly maxRuns?: number;
  /** At most this many runs at getting back from any one place she is stuck (default 160). */
  readonly escapeRuns?: number;
  /**
   * **Did she go through a door between these two frames?** A doorway's band fires when she *crosses* it
   * (`tapSpacing.ts`'s `bandCrossed`, swept against her last position), so a run-and-jump that clears the band
   * has taken her out of the building at the frame it crossed — she is in the next space, not landed on the far
   * strip of this one. Asked of every frame of every run; one that says yes is not a landing here.
   */
  readonly crossesDoor?: (fromX: number, fromZ: number, toX: number, toZ: number, y: number) => boolean;
  /**
   * **Is `(x, z)` in a doorway's band on the storey of feet at `y`?** A door she walks into is a way back:
   * it takes her out of this space the way the game does (the band fires under her), into a space with
   * its own census and its own door out. The flood never steps into a band — what is past a door is the
   * other space's — so without this a place whose only way out is its door was "one-way" (the castle's
   * hollow, 12 Dec 2026, where she walks round the lobby wall into the front door's band).
   */
  readonly atDoor?: (x: number, z: number, y: number) => boolean;
}

export interface CensusCost {
  floodMs: number;
  candidatesMs: number;
  runsMs: number;
  escapeMs: number;
  cellsAsked: number;
  runs: number;
  escapeRuns: number;
  frames: number;
  candidates: number;
  /** Run-and-jumps that went through a door on the way and so landed nowhere in this space ({@link CensusOptions.crossesDoor}). */
  doorCrossings: number;
}

/** A place she got to and cannot walk straight back from: nodes joined by walking, and whether her own moves got her back from it. */
export interface Away {
  /** The node she first came to it at. */
  readonly entry: Node;
  readonly lowest: Node;
  readonly nodes: readonly number[];
  /** `'walked or dropped to'` (off an edge from the start's walk) or `'jumped to'`. */
  readonly how: string;
  /** What her body stands on at its entry. */
  readonly on: What;
  /** Did her own walking and jumping get her back to where she can walk to the start from? */
  escaped: boolean;
  /** How, when she did: the run that did it. */
  by: string;
  /** Runs at getting back from here. */
  tries: number;
}

export interface Census {
  readonly flood: Flood;
  /** Nodes she walks to from the start and walks back from: home. */
  readonly home: ReadonlySet<number>;
  /** Nodes from which her own walking and jumping get her back to the start. */
  readonly back: ReadonlySet<number>;
  /** Is `(x, z, y)` a node she gets back from? */
  readonly getsBackFrom: (x: number, z: number, y: number) => boolean;
  /** Is `(x, z, y)` home? */
  readonly isHome: (x: number, z: number, y: number) => boolean;
  /** Every place she stood: each node's own spot and what it stands on, and every landing. */
  readonly stands: readonly Reached[];
  /** Places she got to that are not home and that she does not walk back from, grouped by walking. */
  readonly away: readonly Away[];
  /** Landings that left her body inside something. */
  readonly inside: readonly { readonly at: Stand; readonly in: string; readonly depth: number; readonly how: string }[];
  readonly landings: number;
  /** Places she walks into a door from ({@link CensusOptions.atDoor}): ways back as good as the start. */
  readonly doorways: number;
  readonly stopped: boolean;
  readonly cost: CensusCost;
}

/** A place she reached and what she stood on there. */
export interface Reached {
  readonly at: Stand;
  readonly on: What;
  /** `'walk'`: the flood walked onto it. `'jump'`: a run-and-jump (or a node grown from one) stood her there. */
  readonly how: 'walk' | 'jump';
}

/** How far out of a flood cell she looks for somewhere to jump to, metres. */
const JUMP_LOOK = [0.75, 1.25, 1.75, 2.25, 2.75, 3.5, 4.25] as const;

/**
 * **The census**: the flood from the start, then jumps from its edge to every
 * spot she might come down on that it has not reached, the flood grown from
 * every new landing, until nothing new turns up — chains of jumps, drops and
 * climbs included. Then **the way back**: every place she reached that she
 * does not walk back to the start from is asked again, by her jumping from
 * it at the places she can walk back from, until no more get back.
 */
export function census(options: CensusOptions): Census {
  const { girl, start, inSpace } = options;
  const physics = girl.physics;
  const fps = options.fps ?? 60;
  const flood = new Flood(physics, inSpace);
  const cost: CensusCost = { floodMs: 0, candidatesMs: 0, runsMs: 0, escapeMs: 0, cellsAsked: 0, runs: 0, escapeRuns: 0, frames: 0, candidates: 0, doorCrossings: 0 };
  const framesBefore = girl.frames;
  const runsBefore = girl.runs;
  const inside: { at: Stand; in: string; depth: number; how: string }[] = [];
  const landings: Reached[] = [];
  /** Jumps that came down on a node: from → to. */
  const jumpEdges = new Map<number, Set<number>>();
  let stopped = false;
  const until = options.until;
  const stopAt = until ? (n: Node): boolean => until(n) : undefined;
  let clock = performance.now();
  const spend = (key: 'floodMs' | 'candidatesMs' | 'runsMs' | 'escapeMs'): void => {
    const now = performance.now();
    cost[key] += now - clock;
    clock = now;
  };
  let growths = 0;
  const grow = (from: Stand): number[] => {
    spend('runsMs');
    const grown = flood.grow(from, growths++, stopAt);
    spend('floodMs');
    if (grown.stopped) stopped = true;
    return grown.added;
  };
  /** One run-and-jump from node `from` at `spot`: where it came down, recorded; the node it came down on, or -1. */
  const jump = (from: number, spot: Stand, jumpAt: number, runFrom: Stand): { node: number; fresh: number[]; landed: Landing | null } => {
    const trail: { x: number; z: number }[] = [];
    const landed = runAndJump(girl, runFrom, spot, jumpAt, fps, options.crossesDoor ? trail : undefined);
    if (!landed) return { node: -1, fresh: [], landed };
    if (options.crossesDoor) {
      let prev: { x: number; z: number } = { x: runFrom.x, z: runFrom.z };
      for (const at of [...trail, { x: landed.x, z: landed.z }]) {
        if (options.crossesDoor(prev.x, prev.z, at.x, at.z, runFrom.y)) {
          cost.doorCrossings += 1;
          return { node: -1, fresh: [], landed: null };
        }
        prev = at;
      }
    }
    const how = `a run-and-jump from (${runFrom.x.toFixed(2)}, ${runFrom.y.toFixed(2)}, ${runFrom.z.toFixed(2)}) at (${spot.x.toFixed(2)}, ${spot.y.toFixed(2)}, ${spot.z.toFixed(2)})`;
    const into = girl.inside(0.02);
    if (into.length) inside.push({ at: landed, in: into.map((w) => `${w.what} by ${w.depth.toFixed(3)} m`).join(', '), depth: into[0]!.depth, how });
    if (until?.(landed)) stopped = true;
    let node = flood.nearest(landed.x, landed.z, landed.y, CELL * 0.75, 0.3);
    let fresh: number[] = [];
    if (node < 0 && !stopped) {
      landings.push({ at: landed, on: landed.on, how: 'jump' });
      fresh = grow(landed);
      node = flood.nearest(landed.x, landed.z, landed.y, CELL * 0.75, 0.3);
    }
    if (node >= 0) {
      let set = jumpEdges.get(from);
      if (!set) jumpEdges.set(from, (set = new Set()));
      set.add(node);
    }
    return { node, fresh, landed };
  };
  /** The places to jump to from node `index`, out over what she cannot walk onto: `want` says which spots count. */
  const spotsFrom = (index: number, want: (spot: Stand) => boolean, tried?: Set<string>): { spot: Stand; d: number }[] => {
    const n = flood.nodes[index]!;
    const out: { spot: Stand; d: number }[] = [];
    if (!n.blocked) return out;
    for (let d = 0; d < DIRS.length; d += 1) {
      if (!(n.blocked & (1 << d))) continue;
      const [di, dj] = DIRS[d]!;
      const len = Math.hypot(di, dj);
      for (const k of JUMP_LOOK) {
        const x = n.x + (di / len) * k;
        const z = n.z + (dj / len) * k;
        if (!inSpace(x, z)) break;
        const spot = physics.floorBelow(HER, x, n.y + JUMP_APEX_HEIGHT + 0.05, z, JUMP_APEX_HEIGHT + 0.05 + 6, PAST_PEOPLE);
        if (!spot || !physics.fitsLetDown(HER, spot, PAST_PEOPLE)) continue;
        const key = `${index}>${Math.round(spot.x * 2)},${Math.round(spot.z * 2)},${Math.round(spot.y * 2)}`;
        if (tried?.has(key)) continue;
        if (!want(spot)) continue;
        tried?.add(key);
        out.push({ spot, d: k });
      }
    }
    return out;
  };
  /** A run-up for a jump from `n` at `spot`: a node 2.4 m behind her on her own level, if there is one. */
  const runUp = (n: Node, spot: Stand): Node | null => {
    const back = Math.hypot(spot.x - n.x, spot.z - n.z) || 1;
    const ri = flood.nearest(n.x - ((spot.x - n.x) / back) * 2.4, n.z - ((spot.z - n.z) / back) * 2.4, n.y, CELL, 0.7);
    return ri >= 0 ? flood.nodes[ri]! : null;
  };

  // --- what she reaches ----------------------------------------------------
  let pending: number[] = grow(start);
  /** Target cells (by level) already tried, so a later round tries only new ones. */
  const tried = new Set<string>();
  const triedTargets = new Set<string>();
  while (!stopped && pending.length) {
    const looking = pending;
    pending = [];
    const candidates: { from: number; spot: Stand; d: number }[] = [];
    for (const index of looking) {
      for (const c of spotsFrom(
        index,
        (spot) => {
          const key = `${Math.round(spot.x)},${Math.round(spot.z)},${Math.round(spot.y / 0.5)}`;
          if (triedTargets.has(key) || flood.has(spot.x, spot.z, spot.y, CELL)) return false;
          triedTargets.add(key);
          return true;
        },
        tried,
      )) {
        candidates.push({ from: index, ...c });
      }
    }
    cost.candidates += candidates.length;
    spend('candidatesMs');
    // Nearest first, so a short hop that opens a region spares the long ones into it.
    candidates.sort((a, b) => a.d - b.d);
    for (const { from, spot } of candidates) {
      if (stopped) break;
      if (options.maxRuns !== undefined && girl.runs - runsBefore >= options.maxRuns) break;
      if (flood.has(spot.x, spot.z, spot.y, CELL)) continue;
      const n = flood.nodes[from]!;
      // From where she stands, jumping when stalled or a metre short; and,
      // failing that, from a run-up behind her, jumping a stride further out.
      const first = jump(from, spot, 1.0, n);
      pending.push(...first.fresh);
      if (first.node >= 0 && !first.fresh.length && flood.has(spot.x, spot.z, spot.y, CELL)) continue;
      if (first.fresh.length) continue;
      const behind = runUp(n, spot);
      if (behind) pending.push(...jump(from, spot, 1.8, behind).fresh);
    }
    spend('runsMs');
  }

  // --- and whether she gets back -------------------------------------------
  const startIndex = flood.nearest(start.x, start.z, start.y, CELL, 0.3);
  const reverse = (): Map<number, number[]> => {
    const back = new Map<number, number[]>();
    const link = (from: number, to: number): void => {
      let list = back.get(to);
      if (!list) back.set(to, (list = []));
      list.push(from);
    };
    flood.nodes.forEach((n, index) => {
      for (const next of n.next) link(index, next);
    });
    for (const [from, tos] of jumpEdges) for (const to of tos) link(from, to);
    return back;
  };
  // **Back where she was put, or beside it on its own level.** Where she is
  // put — a lift's landing, a doorway — is not on the half-metre lattice, and
  // a walk back ends on the lattice beside it, never on it: with only the spot
  // itself to get back to, the hotel's ocean room (start 0.4 m off its
  // lattice at the lift) had 1 place of 1169 "home", and every other one a
  // "one-way" (corridor 1 of 704). The lattice places she walks to from it in
  // one step, within a cell and a half and on its own floor, are back too.
  const roots: number[] = startIndex >= 0 ? [startIndex] : [];
  if (startIndex >= 0) {
    for (const next of flood.nodes[startIndex]!.next) {
      const m = flood.nodes[next]!;
      // flat-ok: two nodes of the one lattice, on the same level of it (the census's own floor, in the space's flat frame)
      if (Math.hypot(m.x - start.x, m.z - start.z) <= CELL * 1.5 && Math.abs(m.y - flood.nodes[startIndex]!.y) < 0.05) roots.push(next);
    }
  }
  // **A door she walks into is a way back** ({@link CensusOptions.atDoor}): any
  // place with a cell of a band beside it that she walks onto. Not home —
  // home is walked to and back from the start — but back.
  const doors: number[] = [];
  if (options.atDoor && startIndex >= 0) {
    flood.nodes.forEach((n, index) => {
      for (const [di, dj] of DIRS) {
        const x = (n.i + di) * CELL;
        const z = (n.j + dj) * CELL;
        if (options.atDoor!(x, z, n.y) && flood.restAt(x, n.y, z)) {
          doors.push(index);
          return;
        }
      }
    });
  }
  const closure = (from: readonly number[] = [...roots, ...doors]): Set<number> => {
    const into = reverse();
    const seen = new Set<number>(from);
    const stack = [...seen];
    while (stack.length) {
      const index = stack.pop()!;
      for (const prev of into.get(index) ?? []) {
        if (seen.has(prev)) continue;
        seen.add(prev);
        stack.push(prev);
      }
    }
    return seen;
  };
  const walkHome = closure(roots);
  const home = new Set<number>();
  flood.nodes.forEach((n, index) => {
    if (n.growth === 0 && walkHome.has(index)) home.add(index);
  });
  let back = closure();
  const away: Away[] = [];
  if (!until && startIndex >= 0) {
    clock = performance.now();
    // Group what does not get back by walking, joined by walking either way.
    const groupOf = new Map<number, number>();
    const neighbours = new Map<number, number[]>();
    const not = flood.nodes.map((_, index) => index).filter((index) => !back.has(index));
    const notSet = new Set(not);
    for (const index of not) {
      for (const next of flood.nodes[index]!.next) {
        if (!notSet.has(next)) continue;
        (neighbours.get(index) ?? neighbours.set(index, []).get(index)!).push(next);
        (neighbours.get(next) ?? neighbours.set(next, []).get(next)!).push(index);
      }
    }
    for (const index of not) {
      if (groupOf.has(index)) continue;
      const id = away.length;
      const stack = [index];
      groupOf.set(index, id);
      const nodes: number[] = [];
      let lowest = flood.nodes[index]!;
      let entry = index;
      while (stack.length) {
        const k = stack.pop()!;
        const n = flood.nodes[k]!;
        nodes.push(k);
        if (n.y < lowest.y) lowest = n;
        const e = flood.nodes[entry]!;
        if (n.growth < e.growth || (n.growth === e.growth && k < entry)) entry = k;
        for (const m of neighbours.get(k) ?? []) {
          if (groupOf.has(m)) continue;
          groupOf.set(m, id);
          stack.push(m);
        }
      }
      const e = flood.nodes[entry]!;
      away.push({ entry: e, lowest, nodes, how: e.growth === 0 ? 'walked or dropped to' : 'jumped to', on: standsOn(physics, e), escaped: false, by: '', tries: 0 });
    }
    // Her jumps out of each, at anywhere she gets back from, until no more get out.
    const budget = options.escapeRuns ?? 160;
    const escapeTried = new Set<string>();
    let progress = true;
    while (progress) {
      progress = false;
      for (const group of away) {
        if (group.escaped) continue;
        if (group.nodes.some((index) => back.has(index))) {
          group.escaped = true;
          group.by = group.by || 'walking to where another place she got out of';
          continue;
        }
        // Nearest-first jumps from its edge to a spot she gets back from.
        const candidates: { from: number; spot: Stand; d: number }[] = [];
        for (const index of group.nodes) {
          for (const c of spotsFrom(
            index,
            (spot) => {
              const at = flood.nearest(spot.x, spot.z, spot.y, CELL, 0.35);
              return at >= 0 && back.has(at);
            },
            escapeTried,
          )) {
            candidates.push({ from: index, ...c });
          }
        }
        candidates.sort((a, b) => a.d - b.d);
        for (const { from, spot } of candidates) {
          if (group.tries >= budget) break;
          group.tries += 1;
          cost.escapeRuns += 1;
          const n = flood.nodes[from]!;
          const done = jump(from, spot, 1.0, n);
          let landed = done.node;
          if (!(landed >= 0 && back.has(landed))) {
            const behind = runUp(n, spot);
            if (behind) {
              group.tries += 1;
              cost.escapeRuns += 1;
              landed = jump(from, spot, 1.8, behind).node;
            }
          }
          if (landed >= 0 && back.has(landed)) {
            group.escaped = true;
            group.by = `a run-and-jump from (${n.x.toFixed(2)}, ${n.y.toFixed(2)}, ${n.z.toFixed(2)}) to (${spot.x.toFixed(2)}, ${spot.y.toFixed(2)}, ${spot.z.toFixed(2)})`;
            break;
          }
        }
        if (group.escaped) {
          back = closure();
          progress = true;
        }
      }
    }
    spend('escapeMs');
  }
  // What every node stands on: the census's list of places.
  const stands: Reached[] = [...landings];
  for (const n of flood.nodes) stands.push({ at: n, on: standsOn(physics, n), how: n.growth === 0 ? 'walk' : 'jump' });
  cost.cellsAsked = flood.asked;
  cost.runs = girl.runs - runsBefore;
  cost.frames = girl.frames - framesBefore;
  const finalBack = back;
  const isIn = (set: ReadonlySet<number>) => (x: number, z: number, y: number): boolean => {
    for (const index of flood.around(x, z, CELL * 0.75)) if (set.has(index) && Math.abs(flood.nodes[index]!.y - y) < 0.35) return true;
    return false;
  };
  return { flood, home, back: finalBack, getsBackFrom: isIn(finalBack), isHome: isIn(home), stands, away, inside, landings: landings.length, doorways: doors.length, stopped, cost };
}

/**
 * **Does she get back from `from`?** A search — the flood and her jumps,
 * within `radius` metres — stopped at the first place `isBack` says yes to.
 */
export function getsBack(girl: Girl, from: Stand, isBack: (x: number, z: number, y: number) => boolean, inSpace: (x: number, z: number) => boolean, radius = 20, fps = 60, maxRuns = 120): boolean {
  if (isBack(from.x, from.z, from.y)) return true;
  const search = census({
    girl,
    start: from,
    inSpace: (x, z) => inSpace(x, z) && Math.hypot(x - from.x, z - from.z) <= radius,
    fps,
    until: (at) => isBack(at.x, at.z, at.y),
    maxRuns,
  });
  return search.stopped;
}
