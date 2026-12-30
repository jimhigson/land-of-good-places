/**
 * **`check:reptile-house` — the Reptile House is solid, walkable, and nobody
 * can get stuck in it.**
 *
 * ```
 * pnpm run check:reptile-house
 * REPTILE_CHECK_REMOVE=lagoon pnpm run check:reptile-house   # prove it red: every solid whose name has 'lagoon' in it, out
 * REPTILE_CHECK_OPEN_SHELL=1 pnpm run check:reptile-house   # the exterior's solid out
 * ```
 *
 * Built on the real `World` (`park-harness.mts`), so every number here is
 * measured off the physics world the game walks her in (#891: every solid
 * made from its drawing, her body a `CharacterBody`), never off a
 * description of them. In order, with a **control on every instrument before it is trusted**
 * (CLAUDE.md: two agents got clean, decisive, entirely wrong answers from
 * flood fills that were measuring the wrong thing):
 *
 *  1. The fill instrument sees a sealed pocket (a pen of four walls in a world
 *     of its own) and, in a hall with nothing but its four walls, reaches the
 *     middle of the lagoon.
 *  2. A flood fill at the player's radius from the arrival reaches every
 *     keep-out — arrival, doorway, every stand spot, the inside of the Hollow
 *     Log, every path node, the exit — and **no clear cell on the plate is
 *     unreachable**: a pocket a child could land in is a hard failure.
 *  3. Every path keeps its width: a player disc sweeps every `PATHS` polyline
 *     and the clear radius at every node is at least 1.5 m.
 *  4. A player-sized body marched at every enclosure, case, planter, post
 *     and the stall from sixteen bearings at 5 cm and at `PLAYER_LONGEST_STEP`
 *     never gets inside it.
 *  5. The 1.45 m enclosure walls hold her jumping at them, at 60 frames and
 *     at a sprint; a ring wall at 1.20 m would not (control).
 *  6. The exterior: the shell is solid from thirty-two bearings but the
 *     doorway's own cone (`check:hotel` probe 22).
 *  7. The doors work both ways at a sprint stride, through the real
 *     `ReptileHouse` on the real harness.
 *  8. Every drawn solid taller than 0.6 m under the hall root has a solid
 *     at its middle, bar a named walk-through list. The baked doorway frame is
 *     measured part by part (`doorFramePartBoxes`), with a control every run.
 *     Every bed holds her feet on its soil's top, never in it.
 *  9. Every animal is inside its own enclosure.
 * 10. The Tortoise Ride, on a real `Player`: boards by the link, and mid-lap
 *     a jump, the stick or a tap each put her off the shell on clear floor
 *     with `Player.riding` false, and the tortoise parks itself.
 *
 * **Proven red before trusted green, on the physics world (#891, 8 December
 * 2026)**, seed 5 restart 20, every reptile solid made from its drawing, the
 * lagoon's walls a hull round `rc-lagoon-wall` on the stadium (13, −3)→(17, −3)
 * half 3 at origin (600, −600), walls `REPTILE_ENCLOSURE_WALL_HEIGHT` 1.45.
 * Green that day read 10 clauses red, all four of them findings written up in
 * `HANDOFF-physics-891-rooms2.md` (a jump climbs a 1.45 m wall, Noodle's
 * island climbable at a sprint, one pocket at (−23, −17), the Log Walk node
 * 2.84 m clear). `REPTILE_CHECK_REMOVE=lagoon` put seven more red:
 *
 * ```
 *   ✗ lagoon's middle is NOT reachable
 *   ✗ lagoon — 22 marches got inside it
 *   ✗ 46 of 120 jumping runs at the open enclosures stood inside one   (38 green)
 *   ✗ enclosure:lagoon/rc-lagoon-wall/rc-lagoon-wall (1.50 m tall) has no collider at (15.00, -3.00)
 *   ✗ enclosure:lagoon/rp-rock-a/rp-rock-a (0.74 m tall) has no collider at (15.52, -3.83)
 *   ✗ enclosure:lagoon/reptile.croc//rr-croc-body/rr-croc-body (0.77 m tall) has no collider at (15.43, -3.37)
 *   ✗ enclosure:lagoon/reptile.croc//rr-croc-tail/rr-croc-tail (0.66 m tall) has no collider at (16.15, -4.32)
 *   17 clause(s) FAILED.
 * ```
 *
 * `REPTILE_CHECK_OPEN_SHELL=1` (Sunny's solid out) opened the facade on every
 * bearing off the doorway — "the shell is open 11° off the doorway: a body in
 * 0.05 m steps got to 0.07 m from the centre, its drawn wall 9.22 m", and so
 * round. `REPTILE_CHECK_REMOVE="bed '"` (the 17 bed solids out) put every bed
 * red — "bed 'nwIsland' … the deepest her feet got under its soil's top while
 * wholly over it: 0.16 m" — and 37 cells unreachable: 20 clauses red.
 *
 * Clause 10 proved red the same day with the one line in
 * `TortoiseRide.update` that reads the input commented out (the mouth-door
 * geometry, `TORTOISE_RIDE_LOOP` as in `layout.ts`, seed 5 restart 1), 4
 * clauses red — the tap route calls `dismount()` itself and rightly stayed
 * green:
 *
 * ```
 *   ✗   one frame later she is off the shell and in control (Player.riding false)
 *   ✗   on the floor (y 1.64)
 *   ✗   one frame later she is off the shell and in control (Player.riding false)
 *   ✗   on the floor (y 1.64)
 *   4 clause(s) FAILED.
 * ```
 */
import './headless-canvas.mjs';
import { BackSide, Box3, BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type BufferAttribute, type MeshToonMaterial, type Object3D, type Texture } from 'three';
import { isTiedBalloon } from '../src/entities/TiedBalloons.ts';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { Physics, Solid, type Collider } from '../src/physics/Physics.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import { upFor } from '../src/world/up.ts';
import { MAX_FRAME_DELTA, PLAYER_LONGEST_STEP, PLAYER_RADIUS } from '../src/core/constants.ts';
import { roomFor, standsAt, Walker, FEET_LIFT } from './lib/bodyProbe.mts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { JUMP_APEX_HEIGHT, Player } from '../src/entities/Player.ts';
import { SKIN } from '../src/physics/Physics.ts';
import type { CharacterBody } from '../src/physics/CharacterBody.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { TALLEST_CHILD_HEIGHT } from '../src/art/models/kid.ts';
import { anyHat, frames } from './lib/lateModels.mts';
import { SNAKE_FACE_ROWS, SUNNY_FACE_EYE_ROW } from '../src/art/models/snakeFace.ts';
import { reptileHouseLipThickness, reptileHousePlinthTop } from '../src/art/models/reptileHouseAssets.ts';
import { bandCrossed } from '../src/world/tapSpacing.ts';
import { PRIMARY_ACTION } from '../src/world/interact.ts';
import { SPACE_GARDEN, SPACE_REPTILE_HOUSE, spaceAt } from '../src/world/spaces.ts';
import { placedEntry } from '../src/world/parkLayout.ts';
import { reptileKeepOuts, segmentDistance } from '../src/world/reptileHouse/props.ts';
import { meterReading, meterRungs } from '../src/world/reptileHouse/stall.ts';
import { buildHallShell, facadeToWorld, reptileEntryBand, reptileExitBand, REPTILE_INNER_X, REPTILE_INNER_Z } from '../src/world/reptileHouse/shell.ts';
import { pointInPolygon, distanceToOutline, SOIL_HEIGHT } from '../src/world/reptileHouse/planting.ts';
import {
  BEDS,
  EXHIBIT_PLACEMENTS,
  REPTILE_ARCH_HEIGHT,
  REPTILE_HOUSE_FLOOR_Y,
  TORTOISE_RIDE_PARK,
  PATHS,
  REPTILE_ARCH_WIDTH,
  REPTILE_ARRIVAL_X,
  REPTILE_ARRIVAL_Z,
  REPTILE_BACK_WALL_ALONG,
  REPTILE_DOOR_BAND_OUTER,
  REPTILE_DOOR_X,
  REPTILE_ENCLOSURE_WALL_HEIGHT,
  REPTILE_EXIT_BAND_Z,
  REPTILE_HOUSE_ORIGIN_X,
  REPTILE_HOUSE_ORIGIN_Z,
  REPTILE_LOG_CENTRE_X,
  REPTILE_PATH_MIN_CLEAR,
  REPTILE_SHELL_RADIUS,
  STALL_POSITION,
  type ExhibitShape,
  type LocalPoint,
} from '../src/world/reptileHouse/layout.ts';
import { REPTILE_LIGHT_POOL_COUNT, REPTILE_POINT_LIGHT_BUDGET } from '../src/world/reptileHouse/lighting.ts';
import { buildDoorFrame, doorFrameSolid, type DoorFramePartRange } from '../src/art/models/doorFrames.ts';
import { LIGHT_POOLS_MESH_NAME } from '../src/world/reptileHouse/lightPools.ts';
import { ceilingFloorBound, ceilingName, ceilingUnderside, ceilingWallBound, CEILING_SUFFIX } from '../src/world/ceilings.ts';
import { REPTILE_RIB_SOLID } from '../src/world/reptileHouse/shell.ts';
import { REPTILE_WALL_HEIGHT } from '../src/world/reptileHouse/layout.ts';
import { colliderBounds } from './lib/hotelProbe.mts';
import type { FrameContext } from '../src/core/types.ts';

const OX = REPTILE_HOUSE_ORIGIN_X;
const OZ = REPTILE_HOUSE_ORIGIN_Z;
const CELL = 0.25;

let bad = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) bad += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};
const note = (line: string): void => {
  process.stderr.write(`  note: ${line}\n`);
};

// ---------------------------------------------------------------------------
// The instrument: a flood fill over the plate at the player's radius.
// ---------------------------------------------------------------------------

interface Fill {
  readonly reached: Set<string>;
  /** Every clear cell on the plate, reached or not. */
  readonly clear: Set<string>;
}

const key = (cx: number, cz: number): string => `${cx},${cz}`;
const cellOf = (x: number, z: number): [number, number] => [Math.round((x - OX) / CELL), Math.round((z - OZ) / CELL)];

/** On the walkable plate — the floor inside the walls, plus the doorway's apron. */
function onPlate(localX: number, localZ: number): boolean {
  if (Math.abs(localX) <= REPTILE_INNER_X && Math.abs(localZ) <= REPTILE_INNER_Z) return true;
  // The doorway, out to the plate's own 0.6 m apron past the wall line.
  return Math.abs(localX - REPTILE_DOOR_X) <= 1.3 && localZ > REPTILE_INNER_Z && localZ <= REPTILE_INNER_Z + 0.85;
}

function fill(physics: Physics, fromX: number, fromZ: number, radius = PLAYER_RADIUS): Fill {
  const clear = new Set<string>();
  const reach = Math.ceil(26 / CELL);
  for (let cx = -reach; cx <= reach; cx += 1) {
    for (let cz = -reach; cz <= reach; cz += 1) {
      const x = OX + cx * CELL;
      const z = OZ + cz * CELL;
      if (!onPlate(x - OX, z - OZ)) continue;
      if (roomFor(physics, x, z, REPTILE_HOUSE_FLOOR_Y, radius)) clear.add(key(cx, cz));
    }
  }
  const [sx, sz] = cellOf(fromX, fromZ);
  const reached = new Set<string>();
  const queue: [number, number][] = [[sx, sz]];
  if (clear.has(key(sx, sz))) reached.add(key(sx, sz));
  while (queue.length > 0) {
    const [cx, cz] = queue.pop()!;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const k = key(cx + dx, cz + dz);
      if (reached.has(k) || !clear.has(k)) continue;
      reached.add(k);
      queue.push([cx + dx, cz + dz]);
    }
  }
  return { reached, clear };
}

function reached(result: Fill, x: number, z: number): boolean {
  const [cx, cz] = cellOf(x, z);
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) if (result.reached.has(key(cx + dx, cz + dz))) return true;
  }
  return false;
}

/**
 * March her body from `from` towards `to` in `step`s a frame; returns where
 * her feet ended. Her own body (`CharacterBody`), the world stepped after
 * every frame: she steps up what she steps up and stops where she stops.
 * Stood first on whatever is under `from` (from half a metre over it).
 */
let walker: { readonly world: Physics; readonly body: Walker } | null = null;
function march(physics: Physics, from: Vector3, to: Vector3, step: number, travel = 12, each?: (feet: Vector3) => void): Vector3 {
  if (walker?.world !== physics) {
    walker?.body.dispose();
    walker = { world: physics, body: new Walker(physics, 'check:reptile-house') };
  }
  return walker.body.march(from, to, step, travel, each ? { each } : {});
}

/** Takes the marching body out of the world, so nothing after meets it. */
function putMarcherAway(): void {
  walker?.body.dispose();
  walker = null;
}

function insideShape(shape: ExhibitShape, p: LocalPoint, slack = 0.01): boolean {
  if (shape.kind === 'disc') return Math.hypot(p.x - shape.centre.x, p.z - shape.centre.z) < shape.radius - slack;
  return segmentDistance(shape.a, shape.b, p) < shape.half - slack;
}

function shapeCentre(shape: ExhibitShape): LocalPoint {
  return shape.kind === 'disc' ? shape.centre : { x: (shape.a.x + shape.b.x) / 2, z: (shape.a.z + shape.b.z) / 2 };
}

/**
 * **A baked doorway frame's parts, each as the mesh it was before the bake** —
 * `null` for any other mesh. `doorFrames.ts`'s `bakeFrame` merges every post,
 * moss, lintel tile and crest of a frame into one body mesh and lists where
 * each part's vertices sit in `userData.doorFrameParts`. That mesh's own box
 * spans post to post, so the middle of it is the open doorway under the lintel
 * — the one place in the frame nothing may stand. Each part's box is read off
 * its own vertices through the mesh's world matrix, as `check:hotel`'s
 * `wallBoxesOf` does.
 */
function doorFramePartBoxes(mesh: Mesh): { name: string; box: Box3 }[] | null {
  const ranges = mesh.userData['doorFrameParts'] as readonly DoorFramePartRange[] | undefined;
  if (!ranges) return null;
  const position = mesh.geometry.getAttribute('position');
  const vertex = new Vector3();
  return ranges.map((range) => {
    const box = new Box3();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      box.expandByPoint(vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    }
    return { name: range.side === undefined ? range.name : `${range.name}#${range.side}`, box };
  });
}

// ---------------------------------------------------------------------------
// 1. CONTROLS — the instrument, before the building.
// ---------------------------------------------------------------------------
/** The hall's shell alone — floor, walls, ribs, door frame — in a physics world of its own, stood where the game stands it. */
function hallOnly(): Physics {
  const physics = new Physics();
  const root = new Group();
  root.position.set(OX, REPTILE_HOUSE_FLOOR_Y, OZ);
  buildHallShell(root, physics);
  root.updateMatrixWorld(true);
  physics.flush();
  return physics;
}

console.log('CONTROL — the fill instrument:');
{
  // A hollow rectangle in an otherwise empty hall: the fill must report its
  // inside as clear-but-unreachable, which is the pocket this whole check
  // exists to find.
  const control = hallOnly();
  // A pen: four walls round an empty square — the sealed pocket this fill
  // exists to find.
  for (const [cx, cz, hx, hz] of [
    [0, -3, 3.3, 0.3],
    [0, 3, 3.3, 0.3],
    [-3, 0, 0.3, 3.3],
    [3, 0, 0.3, 3.3],
  ] as const) {
    control.addStatic(control.R.ColliderDesc.cuboid(hx, 2, hz).setTranslation(OX + cx, REPTILE_HOUSE_FLOOR_Y + 2, OZ + cz), 'control pen');
  }
  // A collider made directly is in the world's questions from its next step.
  control.stepWorld();
  const seen = fill(control, OX + REPTILE_ARRIVAL_X, OZ + REPTILE_ARRIVAL_Z);
  const pockets = [...seen.clear].filter((k) => !seen.reached.has(k));
  say(seen.reached.size > 10000, `the fill floods the empty hall: ${seen.reached.size} cells reached`);
  say(pockets.length > 50 && !reached(seen, OX, OZ), `the fill sees a sealed pocket: ${pockets.length} clear cells inside a pen of four walls are unreachable`);
  say(!seen.clear.has(key(...cellOf(OX, OZ + 30))), 'nothing off the plate counts as floor');

  // And with nothing but the walls, every exhibit's middle is reachable —
  // the fill can say yes as well as no.
  const empty = hallOnly();
  const open = fill(empty, OX + REPTILE_ARRIVAL_X, OZ + REPTILE_ARRIVAL_Z);
  const lagoon = EXHIBIT_PLACEMENTS.find((e) => e.id === 'lagoon')!;
  const lagoonCentre = shapeCentre(lagoon.shape);
  say(reached(open, OX + lagoonCentre.x, OZ + lagoonCentre.z), 'with no exhibit colliders the lagoon\'s middle is reachable');
  say(reached(open, OX, OZ), "with no exhibit colliders Noodle's rock is reachable");
}

// ---------------------------------------------------------------------------
// The real building.
// ---------------------------------------------------------------------------
const { world, scene } = quietly(() => buildHeadlessPark());
const house = world.reptileHouse;
const physics = world.physics;
// The hall is furnished behind the door's iris; walk it furnished.
await house.furnish();
house.hallRoot.updateMatrixWorld(true);
physics.flush();
/**
 * **The five enclosures she may enter** — Jim, 9 Dec 2026 (#891): she can climb into five of them by a rock or a palm
 * trunk beside the rim (and over a 1.45 m wall in a jump: her climb is not the old engine's), and the ruling is
 * *"let her in"*: reported on stderr, not failed. The other exhibits stay shut — a march or a hop that gets in is
 * still a failure — and a pocket she gets into and cannot leave is still a failure (`check:solids`' one-way clauses).
 * Same five as `check:solids`' `ENCLOSURES_SHE_MAY_ENTER`. `REPTILE_CHECK_SHUT=1` takes the ruling away: they are failures again.
 */
const MAY_ENTER = process.env['REPTILE_CHECK_SHUT'] === '1' ? new Set<string>() : new Set(['noodle', 'lagoon', 'nursery', 'iguanaRocks', 'snakeGrove']);
const remove = process.env['REPTILE_CHECK_REMOVE'];
if (remove) {
  const victims = house.solids.filter((solid) => solid.what.includes(remove));
  if (victims.length === 0) throw new Error(`REPTILE_CHECK_REMOVE=${remove} names no solid`);
  for (const victim of victims) {
    if (victim.solid instanceof Solid) physics.removeSolid(victim.solid);
    else physics.removeMover(victim.solid);
  }
  physics.stepWorld();
  note(`REMOVED ${victims.length} solid(s) named like '${remove}' on purpose — this run must go red`);
}
// `REPTILE_CHECK_OPEN_SHELL=1` takes the exterior's solid (Sunny as drawn)
// out, so the facade clause can be re-armed without anyone editing
// ReptileHouse.ts to prove it.
if (process.env['REPTILE_CHECK_OPEN_SHELL']) {
  physics.removeSolid(house.shellSolid);
  physics.removeSolid(house.greenhouseFill);
  physics.stepWorld();
  note('OPENED the exterior on purpose — this run must go red');
}
// `REPTILE_CHECK_MUTATE=faces-upside-down` flips every painted head's and
// plank's texture the other way up before the painted-faces clause measures,
// which is what painting them through `glbCanvasTexture` did.
const mutate = process.env['REPTILE_CHECK_MUTATE'];
if (mutate && mutate !== 'faces-upside-down') throw new Error(`REPTILE_CHECK_MUTATE=${mutate}: only faces-upside-down is known`);
console.log(`\nREACHABILITY — ${house.solids.length} solids made by the hall:`);
{
  const seen = fill(physics, OX + REPTILE_ARRIVAL_X, OZ + REPTILE_ARRIVAL_Z);
  say(seen.reached.size > 5000, `the fill leaves the arrival: ${seen.reached.size} cells reached`);
  const keepOuts = reptileKeepOuts();
  let unreachable = 0;
  for (const spot of keepOuts) {
    if (!reached(seen, OX + spot.x, OZ + spot.z)) {
      unreachable += 1;
      say(false, `${spot.what} at (${spot.x}, ${spot.z}) is not reachable from the arrival`);
    }
  }
  say(unreachable === 0, `every keep-out is reachable: ${keepOuts.length - unreachable} of ${keepOuts.length}`);
  say(reached(seen, OX + REPTILE_LOG_CENTRE_X, OZ), 'the inside of the Hollow Log is reachable');
  say(reached(seen, OX + REPTILE_DOOR_X, OZ + REPTILE_EXIT_BAND_Z), "the exit band's centre is reachable");
  for (const exhibit of EXHIBIT_PLACEMENTS) {
    const centre = shapeCentre(exhibit.shape);
    say(!reached(seen, OX + centre.x, OZ + centre.z), `${exhibit.id}'s middle is NOT reachable`);
  }
  // The keeper's pocket behind the counter.
  const yaw = (45 * Math.PI) / 180;
  const keeperX = STALL_POSITION.x + Math.cos(yaw) * -0.9 + Math.sin(yaw) * 0.45;
  const keeperZ = STALL_POSITION.z - Math.sin(yaw) * -0.9 + Math.cos(yaw) * 0.45;
  say(!reached(seen, OX + keeperX, OZ + keeperZ), "the keeper's pocket behind the counter is NOT reachable");
  const pockets = [...seen.clear].filter((k) => !seen.reached.has(k));
  if (pockets.length > 0) {
    const sample = pockets.slice(0, 6).map((k) => {
      const [cx, cz] = k.split(',').map(Number) as [number, number];
      return `(${(cx * CELL).toFixed(2)}, ${(cz * CELL).toFixed(2)})`;
    });
    say(false, `${pockets.length} clear cell(s) on the plate are unreachable — a pocket a child could be stuck in: ${sample.join(' ')}…`);
  } else {
    say(true, `no pockets: every one of the ${seen.clear.size} clear cells on the plate is reachable`);
  }
}

console.log('\nPATH WIDTHS — her body swept along every path, then the clear disc at every node:');
{
  /**
   * Clear to `radius` round `(x, z)` at her height: her body fits at the
   * middle and at sixteen bearings a step apart out to `radius` less her own.
   * Her body, not one column `radius` round — a column that wide is as tall
   * as it is wide, and would meet what arches over the path out of her reach.
   */
  const clearTo = (x: number, z: number, radius: number): boolean => {
    const reach = radius - PLAYER_RADIUS;
    const rings = [0];
    for (let d = 0.25; d < reach; d += 0.25) rings.push(d);
    if (reach > 0) rings.push(reach);
    return rings.every((d) => {
      for (let b = 0; b < (d === 0 ? 1 : 16); b += 1) {
        const angle = (b / 16) * Math.PI * 2;
        if (!roomFor(physics, x + Math.sin(angle) * d, z + Math.cos(angle) * d, REPTILE_HOUSE_FLOOR_Y)) return false;
      }
      return true;
    });
  };
  const boreNodes: string[] = [];
  /** The widest chord across the solid tube round `(x, z)` along z, or null when no tube is on both sides of it. */
  const boreAt = (x: number, z: number): number | null => {
    let widest: number | null = null;
    for (let h = 0.4; h <= 3.6; h += 0.05) {
      const widthAt = (dir: number): { d: number; what: string } | null => {
        const ray = new physics.R.Ray({ x, y: REPTILE_HOUSE_FLOOR_Y + h, z }, { x: 0, y: 0, z: dir });
        const hit = physics.world.castRay(ray, 6, false);
        return hit ? { d: hit.timeOfImpact, what: physics.infoOf(hit.collider)?.what ?? '' } : null;
      };
      const a = widthAt(1);
      const b = widthAt(-1);
      if (a && b && a.what === 'the hollow log' && b.what === 'the hollow log') widest = Math.max(widest ?? 0, a.d + b.d);
    }
    return widest;
  };
  let stations = 0;
  let blocked = 0;
  for (const path of PATHS) {
    for (let i = 0; i + 1 < path.points.length; i += 1) {
      const a = path.points[i]!;
      const b = path.points[i + 1]!;
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = 0; s <= length; s += CELL) {
        const t = length === 0 ? 0 : s / length;
        const x = OX + a.x + (b.x - a.x) * t;
        const z = OZ + a.z + (b.z - a.z) * t;
        stations += 1;
        if (!roomFor(physics, x, z, REPTILE_HOUSE_FLOOR_Y)) {
          blocked += 1;
          if (blocked <= 5) say(false, `path '${path.id}' is blocked at (${(x - OX).toFixed(2)}, ${(z - OZ).toFixed(2)})`);
        }
      }
    }
    for (const node of path.points) {
      let radius = PLAYER_RADIUS;
      while (radius < 3 && clearTo(OX + node.x, OZ + node.z, radius + 0.05)) radius += 0.05;
      // **A node inside the Hollow Log is a bore, not an open floor**: the floor under a round tube is clear only as
      // far as a body fits under its curve (the disc above reads 2.84 m at the log's middle), and what the path's
      // width promises there is the BORE — the widest chord across the drawn tube, measured on the physics world with
      // rays either way along z at every height (9 Dec 2026, #891; HANDOFF-physics-891-rooms2 finding 4). It must
      // still be the rule's 3 m. Anywhere else the disc is the measure.
      if (radius < REPTILE_PATH_MIN_CLEAR / 2) {
        const bore = boreAt(OX + node.x, OZ + node.z);
        if (bore !== null) {
          boreNodes.push(`(${node.x}, ${node.z}) ${bore.toFixed(2)} m`);
          if (bore >= REPTILE_PATH_MIN_CLEAR) continue;
        }
      }
      if (radius < REPTILE_PATH_MIN_CLEAR / 2) {
        say(false, `path '${path.id}' node (${node.x}, ${node.z}) has only ${(radius * 2).toFixed(2)} m clear (rule: ${REPTILE_PATH_MIN_CLEAR})`);
      }
    }
  }
  say(blocked === 0, `${stations} stations swept on ${PATHS.length} paths, ${blocked} blocked`);
  note(`path nodes inside the Hollow Log, measured by its bore (the widest chord, rule ${REPTILE_PATH_MIN_CLEAR} m): ${boreNodes.join('; ') || 'none'}`);
}

console.log('\nMARCHED at every solid from 16 bearings, at 5 cm and at the sprint stride:');
{
  let marches = 0;
  let got = 0;
  let fell = 0;
  let offFloor = 0;
  /**
   * On the hall's floor at `(x, z)`, or something low on it (a bed): her body
   * dropped there lands within a step of the floor. A start out past the
   * walls is in the sky; one inside a case or on its top is not a walk at it.
   */
  const onFloor = (x: number, z: number): boolean => {
    const landed = physics.floorBelow({ radius: PLAYER_RADIUS, height: 2.12 }, x, REPTILE_HOUSE_FLOOR_Y + 0.7, z, 1.2, { people: false });
    return landed !== null && landed.y > REPTILE_HOUSE_FLOOR_Y - 0.1 && landed.y < REPTILE_HOUSE_FLOOR_Y + 0.62;
  };
  for (const exhibit of EXHIBIT_PLACEMENTS) {
    const centre = shapeCentre(exhibit.shape);
    let inside = 0;
    for (let b = 0; b < 16; b += 1) {
      const angle = (b / 16) * Math.PI * 2;
      for (const step of [0.05, PLAYER_LONGEST_STEP]) {
        const from = new Vector3(OX + centre.x + Math.cos(angle) * 9, 0, OZ + centre.z + Math.sin(angle) * 9);
        if (!onFloor(from.x, from.z)) {
          offFloor += 1;
          continue;
        }
        marches += 1;
        const end = march(physics, from, new Vector3(OX + centre.x, 0, OZ + centre.z), step);
        if (end.y < REPTILE_HOUSE_FLOOR_Y - 0.5) fell += 1;
        if (insideShape(exhibit.shape, { x: end.x - OX, z: end.z - OZ })) inside += 1;
      }
    }
    got += inside;
    say(inside === 0 || MAY_ENTER.has(exhibit.id), `${exhibit.id} — ${inside} marches got inside it${inside > 0 && MAY_ENTER.has(exhibit.id) ? ' (one of the five she may enter: Jim, 9 Dec 2026)' : ''}`);
    if (inside > 0 && MAY_ENTER.has(exhibit.id)) note(`${exhibit.id}: ${inside} march(es) got inside it — one of the five she may climb into (Jim, 9 Dec 2026)`);
  }
  say(fell === 0, `${fell} of ${marches} marches from the floor fell through it`);
  note(`${offFloor} exhibit marches not walked: their start, 9 m out, is past the hall's walls or on something taller than a step`);
  // Every bed, at every corner of its outline and at the middle of every
  // edge, from the nearest path node outside it — where a child actually
  // comes at that kerb from. Corners alone are not enough: a hole along an
  // edge is found only by a march at the edge's middle.
  //
  // A bed is solid as drawn (#891): its kerb and soil, 0.16 m, which she steps
  // up onto, and what is planted in it is foliage she brushes through. What
  // must never happen is her feet in the bed — under its soil — so at every
  // frame her body is wholly over a bed's outline (her centre a radius in),
  // her feet must be on the soil's top.
  const nodes = PATHS.flatMap((path) => path.points);
  let touched = 0;
  let bedMarches = 0;
  let overBeds = 0;
  for (const bed of BEDS) {
    let deepest = 0;
    const outside = nodes.filter((node) => !pointInPolygon(node, bed.outline));
    const targets: LocalPoint[] = bed.outline.flatMap((vertex, i) => {
      const next = bed.outline[(i + 1) % bed.outline.length]!;
      return [vertex, { x: (vertex.x + next.x) / 2, z: (vertex.z + next.z) / 2 }];
    });
    for (const vertex of targets) {
      const from = outside.reduce((best, node) =>
        Math.hypot(node.x - vertex.x, node.z - vertex.z) < Math.hypot(best.x - vertex.x, best.z - vertex.z) ? node : best,
      );
      const distance = Math.hypot(from.x - vertex.x, from.z - vertex.z);
      for (const step of [0.05, PLAYER_LONGEST_STEP]) {
        marches += 1;
        bedMarches += 1;
        let reachedKerb = false;
        let wasOver = false;
        march(physics, new Vector3(OX + from.x, 0, OZ + from.z), new Vector3(OX + vertex.x, 0, OZ + vertex.z), step, distance + 1.5, (feet) => {
          const local = { x: feet.x - OX, z: feet.z - OZ };
          const inside = pointInPolygon(local, bed.outline);
          const edge = distanceToOutline(local, bed.outline);
          // Reached the kerb: her body's edge within 0.15 m of the outline, or over it.
          if (inside || edge < PLAYER_RADIUS + 0.15) reachedKerb = true;
          if (inside && edge > PLAYER_RADIUS) {
            wasOver = true;
            deepest = Math.max(deepest, REPTILE_HOUSE_FLOOR_Y + SOIL_HEIGHT - feet.y);
          }
        });
        if (reachedKerb) touched += 1;
        if (wasOver) overBeds += 1;
      }
    }
    say(
      deepest < 0.03,
      `bed '${bed.id}' — at ${bed.outline.length} corners and ${bed.outline.length} edge middles from the nearest path node, the deepest her feet got under its soil's top while wholly over it: ${deepest.toFixed(2)} m`,
    );
  }
  // The marches have to be measuring the beds, not stopping on something in
  // the way: most of them must actually arrive at the kerb.
  say(touched >= bedMarches * 0.7, `${touched} of ${bedMarches} bed marches reached a kerb (rule: 70 %)`);
  note(`${overBeds} of ${bedMarches} bed marches stood her wholly over a bed, where the soil clause measures`);
  // The walls: from inside, at 12 stations a side, nobody leaves the plate but through the door.
  let escaped = 0;
  for (let i = 0; i < 12; i += 1) {
    const t = -0.9 + (1.8 * i) / 11;
    for (const [from, to] of [
      [new Vector3(OX + t * REPTILE_INNER_X, 0, OZ - 10), new Vector3(OX + t * REPTILE_INNER_X, 0, OZ - 30)],
      [new Vector3(OX + t * REPTILE_INNER_X, 0, OZ + 8), new Vector3(OX + t * REPTILE_INNER_X, 0, OZ + 30)],
      [new Vector3(OX - 10, 0, OZ + t * REPTILE_INNER_Z), new Vector3(OX - 30, 0, OZ + t * REPTILE_INNER_Z)],
      [new Vector3(OX + 10, 0, OZ + t * REPTILE_INNER_Z), new Vector3(OX + 30, 0, OZ + t * REPTILE_INNER_Z)],
    ] as const) {
      marches += 1;
      const end = march(physics, from, to, PLAYER_LONGEST_STEP, 24);
      const lx = end.x - OX;
      const lz = end.z - OZ;
      const throughDoor = Math.abs(lx - REPTILE_DOOR_X) < 1.4 && lz > REPTILE_INNER_Z;
      if ((Math.abs(lx) > REPTILE_INNER_X + 0.05 || Math.abs(lz) > REPTILE_INNER_Z + 0.05) && !throughDoor) escaped += 1;
    }
  }
  say(escaped === 0, `the walls hold: ${escaped} of 48 marches left the plate other than through the door`);
  note(`${marches} marches in all, ${got} got inside an exhibit`);
}

console.log(`\nHOP — the ${REPTILE_ENCLOSURE_WALL_HEIGHT} m enclosure walls hold a child jumping at them:`);
{
  // Her own body, jumping every time she lands, walked and sprinted at each
  // open enclosure from twelve bearings on 60 Hz frames: it fails if she ever
  // stands inside one in plan — in it, or on top of it.
  const hop = (world: Physics, from: Vector3, to: Vector3, stride: number, travel: number, inside: (x: number, z: number) => boolean): boolean => {
    const jumper = new Walker(world, 'check:reptile-house jumper');
    let landedIn = false;
    jumper.march(from, to, stride, travel, {
      jump: true,
      dt: 1 / 60,
      each: (feet) => {
        if (jumper.body.grounded && inside(feet.x, feet.z)) landedIn = true;
      },
    });
    jumper.dispose();
    return landedIn;
  };
  /** A ring of wall `height` tall round `(0, 0)`, `radius` to its inside face, on a floor — in a world of its own. */
  const ring = (radius: number, height: number): Physics => {
    const world = new Physics();
    world.addStatic(world.R.ColliderDesc.cuboid(20, 0.25, 20).setTranslation(0, -0.25, 0), 'control floor');
    const pieces = 24;
    for (let i = 0; i < pieces; i += 1) {
      const angle = ((i + 0.5) / pieces) * Math.PI * 2;
      const half = (Math.PI * (radius + 0.15)) / pieces + 0.03;
      world.addStatic(
        world.R.ColliderDesc.cuboid(0.15, height / 2, half)
          .setTranslation(Math.sin(angle) * (radius + 0.15), height / 2, Math.cos(angle) * (radius + 0.15))
          .setRotation({ x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) }),
        'control ring',
      );
    }
    // A collider made directly is in the world's questions from its next step.
    world.stepWorld();
    return world;
  };
  const strides = [4 / 60, PLAYER_LONGEST_STEP / (MAX_FRAME_DELTA * 60)];
  const ringBreaches = (height: number): number => {
    const world = ring(2.4, height);
    let breaches = 0;
    for (let b = 0; b < 8; b += 1) {
      const angle = (b / 8) * Math.PI * 2;
      for (const stride of strides) {
        const from = new Vector3(Math.cos(angle) * 6, 0, Math.sin(angle) * 6);
        if (hop(world, from, new Vector3(0, 0, 0), stride, 8, (x, z) => Math.hypot(x, z) < 2.4 - 0.3)) breaches += 1;
      }
    }
    world.dispose();
    return breaches;
  };
  // The control first: a ring lower than her apex lets her in.
  // 0.38 under her apex, not 0.08: her climb is the body's now, and a ring a hair under the apex is a coin toss —
  // measured on 9 Dec 2026, rings 0.7-1.1 m let 7-8 of 16 runs in every time, 1.2 m 0 or 2 of 16 (1.2011 m and 1.2 m
  // differ), 1.28 m 0, 1.35 m 8, 1.45 m 0. A control must be able to say yes every time.
  const lowHeight = JUMP_APEX_HEIGHT - 0.38;
  const lowIn = ringBreaches(lowHeight);
  say(lowIn > 0, `CONTROL: a ring wall ${lowHeight.toFixed(2)} m tall lets a jumping child in (${lowIn} of 16 runs landed inside)`);
  const sameIn = ringBreaches(REPTILE_ENCLOSURE_WALL_HEIGHT);
  say(sameIn === 0, `a ring wall ${REPTILE_ENCLOSURE_WALL_HEIGHT} m tall holds her: ${sameIn} of 16 jumping runs landed inside (apex ${JUMP_APEX_HEIGHT.toFixed(2)} m)`);
  let breached = 0;
  let runs = 0;
  const allowedIn = new Map<string, number>();
  for (const exhibit of EXHIBIT_PLACEMENTS) {
    if (!['snakeGrove', 'tortoiseGarden', 'lagoon', 'iguanaRocks', 'nursery'].includes(exhibit.id)) continue;
    const centre = shapeCentre(exhibit.shape);
    for (let b = 0; b < 12; b += 1) {
      const angle = (b / 12) * Math.PI * 2;
      for (const stride of strides) {
        runs += 1;
        const from = new Vector3(OX + centre.x + Math.cos(angle) * 8, 0, OZ + centre.z + Math.sin(angle) * 8);
        if (hop(physics, from, new Vector3(OX + centre.x, 0, OZ + centre.z), stride, 9, (x, z) => insideShape(exhibit.shape, { x: x - OX, z: z - OZ }))) {
          if (MAY_ENTER.has(exhibit.id)) {
            allowedIn.set(exhibit.id, (allowedIn.get(exhibit.id) ?? 0) + 1);
            continue;
          }
          breached += 1;
          if (breached <= 5) say(false, `${exhibit.id}: a child jumping from ${((angle * 180) / Math.PI).toFixed(0)}° at ${(stride * 60).toFixed(1)} m/s stood inside it`);
        }
      }
    }
  }
  say(breached === 0, `${breached} of ${runs} jumping runs at the open enclosures stood inside one (of the ones that must hold)`);
  if (allowedIn.size > 0) note(`jumping runs that stood inside one of the five she may enter (Jim, 9 Dec 2026): ${[...allowedIn].map(([id, n]) => `${id} ${n}`).join(', ')}`);
}

console.log('\nFACADE — the shell is solid from 32 bearings but the doorway:');
{
  const frame = house.facade;
  const facade = REPTILE_SHELL_RADIUS * Math.cos(Math.PI / 16);
  const doorCone = Math.atan2(REPTILE_ARCH_WIDTH / 2, facade);
  const alongOf = (px: number, pz: number): number => (px - frame.x) * Math.sin(frame.yaw) + (pz - frame.z) * Math.cos(frame.yaw);
  const acrossOf = (px: number, pz: number): number =>
    (px - frame.x) * Math.sin(frame.yaw + Math.PI / 2) + (pz - frame.z) * Math.cos(frame.yaw + Math.PI / 2);
  let reachedShell = 0;
  let doorwaysIn = 0;
  let holes = 0;
  /**
   * The drawn building's inner face on a bearing, metres from its middle: a
   * ray out from the middle a metre over the ground, against the exterior's
   * own solid. Her middle past it is her inside the building. The 16-gon's
   * apothem when the ray meets nothing (the exterior taken out: the control).
   */
  const shell = house.shellSolid.collider;
  const faceAt = (bearing: number): number => {
    if (!shell) return facade;
    const ray = new physics.R.Ray({ x: frame.x, y: terrainHeight(frame.x, frame.z) + 1, z: frame.z }, { x: Math.sin(bearing), y: 0, z: Math.cos(bearing) });
    const toi = shell.castRay(ray, 20, false);
    return toi >= 0 ? toi : facade;
  };
  let thinnest = Infinity;
  for (let i = 0; i < 32; i += 1) {
    const bearing = frame.yaw + (i / 32) * Math.PI * 2;
    const face = faceAt(bearing);
    thinnest = Math.min(thinnest, face);
    const offAxis = Math.abs(Math.atan2(Math.sin(bearing - frame.yaw), Math.cos(bearing - frame.yaw)));
    for (const step of [0.05, PLAYER_LONGEST_STEP]) {
      // Her body on the ground she walks over, frame by frame — see `march`.
      const startX = frame.x + Math.sin(bearing) * 14;
      const startZ = frame.z + Math.cos(bearing) * 14;
      const start = new Vector3(startX, terrainHeight(startX, startZ) + 3, startZ);
      let closest = Infinity;
      let closestNotByDoor = Infinity;
      let byDoor = false;
      let fromAlong = alongOf(startX, startZ);
      let fromAcross = acrossOf(startX, startZ);
      march(physics, start, new Vector3(frame.x, 0, frame.z), step, 18, (feet) => {
        const toAlong = alongOf(feet.x, feet.z);
        const toAcross = acrossOf(feet.x, feet.z);
        if (!byDoor && fromAlong >= facade && toAlong < facade) {
          const t = (fromAlong - facade) / (fromAlong - toAlong);
          if (Math.abs(fromAcross + t * (toAcross - fromAcross)) < REPTILE_ARCH_WIDTH / 2) byDoor = true;
        }
        fromAlong = toAlong;
        fromAcross = toAcross;
        const r = Math.hypot(feet.x - frame.x, feet.z - frame.z);
        closest = Math.min(closest, r);
        if (!byDoor) closestNotByDoor = Math.min(closestNotByDoor, r);
      });
      if (closest < facade + 2.5) reachedShell += 1;
      if (offAxis > doorCone) {
        if (closestNotByDoor < face - 0.05) {
          holes += 1;
          say(false, `the shell is open ${((offAxis * 180) / Math.PI).toFixed(0)}° off the doorway: a body in ${step.toFixed(2)} m steps got to ${closestNotByDoor.toFixed(2)} m from the centre, its drawn wall ${face.toFixed(2)} m`);
        }
      } else if (closest < facade) doorwaysIn += 1;
    }
  }
  say(holes === 0, `no bearing off the doorway got inside the drawn shell (its inner face ${thinnest.toFixed(2)} m from the middle at the nearest, the 16-gon's apothem ${facade.toFixed(2)} m)`);
  say(doorwaysIn > 0, `the doorway lets a body in: ${doorwaysIn} marches entered through it`);
  say(reachedShell >= 48, `${reachedShell} of 64 marches reached the shell (the rest met the tail or the sign)`);
  // A sprinter through the door stops on the back wall within two metres.
  //
  // **The wall as it is built, not as it is planned.** In the park the house is
  // bent onto the planet and leans with it (16° on park 5), and its back wall,
  // {@link REPTILE_BACK_WALL_ALONG} (7.22 m) on the flat plan, stands 6.45 m
  // along at her waist. So: how far on from where she stopped is it, by a ray
  // from her waist along the ground's slope, with her own body out of the way.
  const band = reptileEntryBand(frame, terrainHeight);
  const start = facadeToWorld(frame, REPTILE_DOOR_BAND_OUTER + 3, 0);
  const probe = new Vector3(start.x, terrainHeight(start.x, start.z) + 3, start.z);
  const end = march(physics, probe, new Vector3(frame.x, 0, frame.z), PLAYER_LONGEST_STEP, 8);
  const stoppedAt = alongOf(end.x, end.z);
  putMarcherAway();
  physics.stepWorld();
  // Half her height up from her feet, along her own up there, and on towards
  // the wall square to it.
  const up = upFor(end.x, end.y, end.z, new Vector3());
  const from = end.clone().addScaledVector(up, 2.12 / 2);
  const way = new Vector3(-Math.sin(frame.yaw), 0, -Math.cos(frame.yaw));
  way.addScaledVector(up, -way.dot(up)).normalize();
  const wall = physics.world.castRay(new physics.R.Ray(from, way), 4, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS);
  const clear = wall ? wall.timeOfImpact : Infinity;
  say(
    clear > PLAYER_RADIUS / 2 && clear < PLAYER_RADIUS + 0.3 && stoppedAt < (REPTILE_BACK_WALL_ALONG + REPTILE_DOOR_BAND_OUTER) / 2 + 2,
    `a sprinter through the door stops at ${stoppedAt.toFixed(2)} m along, ${clear.toFixed(2)} m short of the back wall as built (she is ${PLAYER_RADIUS} m round; on the flat plan it is at ${REPTILE_BACK_WALL_ALONG.toFixed(2)} m, band ${band.halfAlong.toFixed(2)} m deep)`,
  );
}

putMarcherAway();

console.log('\nDOORS — both ways, on the real building:');
{
  const probe = {
    position: new Vector3(0, 0, 0),
    previousPosition: new Vector3(0, 0, 0),
    riding: false,
    group: new Group(),
    model: { height: 2.12 },
    // What the real Player answers hat and all; the bare rig's height is
    // `model.height` above and never moves. The meter clause moves this one.
    topHeight: 2.12,
    teleportTo(x: number, y: number, z: number) {
      probe.position.set(x, y, z);
      probe.previousPosition.set(x, y, z);
    },
  };
  house.attachPlayer(probe as never);
  const context = { dt: 1 / 60, elapsed: 1, playerPosition: probe.position, frame: 1 } as unknown as FrameContext;
  say(house.requestEnterDoor(), '/reptile-house-door puts her outside the door');
  for (let i = 0; i < 70; i += 1) house.update(context);
  say(spaceAt(probe.position.x, probe.position.z) === SPACE_GARDEN, `she stands in the park (${spaceAt(probe.position.x, probe.position.z)})`);
  {
    const plot = placedEntry('reptileHouse');
    const off = Math.hypot(probe.position.x - plot.entranceX, probe.position.z - plot.entranceZ);
    say(off < 0.01, `on the plot's own doormat, ${off.toFixed(3)} m from (${plot.entranceX.toFixed(2)}, ${plot.entranceZ.toFixed(2)})`);
  }
  say(house.interactZones().some((zone) => zone.id === 'reptile-entrance'), 'the entrance zone is offered from outside');
  // Walk in through the band, at a sprint stride.
  const band = house.doorBands()[0]!;
  const outside = facadeToWorld(house.facade, REPTILE_DOOR_BAND_OUTER + 0.3, 0);
  const in1 = facadeToWorld(house.facade, REPTILE_DOOR_BAND_OUTER + 0.3 - PLAYER_LONGEST_STEP, 0);
  say(bandCrossed(band, outside.x, outside.z, in1.x, in1.z), 'a sprint stride across the front band fires it');
  probe.previousPosition.set(outside.x, 0, outside.z);
  probe.position.set(in1.x, 0, in1.z);
  house.update(context);
  for (let i = 0; i < 70; i += 1) house.update(context);
  const local = { x: probe.position.x - OX, z: probe.position.z - OZ };
  const off = Math.hypot(local.x - REPTILE_ARRIVAL_X, local.z - REPTILE_ARRIVAL_Z);
  say(spaceAt(probe.position.x, probe.position.z) === SPACE_REPTILE_HOUSE && house.playerIsInside, 'walking through the front door enters the hall');
  say(off < 0.5, `she arrives ${off.toFixed(2)} m from the arrival (${REPTILE_ARRIVAL_X}, ${REPTILE_ARRIVAL_Z})`);
  say(house.interactZones().length >= 17, `${house.interactZones().length} zones are offered inside`);
  say(world.shopStands().some((stand) => stand.id === 'reptileStall') && world.shopStands().some((stand) => stand.id === 'reptileNursery'), 'both shop stands are found by World.shopStands()');
  // And out again through the exit band.
  const exit = reptileExitBand();
  probe.previousPosition.set(OX + REPTILE_DOOR_X, 0, OZ + REPTILE_EXIT_BAND_Z - 1.2);
  probe.position.set(OX + REPTILE_DOOR_X, 0, OZ + REPTILE_EXIT_BAND_Z - 1.2 + PLAYER_LONGEST_STEP);
  say(bandCrossed(exit, probe.previousPosition.x, probe.previousPosition.z, probe.position.x, probe.position.z), 'a sprint stride across the exit band fires it');
  house.update(context);
  for (let i = 0; i < 70; i += 1) house.update(context);
  say(!house.playerIsInside && spaceAt(probe.position.x, probe.position.z) === SPACE_GARDEN, 'walking out through the exit leaves into the park');
  say(standsAt(physics, probe.position.x, probe.position.y, probe.position.z), `she lands on clear ground outside the door (y ${probe.position.y.toFixed(2)})`);
  // Back in by the deep link, at a chosen spot.
  say(house.requestEnter({ x: REPTILE_LOG_CENTRE_X, z: 0, facing: 90 }), '/reptile-house?at= enters at a spot');
  for (let i = 0; i < 70; i += 1) house.update(context);
  say(Math.abs(probe.position.x - OX - REPTILE_LOG_CENTRE_X) < 0.01 && Math.abs(probe.position.z - OZ) < 0.01, 'and she stands exactly there, inside the log');
  // And again from inside: a save written in the hall restores her there
  // before the link runs, and the link once refused "already inside".
  say(house.requestEnter(), '/reptile-house from inside the hall still enters');
  for (let i = 0; i < 70; i += 1) house.update(context);
  const back = Math.hypot(probe.position.x - OX - REPTILE_ARRIVAL_X, probe.position.z - OZ - REPTILE_ARRIVAL_Z);
  say(back < 0.01 && house.playerIsInside, `and puts her back on the arrival (${back.toFixed(2)} m off)`);

  console.log('\nNOODLE-O-METER — a hat changes the answer:');
  // The real rule, on a real Player: `topHeight` is the hat's own measured
  // height over the model's own anchor, which is what the name label clears.
  const player = quietly(() => new Player(physics, new IsoCamera(), new Vector3(OX + REPTILE_ARRIVAL_X, 0, OZ + REPTILE_ARRIVAL_Z)));
  const hat = anyHat('snake');
  const bare = player.topHeight;
  say(Math.abs(bare - player.model.height) < 1e-6, `bare-headed, Player.topHeight is the rig's own ${bare.toFixed(2)} m`);
  // The worn-hat system's one read property, with the real hat's measured height.
  player.wornHat = { hatHeight: hat.height } as never;
  const hatted = player.topHeight;
  say(hatted > bare + 0.2, `in the snake hat (${hat.height.toFixed(2)} m from its anchor), Player.topHeight is ${hatted.toFixed(2)} m`);
  say(meterRungs(hatted) > meterRungs(bare), `the meter reads ${meterRungs(bare)} rungs bare-headed and ${meterRungs(hatted)} in the hat`);
  // And the chip itself, on the probe the hall has: it must read `topHeight`.
  const meter = house.interactZones().find((zone) => zone.id === 'reptile:meter');
  const press = (): string => {
    const action = meter?.actions?.().find((a) => a.id === PRIMARY_ACTION);
    if (!action) throw new Error('no Noodle-o-meter chip');
    action.run();
    return house.lastBubble;
  };
  probe.topHeight = 2.12;
  const saidBare = press();
  probe.topHeight = TALLEST_CHILD_HEIGHT;
  const saidTall = press();
  say(saidBare === meterReading(2.12), `the chip says "${saidBare}" at 2.12 m`);
  say(saidTall === meterReading(TALLEST_CHILD_HEIGHT) && saidTall !== saidBare, `and "${saidTall}" at ${TALLEST_CHILD_HEIGHT} m (the tallest hat)`);
}

console.log('\nTORTOISE RIDE — on by the link, off by any input, onto clear floor, and the tortoise comes home:');
{
  // A real Player this time: the ride hands her back through `endRide`.
  const rider = quietly(() => new Player(physics, new IsoCamera(), new Vector3(OX + REPTILE_ARRIVAL_X, 0, OZ + REPTILE_ARRIVAL_Z)));
  house.attachPlayer(rider);
  const quiet = { justPressed: () => false, moveAmount: 0 };
  const frame = (input: { justPressed(a: string): boolean; moveAmount: number }): FrameContext =>
    ({ dt: 1 / 60, elapsed: 1, playerPosition: rider.position, frame: 1, input } as unknown as FrameContext);
  // The frame as `Game.tick` runs it: the house, then the world stepped, so
  // the tortoise's solid is posed where it is drawn.
  const tick = (context: FrameContext): void => {
    house.update(context);
    physics.step(1 / 60);
  };
  const bayX = OX + TORTOISE_RIDE_PARK.x;
  const bayZ = OZ + TORTOISE_RIDE_PARK.z;
  const ride = (name: string, off: () => void): void => {
    say(house.requestTortoiseRide(), `${name}: /tortoise-ride boards`);
    for (let i = 0; i < 70; i += 1) tick(frame(quiet));
    say(rider.riding && house.playerOnTortoise && rider.position.y > 1, `  she is riding, ${rider.position.y.toFixed(2)} m up on the shell`); // flat-ok: the reptile house is its own flat space at x 600, floor y 0, off the sphere: 1 m over that floor is up on the shell
    // Twelve seconds in: out of the foyer, on the ring.
    for (let i = 0; i < 12 * 60; i += 1) tick(frame(quiet));
    // The tortoise is solid where it is drawn, so its bay is floor once it has walked off it.
    say(roomFor(physics, bayX, bayZ, REPTILE_HOUSE_FLOOR_Y), '  the bay is clear floor while the tortoise is out');
    const local = { x: rider.position.x - OX, z: rider.position.z - OZ };
    say(rider.riding && Math.hypot(local.x, local.z) < 9, `  mid-lap at (${local.x.toFixed(1)}, ${local.z.toFixed(1)}), still riding`);
    off();
    say(!rider.riding && !house.playerOnTortoise, '  one frame later she is off the shell and in control (Player.riding false)');
    // On the floor as her body stands on one: her feet a controller's skin
    // over it at most (`Physics.floorBelow` leaves them there), and her whole
    // body clear of everything but herself (#891). Proved red 8 Dec 2026, seed
    // 5: the put-down lifting her 0.05 m gave "on the floor (y 0.060)" x3; the
    // tortoise's exit at its own middle with the put-down's search skipped gave
    // "(y 1.456)" x3 — her body is pushed out of the shell onto it, which is
    // why the floor clause is the one that sees it; and the clear clause asked
    // without excluding her own capsule fails x3, so it can see a body.
    say(
      rider.position.y - REPTILE_HOUSE_FLOOR_Y >= -1e-6 && rider.position.y - REPTILE_HOUSE_FLOOR_Y <= SKIN + 1e-6,
      `  on the floor (y ${rider.position.y.toFixed(3)}, within the ${SKIN} m skin)`,
    );
    say(
      physics.standsClear({ radius: PLAYER_RADIUS, height: KID_HEIGHT }, rider.position.x, rider.position.y, rider.position.z, {
        exclude: (rider as unknown as { body: CharacterBody }).body.collider,
      }),
      `  her body clear of everything at hall (${(rider.position.x - OX).toFixed(1)}, ${(rider.position.z - OZ).toFixed(1)})`,
    );
    say(!house.tortoiseParked, '  the tortoise is still out');
    for (let i = 0; i < 60 * 60 && !house.tortoiseParked; i += 1) tick(frame(quiet));
    say(house.tortoiseParked && !roomFor(physics, bayX, bayZ, REPTILE_HOUSE_FLOOR_Y), '  and plods home on its own: parked, bay solid again');
    say(!rider.riding, '  without picking her up again');
  };
  ride('jump', () => tick(frame({ justPressed: (a) => a === 'jump', moveAmount: 0 })));
  ride('the stick', () => tick(frame({ justPressed: () => false, moveAmount: 1 })));
  ride('a tap', () => {
    house.dismountTortoise();
    tick(frame(quiet));
  });
}

console.log('\nDRAWN ⇒ SOLID — every tall solid mesh under the hall root has a collider at its middle:');
{
  // Things drawn with no collider at their middle on purpose, by name, with
  // the reason. Anything whose lowest point is above the tallest hat is
  // overhead and never met at all, so it is skipped before this list.
  const walkThrough: readonly [string, string][] = [
    ['shopkeeper', 'behind the counter, in the pocket the fill proved unreachable'],
    ['reptile.wall', "a ring of wall: its box's middle is the open floor inside it, and the marches and jumps above are at the wall itself"],
    ['rp-log-hollow', 'a walk-through: its middle is the Log Walk, and the log is solid as drawn (its own triangles), walls and all'],
    ['rs-awning-posts', "solid as drawn with the awning; the pair's box middle is the sealed pocket behind the counter"],
  ];
  // The plants kit is all `InstancedMesh` (`instancedPlant`), shadowless by
  // the interior rule — so castShadow cannot say which of those is solid.
  // Every instance is a drawn thing unless its species is foliage: a child
  // brushes through a fern, a tuft, a lily pad, a hanging vine and the
  // leaves and flowers that lean out over a path from the bed or pot they
  // root in (the bed probe above is what proves those solid at the kerb).
  // Trunks, rocks, logs and the banyan stay in. The first cut skipped
  // instanced meshes wholesale, and stayed green with the collider gone from
  // under both hop-on rocks and the foyer log.
  const softSpecies = [
    'rp-fern-frond',
    'reptile-tufts',
    'rp-vine-strand',
    'rp-vine-leaves',
    'rp-lily-pad',
    'rp-banana-leaf',
    'rp-monstera-leaf',
    'rp-monstera-stalk',
    'rp-heliconia',
    'rp-heliconia-stalk',
    'rp-palm-frond',
  ];
  let checked = 0;
  let naked = 0;
  let instances = 0;
  let framePartsSeen = 0;
  let framePartsInReach = 0;
  const box = new Box3();
  const instance = new Matrix4();
  const world = new Matrix4();
  const pathOf = (object: Mesh): string => {
    let ancestor: typeof object.parent = object;
    let name = object.name;
    while (ancestor) {
      name = `${ancestor.name}/${name}`;
      ancestor = ancestor.parent;
      if (ancestor === house.hallRoot) break;
    }
    return name;
  };
  /** Whether a drawn box is a tall solid a child on the hall floor can meet: not a sliver, not overhead. */
  const counts = (drawn: Box3): boolean => {
    const height = drawn.max.y - drawn.min.y; // flat-ok: a prop mesh's box in the reptile hall, a flat space (floor y 0, off the sphere)
    if (height < 0.6 || !Number.isFinite(height)) return false;
    return drawn.min.y <= TALLEST_CHILD_HEIGHT; // flat-ok: the same prop box in the flat reptile hall (floor y 0, off the sphere); TALLEST_CHILD_HEIGHT over that floor
  };
  /**
   * No solid at the drawn box's middle: a thin column up its middle, from
   * half way up the box (and never under the floor's own lift) to a hand over
   * its top, meets nothing. From half way up, so what it stands on — a bed's
   * soil under a rock — is not taken for the thing itself; over its top, so
   * a solid made of its triangles is met where the column crosses them.
   */
  const bareIn = (world: Physics, drawn: Box3): boolean => {
    const from = Math.max((drawn.min.y + drawn.max.y) / 2, REPTILE_HOUSE_FLOOR_Y + FEET_LIFT); // flat-ok: a prop box in the flat reptile hall (floor y 0, off the sphere)
    const height = Math.max(0.2, drawn.max.y + 0.05 - from); // flat-ok: the same box, in the flat hall
    return world.standsClear({ radius: 0.1, height }, (drawn.min.x + drawn.max.x) / 2, from, (drawn.min.z + drawn.max.z) / 2, { people: false });
  };
  const probeBox = (name: string): void => {
    if (!counts(box)) return;
    if (walkThrough.some(([prefix]) => name.includes(prefix))) return;
    checked += 1;
    if (bareIn(physics, box)) {
      naked += 1;
      const height = box.max.y - box.min.y; // flat-ok: a prop mesh's box in the reptile hall, a flat space (floor y 0, off the sphere)
      const cx = (box.min.x + box.max.x) / 2;
      const cz = (box.min.z + box.max.z) / 2;
      if (naked <= 8) say(false, `${name} (${height.toFixed(2)} m tall) has no collider at (${(cx - OX).toFixed(2)}, ${(cz - OZ).toFixed(2)})`);
    }
  };

  // CONTROL — the doorway frame measured part by part can say no. The hall's
  // own frame built again round the same opening, in a world with nothing
  // registered, must have bare parts; with its own solids registered, none.
  // In the hall the south wall's collider also runs under both posts, so
  // taking only the frame's boxes out there leaves every part's middle solid
  // (check:doorframes §3 marches at the posts and sees that sliver); this is
  // the frame with no collider of any kind under it.
  {
    const exit = house.exitDoorFrame;
    const alone = buildDoorFrame(frames(), exit.frame.style, exit.frame.opening);
    alone.group.position.set(exit.originX, exit.originY, exit.originZ);
    alone.group.updateWorldMatrix(true, true);
    const parts: { name: string; box: Box3 }[] = [];
    alone.group.traverse((object) => {
      if (object instanceof Mesh) parts.push(...(doorFramePartBoxes(object) ?? []));
    });
    const measured = parts.filter((part) => counts(part.box));
    const empty = new Physics();
    const bareAlone = measured.filter((part) => bareIn(empty, part.box)).length;
    doorFrameSolid(empty, alone);
    empty.flush();
    const bareWithSolids = measured.filter((part) => bareIn(empty, part.box)).length;
    say(
      measured.length > 0 && bareAlone === measured.length && bareWithSolids === 0,
      `CONTROL: a ${exit.frame.style} doorway frame, part by part — ${measured.length} parts in reach, ${bareAlone} bare with no collider, ${bareWithSolids} with its own solids`,
    );
  }

  house.hallRoot.updateWorldMatrix(true, true);
  // A balloon on a string moves aside for her, so it is soft: by being tied
  // (`TiedBalloons`), never by its name. What it is tied to is asked like the rest.
  const tied: Mesh[] = [];
  house.hallRoot.traverse((object) => {
    if (object instanceof Mesh && object.visible && object.castShadow && isTiedBalloon(object)) tied.push(object);
  });
  // CONTROL — a crate as big as each balloon, put beside it in the very same group, is no balloon, and is found bare.
  for (const balloon of tied) {
    const around = new Box3().setFromObject(balloon);
    const crate = new Mesh(new BoxGeometry(...around.getSize(new Vector3()).toArray()));
    let group: Object3D = balloon;
    while (group.parent && isTiedBalloon(group)) group = group.parent;
    group.attach(crate);
    crate.position.copy(group.worldToLocal(around.getCenter(new Vector3())));
    crate.quaternion.copy(group.getWorldQuaternion(new Quaternion()).invert());
    crate.updateWorldMatrix(true, false);
    box.setFromObject(crate);
    say(counts(box) && !isTiedBalloon(crate) && bareIn(physics, box), `CONTROL: a crate the size of ${pathOf(balloon)} (${(box.max.y - box.min.y).toFixed(2)} m tall), where it hangs and in its own group, is asked about and has no collider`); // flat-ok: a prop box in the flat reptile hall (floor y 0, off the sphere)
    crate.removeFromParent();
  }
  note(`soft because they are balloons on strings, moving aside for her: ${tied.length === 0 ? 'none in this hall' : tied.map(pathOf).join(', ')}; what they are tied to is asked like the rest`);
  house.hallRoot.traverse((object) => {
    if (!(object instanceof Mesh) || !object.visible) return;
    if (isTiedBalloon(object)) return;
    if (object instanceof InstancedMesh) {
      // Outline hulls are drawn inside-out round their plant and are not a thing of their own.
      if ((object.material as { side?: number }).side === BackSide) return;
      if (softSpecies.includes(object.name)) return;
      object.geometry.computeBoundingBox();
      const local = object.geometry.boundingBox;
      if (!local) return;
      for (let i = 0; i < object.count; i += 1) {
        object.getMatrixAt(i, instance);
        world.multiplyMatrices(object.matrixWorld, instance);
        box.copy(local).applyMatrix4(world);
        instances += 1;
        probeBox(`${pathOf(object)}[${i}]`);
      }
      return;
    }
    if (!object.castShadow) return;
    // A doorway frame is one baked mesh whose box spans post to post: its
    // middle is the open way out, under the lintel. Measured whole it read
    // "doorframe-reptile (4.21 m tall) has no collider at (6.00, 18.20)" —
    // the doorway itself. Each part is measured as the mesh it was.
    const frameParts = doorFramePartBoxes(object);
    if (frameParts) {
      for (const part of frameParts) {
        box.copy(part.box);
        framePartsSeen += 1;
        if (counts(box)) framePartsInReach += 1;
        probeBox(`${pathOf(object)}[${part.name}]`);
      }
      return;
    }
    box.setFromObject(object);
    probeBox(pathOf(object));
  });
  note(
    framePartsSeen > 0
      ? `doorway frame measured part by part: ${framePartsSeen} parts, ${framePartsInReach} tall and in a child's reach, the rest overhead or slivers`
      : 'no baked doorway frame met under the hall root — nothing was measured part by part',
  );
  say(naked === 0, `${checked} tall drawn solids checked (${instances} plant instances among them), ${naked} with no collider`);
  note(`walk-through list: ${walkThrough.map(([prefix, why]) => `${prefix} (${why})`).join('; ')}; soft species: ${softSpecies.join(', ')}`);
}

console.log('\nPAINTED FACES — eyes above the smile on every painted head, the motif upright on every plank:');
{
  // The three heads share one canvas and one UV contract; the three planks
  // are authored the same way (`planarUvCanvasTexture`'s doc comment owns
  // it). Read each mesh's UVs against the texture's own `flipY` and ask which
  // canvas row a vertex samples: higher vertices must sample rows nearer the
  // top. Painted through the wrong helper, every head wore its mouth above
  // its eyes and no frame would have said so.
  const heads = new Map<string, Mesh>();
  const planks = new Map<string, Mesh>();
  for (const root of [house.hallRoot, house.parkRoot]) {
    root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      if (['rh-head', 'rn-head', 'rr-snake-head'].includes(object.name) && !heads.has(object.name)) heads.set(object.name, object);
      if (['rh-sign', 'rs-sign', 'rs-meter-board'].includes(object.name) && !planks.has(object.name)) planks.set(object.name, object);
    });
  }
  say(heads.size === 3, `painted heads found: ${[...heads.keys()].join(', ') || 'none'}`);
  say(planks.size === 3, `dressed planks found: ${[...planks.keys()].join(', ') || 'none'}`);
  if (mutate === 'faces-upside-down') {
    const flipped = new Set<Texture>();
    for (const mesh of [...heads.values(), ...planks.values()]) {
      const map = (mesh.material as MeshToonMaterial).map;
      if (map && !flipped.has(map)) {
        map.flipY = !map.flipY;
        flipped.add(map);
      }
    }
    note(`FLIPPED ${flipped.size} texture(s) the other way up on purpose — this run must go red`);
  }
  // Least-squares slope of one series against another.
  const slope = (xs: number[], ys: number[]): number => {
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let num = 0;
    let den = 0;
    for (let i = 0; i < xs.length; i += 1) {
      num += (xs[i]! - mx) * (ys[i]! - my);
      den += (xs[i]! - mx) ** 2;
    }
    return den > 0 ? num / den : Number.NaN;
  };
  for (const [name, mesh] of heads) {
    const map = (mesh.material as MeshToonMaterial).map;
    const position = mesh.geometry.getAttribute('position') as BufferAttribute;
    const uv = mesh.geometry.getAttribute('uv') as BufferAttribute | undefined;
    if (!map || !uv) {
      say(false, `${name} wears no painted face (map ${!!map}, uv ${!!uv})`);
      continue;
    }
    const ys: number[] = [];
    const rows: number[] = [];
    for (let i = 0; i < uv.count; i += 1) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (u < 0.05 && v < 0.05) continue; // the parked back faces
      ys.push(position.getY(i));
      rows.push(map.flipY ? 1 - v : v);
    }
    const fall = slope(ys, rows);
    if (name === 'rh-head') {
      // Sunny's mouth is the doorway, not a painted smile: her eye row has to
      // land above the lips round the bore, which the plinth top, the bore's
      // height and the lining's thickness put at a known height.
      const eye = rows.reduce((best, row, i) => (Math.abs(row - SUNNY_FACE_EYE_ROW) < Math.abs(rows[best]! - SUNNY_FACE_EYE_ROW) ? i : best), 0);
      const lipsTop = reptileHousePlinthTop() + REPTILE_ARCH_HEIGHT + reptileHouseLipThickness();
      say(
        fall < 0 && ys[eye]! > lipsTop + 0.3,
        `${name}: ${ys.length} front vertices, canvas row ${fall < 0 ? 'falls' : 'RISES'} ${Math.abs(fall).toFixed(2)}/m with height (flipY ${map.flipY}); ` +
          `the eye row lands at y ${ys[eye]!.toFixed(2)}, over the lips' top at ${lipsTop.toFixed(2)} (the mouth is the door)`,
      );
      continue;
    }
    const eye = rows.reduce((best, row, i) => (Math.abs(row - SNAKE_FACE_ROWS.eye) < Math.abs(rows[best]! - SNAKE_FACE_ROWS.eye) ? i : best), 0);
    const mouth = rows.reduce((best, row, i) => (Math.abs(row - SNAKE_FACE_ROWS.mouth) < Math.abs(rows[best]! - SNAKE_FACE_ROWS.mouth) ? i : best), 0);
    say(
      fall < 0 && ys[eye]! > ys[mouth]!,
      `${name}: ${ys.length} front vertices, canvas row ${fall < 0 ? 'falls' : 'RISES'} ${Math.abs(fall).toFixed(2)}/m with height (flipY ${map.flipY}); ` +
        `the eye row lands at y ${ys[eye]!.toFixed(2)} and the smile row at y ${ys[mouth]!.toFixed(2)}`,
    );
  }
  for (const [name, mesh] of planks) {
    const map = (mesh.material as MeshToonMaterial).map;
    const position = mesh.geometry.getAttribute('position') as BufferAttribute;
    const uv = mesh.geometry.getAttribute('uv') as BufferAttribute | undefined;
    const normal = mesh.geometry.getAttribute('normal') as BufferAttribute | undefined;
    if (!map || !uv || !normal) {
      say(false, `${name} is not dressed (map ${!!map}, uv ${!!uv}, normal ${!!normal})`);
      continue;
    }
    for (const facing of [1, -1]) {
      const xs: number[] = [];
      const us: number[] = [];
      const ys: number[] = [];
      const rows: number[] = [];
      for (let i = 0; i < uv.count; i += 1) {
        if (normal.getZ(i) * facing < 0.9) continue;
        xs.push(position.getX(i));
        us.push(uv.getX(i));
        ys.push(position.getY(i));
        rows.push(map.flipY ? 1 - uv.getY(i) : uv.getY(i));
      }
      const fall = slope(ys, rows);
      const run = slope(xs, us) * facing;
      say(
        xs.length >= 4 && fall < 0 && run > 0,
        `${name}'s ${facing > 0 ? 'front' : 'back'} face (${xs.length} vertices): canvas row ${fall < 0 ? 'falls' : 'RISES'} with height, ` +
          `the motif runs ${run > 0 ? 'left to right' : 'MIRRORED'} as read from that side (flipY ${map.flipY})`,
      );
    }
  }
}

console.log('\nANIMALS — every one inside its own enclosure:');
{
  const spots = house.animalSpots();
  let outside = 0;
  for (const spot of spots) {
    const exhibit = EXHIBIT_PLACEMENTS.find((e) => e.id === spot.id);
    if (!exhibit || !insideShape(exhibit.shape, spot, -0.3)) {
      outside += 1;
      say(false, `${spot.id}'s animal at (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)}) is outside its enclosure`);
    }
  }
  say(spots.length >= 15 && outside === 0, `${spots.length} animals measured, ${outside} outside`);
}

console.log('\nHOUSEKEEPING:');
{
  // The light budget (perf step 15). Every point light is evaluated on every
  // lit pixel in the hall, so the rig is a key, a sky and a few point lights —
  // and the six warm pools that used to be lights are painted on the floor.
  // This used to be a floor of eight lights; it is a ceiling on point lights
  // now, with a floor of "lit at all" so an empty rig cannot pass it.
  let lights = 0;
  let pointLights = 0;
  house.hallRoot.traverse((object) => {
    if ((object as { isLight?: boolean }).isLight) lights += 1;
    if ((object as { isPointLight?: boolean }).isPointLight) pointLights += 1;
  });
  say(
    lights > pointLights && pointLights >= 1 && pointLights <= REPTILE_POINT_LIGHT_BUDGET,
    `${lights} lights under the hall root, ${pointLights} of them point lights (budget ${REPTILE_POINT_LIGHT_BUDGET}, and at least one that is not a point light)`,
  );
  {
    // Counted off the built mesh, not off the list that built it: a disc's
    // middle is the one vertex at the pool's full colour, so the vertices at
    // the mesh's brightest are its discs.
    const pools = house.hallRoot.getObjectByName(LIGHT_POOLS_MESH_NAME) as Mesh | undefined;
    const colour = pools?.geometry.getAttribute('color') as BufferAttribute | undefined;
    let peak = 0;
    for (let i = 0; colour && i < colour.count; i += 1) peak = Math.max(peak, colour.getX(i));
    let discs = 0;
    for (let i = 0; colour && i < colour.count; i += 1) if (peak > 0 && colour.getX(i) >= peak * 0.999) discs += 1;
    say(
      Boolean(pools) && pools?.visible === true && discs === REPTILE_LIGHT_POOL_COUNT,
      `${discs} painted light pools on the hall floor (${pools ? `mesh '${pools.name}'` : 'NO POOLS MESH'}), ${REPTILE_LIGHT_POOL_COUNT} wanted — one for each light that used to hang there`,
    );
  }
  say(spaceAt(OX, OZ) === SPACE_REPTILE_HOUSE, `spaceAt the hall origin is '${spaceAt(OX, OZ)}'`);
  say(scene.children.includes(house.hallRoot), 'the hall root is in the scene');
  {
    let parent = house.parkRoot.parent;
    while (parent && parent.parent && parent.parent !== scene) parent = parent.parent;
    say(house.parkRoot.parent?.name === 'anchor:reptileHouse' && Boolean(parent), `the exterior stands in its park plot (${house.parkRoot.parent?.name ?? 'nowhere'})`);
  }
  note(`${EXHIBIT_PLACEMENTS.length} exhibits probed, ${BEDS.length} beds marched, ${PATHS.length} paths swept, facade marched on its park plot`);
}

// ---------------------------------------------------------------------------
// THE CEILING — last, because its control takes it out of the world.
// ---------------------------------------------------------------------------
console.log("\nTHE CEILING — nobody draws it, a wall top is not somewhere, and it cuts through the ribs and nothing else (Jim, 10 Dec 2026):");
{
  const HER = { radius: PLAYER_RADIUS, height: KID_HEIGHT } as const;
  const ceilings: Collider[] = [];
  const walls: Box3[] = [];
  const solids: { what: string; top: number }[] = [];
  const bounds = (collider: Collider): Box3 | null => colliderBounds(collider);
  physics.world.forEachCollider((collider: Collider) => {
    const what = physics.infoOf(collider)?.what ?? '';
    if (what.endsWith(CEILING_SUFFIX) && what === ceilingName("the reptile house's hall")) ceilings.push(collider);
  });
  say(ceilings.length === 1, `the hall has exactly one ceiling solid, '${ceilingName("the reptile house's hall")}' (${ceilings.length})`);
  const ceiling = ceilings[0]!;
  const underside = ceilingUnderside(ceiling);
  const least = REPTILE_HOUSE_FLOOR_Y + ceilingFloorBound();
  const most = REPTILE_HOUSE_FLOOR_Y + ceilingWallBound(REPTILE_WALL_HEIGHT);
  say(
    underside >= least - 1e-6 && underside <= most + 1e-6,
    `its underside is ${underside.toFixed(2)} m: at least ${least.toFixed(2)} (a jump onto furniture, a jump off it, a hat) and at most ${most.toFixed(2)} (the wall tops ${(REPTILE_HOUSE_FLOOR_Y + REPTILE_WALL_HEIGHT).toFixed(2)} + her ${KID_HEIGHT} m − a hat), so she has ${(most - REPTILE_HOUSE_FLOOR_Y - REPTILE_WALL_HEIGHT).toFixed(2)} m at most over a wall top`,
  );
  const slab = bounds(ceiling)!;
  // Every other solid in the hall's air, by the top of its bounds.
  physics.world.forEachCollider((collider: Collider) => {
    if (collider === ceiling) return;
    const what = physics.infoOf(collider)?.what;
    if (what === undefined || collider.isSensor()) return;
    const box = bounds(collider);
    if (!box || box.max.x < slab.min.x || box.min.x > slab.max.x || box.max.z < slab.min.z || box.min.z > slab.max.z) return;
    if (box.max.y < REPTILE_HOUSE_FLOOR_Y - 1 || box.min.y > REPTILE_HOUSE_FLOOR_Y + 40) return; // flat-ok: the hall is a flat room off the sphere (floor y 0), and a box's extremes only bound which solids are in its air
    if (what === 'reptile hall wall') walls.push(box);
    solids.push({ what, top: box.max.y }); // flat-ok: the hall is a flat room, and a solid's top is asked against a slab's underside at one flat height
  });
  /** Every kind of solid whose top is over a slab at `at`, with the highest of them. */
  const inSlab = (at: number): Map<string, number> => {
    const kinds = new Map<string, number>();
    for (const solid of solids) if (solid.top > at + 1e-6) kinds.set(solid.what, Math.max(kinds.get(solid.what) ?? 0, solid.top));
    return kinds;
  };
  const inTheSlab = inSlab(underside);
  const others = [...inTheSlab].filter(([what]) => what !== REPTILE_RIB_SOLID);
  say(
    others.length === 0 && (inTheSlab.get(REPTILE_RIB_SOLID) ?? 0) > underside,
    `the slab is through the ribs (${solids.filter((t) => t.what === REPTILE_RIB_SOLID).length} of them, crowns ${(inTheSlab.get(REPTILE_RIB_SOLID) ?? 0).toFixed(2)} m) and nothing else in the hall: ${others.length ? others.map(([what, top]) => `${what} to ${top.toFixed(2)}`).join(', ') : '0 other solids reach it'}`,
  );
  {
    // CONTROL: the same measurement of a slab a metre lower names the palms and the rest of what stands that high.
    const lower = [...inSlab(underside - 1)].filter(([what]) => what !== REPTILE_RIB_SOLID);
    say(lower.length > 0, `CONTROL: measured against a slab ${(underside - 1).toFixed(2)} m up (a metre lower) the same measurement names ${lower.length} other kind(s): ${lower.slice(0, 3).map(([what, top]) => `${what} to ${top.toFixed(2)}`).join(', ')}${lower.length > 3 ? ', …' : ''}`);
  }
  say(
    walls.length >= 5 && walls.every((w) => w.min.x >= slab.min.x - 1e-6 && w.max.x <= slab.max.x + 1e-6 && w.min.z >= slab.min.z - 1e-6 && w.max.z <= slab.max.z + 1e-6),
    `all ${walls.length} wall solids lie under the slab's plan (${(slab.max.x - slab.min.x).toFixed(1)} × ${(slab.max.z - slab.min.z).toFixed(1)} m)`,
  );
  // Where she would stand on a wall top: along each wall's top every 2 m, her own body, feet on the top.
  const wallTopPoints = (): { x: number; z: number; y: number }[] => {
    const points: { x: number; z: number; y: number }[] = [];
    for (const w of walls) {
      const long = w.max.x - w.min.x >= w.max.z - w.min.z;
      const a = long ? w.min.x : w.min.z;
      const b = long ? w.max.x : w.max.z;
      for (let t = a + 0.4; t <= b - 0.4 + 1e-9; t += 2) {
        points.push(long ? { x: t, z: (w.min.z + w.max.z) / 2, y: w.max.y } : { x: (w.min.x + w.max.x) / 2, z: t, y: w.max.y }); // flat-ok: a wall of the flat hall, upright: its box's top is its top
      }
    }
    return points;
  };
  const points = wallTopPoints();
  const roomOnWallTops = (world: Physics): number => points.filter((p) => world.standsClear(HER, p.x, p.y + 0.02, p.z, { people: false })).length;
  // CONTROL: the shell alone (walls, ribs, no ceiling) has room for her on every wall top; the instrument can say yes.
  const bare = hallOnly();
  const bareRoom = roomOnWallTops(bare);
  say(points.length >= 40 && bareRoom === points.length, `CONTROL: with no ceiling the probe finds room for her on ${bareRoom} of ${points.length} wall-top places`);
  const withCeiling = roomOnWallTops(physics);
  say(withCeiling === 0, `with the ceiling she fits on ${withCeiling} of ${points.length} wall-top places (feet on the top, her ${KID_HEIGHT} m body, ${(underside - REPTILE_HOUSE_FLOOR_Y - REPTILE_WALL_HEIGHT).toFixed(2)} m over it)`);
  // CONTROL: the real hall's own ceiling taken out puts the room back.
  physics.remove(ceiling);
  physics.stepWorld();
  const without = roomOnWallTops(physics);
  say(without === points.length, `CONTROL: the ceiling taken out of the real hall: room for her on ${without} of ${points.length} wall-top places again`);
}

console.log(bad === 0 ? '\nAll clauses passed.' : `\n${bad} clause(s) FAILED.`);
process.exit(bad === 0 ? 0 : 1);
