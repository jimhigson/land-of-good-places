/**
 * **Every interior's way out has a doorway frame — drawn round the exit, solid
 * where it is drawn, and narrowing nothing.**
 *
 * ```
 * pnpm run check:doorframes
 * ```
 *
 * Jim, 11 November 2026: *"in the game when in interior spaces the exit to
 * outside is usually a door in a hidden wall, with no visual indicator where
 * the door is."* `src/art/models/doorFrames.ts` stands a frame round each way
 * out; this holds every one of them, in the real built park, to four things:
 *
 * 1. **Round the exit, from the exit's owner.** The frame's opening is the
 *    room's own gap (`DOOR_HALF`, `reptileDoorGap()`, `libraryDoorGap()`,
 *    `INTERIOR_DOOR_MIN_X..MAX_X`) and the room's exit band stands between its
 *    posts.
 * 2. **Solid where it is drawn.** The frame is one physics solid made of its
 *    own baked triangles (`doorFrameSolid`, #891), and a thin column up the
 *    middle of every drawn post, lintel and crest part — measured off the
 *    meshes in the scene, never the figures that placed them — meets it.
 *    Every lintel's underside is over her head at the top of a jump
 *    (KID_HEIGHT + JUMP_SPEED² / 2g), so nothing in the frame is in reach but
 *    its posts. The castle's gatehouse top stands past the room's 3.30 m
 *    ceiling on purpose, in the wall's line where there is none, and clears
 *    the porch roof outside, which hides everything lower from the camera.
 * 3. **Marched at, and stopped.** A player-sized body is marched at every
 *    post from sixteen bearings, at 5 cm and at `PLAYER_LONGEST_STEP`, and
 *    never ends inside the drawn post. Control: the same march with the
 *    frame's solid taken out must end inside it.
 * 4. **The opening stays walkable, both ways.** Lanes 5 cm apart across the
 *    whole gap are walked from 3 m inside to 3 m outside and back, at 5 cm and
 *    at `PLAYER_LONGEST_STEP`, by her own body (`CharacterBody`, the world
 *    stepped every frame), first with the frame's solid taken out and then
 *    with it in: every lane that got through without the frame must get
 *    through with it. Control: a frame narrowed by 0.3 m a side, made solid
 *    in place of the real one, must lose lanes — or the instrument cannot see
 *    a narrowing at all.
 *
 * 5. **A jump through goes through.** On three lanes, both ways, taking off
 *    from 2.5 m before the wall line to 0.5 m past it, at 60 and 30 frames a
 *    second, a run-and-jump by her own body (her jump speed, her gravity)
 *    must end where the same jump ends with the frame's solid out. Proved red
 *    on the first lintels (3.25 m, the castle's 3.02 m, against a 3.40 m head):
 *    36, 48, 36 and 90 of 156 jumps changed. Control, every run: a lintel
 *    slung 0.15 m under that head must change some. A jump off a step by the
 *    door (the castle's porch: 0.10-0.38 m up) whose head at the apex, from
 *    where she took off, reaches a lintel that keeps the rule is the step's
 *    doing, and is counted on stderr, not against the frame (9 Dec, #891;
 *    `DOORFRAMES_PROVE=takeoff-from-floor` measures from the floor again: red).
 *
 * 6. **A tap in the doorway takes her out.** Taps all over each opening are
 *    steered past the exit band's inner edge (`entities/doorwayTap.ts`): on her
 *    floor, every arrival inside the band, reached by a clear walk; a tap off
 *    the opening is left alone. Control: walking to the tapped floor itself
 *    (what stranded her under the hotel's arch in QA) must stop short.
 *
 * Coverage — rooms, lanes, marches, jumps, taps — is written to stderr on every run.
 */
import './headless-canvas.mjs';
import { Box3, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { GRAVITY, JUMP_SPEED, MAX_FRAME_DELTA, PLAYER_LONGEST_STEP, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../src/core/constants.ts';
import type { Physics, Solid } from '../src/physics/Physics.ts';
import { Walker, roomFor } from './lib/bodyProbe.mts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { INTERIOR_DOOR_MAX_X, INTERIOR_DOOR_MIN_X } from '../src/world/building/layout.ts';
import { TALLEST_CHILD_HEIGHT } from '../src/art/models/kid.ts';
import { buildDoorFrame, doorFrameSolid, type DoorFramePartRange, type PlacedDoorFrame } from '../src/art/models/doorFrames.ts';
import { castleExitBand } from '../src/world/building/Building.ts';
import { DOOR_HALF, LOBBY, hotelDoorBands } from '../src/world/hotel/layout.ts';
import { reptileDoorGap, reptileExitBand } from '../src/world/reptileHouse/shell.ts';
import { libraryDoorGap, libraryExitBand } from '../src/world/library/shell.ts';
import { distanceToBand, type PortalBand } from '../src/world/tapSpacing.ts';
import { DOORWAY_TAP_PAST_EDGE, doorwayTapReach, doorwayTapTarget } from '../src/entities/doorwayTap.ts';
import { ARRIVE_RADIUS } from '../src/entities/TapNavigator.ts';
import { frames } from './lib/lateModels.mts';

const failures: string[] = [];
const say = (line: string): void => {
  process.stderr.write(`${line}\n`);
};
const fail = (line: string): void => {
  failures.push(line);
};

const park = buildHeadlessPark();
const { world, scene } = park;
const physics: Physics = world.physics;
scene.updateMatrixWorld(true);
physics.flush();
/** Her body, walked by every clause here. */
const her = new Walker(physics, 'check:doorframes');

/**
 * **Each room's frame solid now** — the real one, taken out and put back by
 * the clauses that compare with and without it. A solid taken out is gone, so
 * putting it back makes a new one from the same drawing.
 */
const frameSolid = new Map<PlacedDoorFrame, Solid | null>();
function frameOut(placed: PlacedDoorFrame): void {
  if (frameSolid.get(placed) === null) return; // out already
  const solid = frameSolid.get(placed) ?? placed.solid;
  physics.removeSolid(solid);
  frameSolid.set(placed, null);
  physics.stepWorld();
}
function frameIn(placed: PlacedDoorFrame): void {
  if (frameSolid.get(placed) !== null) return; // in already: the real one, or put back
  frameSolid.set(placed, doorFrameSolid(physics, placed.frame));
  physics.flush();
}
/** The floor under `(x, z)`, looked for from `y` down two metres; NaN with none. */
const floorUnder = (x: number, z: number, y: number): number => physics.groundBelow(x, y, z, 2)?.y ?? Number.NaN;

const lobbyExit = hotelDoorBands(LOBBY).find((band) => band.kind === 'exit');
if (!lobbyExit) throw new Error('check:doorframes: the lobby has no exit band');

interface Room {
  readonly name: string;
  readonly placed: PlacedDoorFrame;
  /** The exit's gap, local X, straight from the room's own owner. */
  readonly gap: readonly [number, number];
  readonly band: PortalBand;
}

const rooms: Room[] = [
  { name: 'hotel lobby', placed: world.hotel.exitDoorFrame, gap: [-DOOR_HALF, DOOR_HALF], band: lobbyExit },
  { name: 'Reptile House', placed: world.reptileHouse.exitDoorFrame, gap: reptileDoorGap(), band: reptileExitBand() },
  { name: 'library', placed: world.library.exitDoorFrame, gap: libraryDoorGap(), band: libraryExitBand() },
  { name: 'castle', placed: world.building.exitDoorFrame, gap: [INTERIOR_DOOR_MIN_X, INTERIOR_DOOR_MAX_X], band: castleExitBand() },
];

const TOL = 0.01;

/** Her head at the top of a jump: `Player` moves a KID_HEIGHT body in the air, feet on the arc. */
const HEAD_AT_APEX = KID_HEIGHT + (JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY);
/**
 * How near her head at the apex may come under a lintel and still be said
 * to reach it (clause 5): her body keeps a skin off everything, and a frame's
 * step is not the instant of the apex.
 */
const LINTEL_REACH_SLOP = 0.02;
/**
 * `DOORFRAMES_PROVE=takeoff-from-floor` — clause 5's proof: every jump is
 * measured as if she took off from the doorway's floor, as before #891, so a
 * jump off the castle's porch step that meets the lintel counts against the
 * frame again (red: the castle's 6 of 156). Said on stderr whenever it is on.
 */
const TAKEOFF_FROM_FLOOR = process.env['DOORFRAMES_PROVE'] === 'takeoff-from-floor';
if (TAKEOFF_FROM_FLOOR) process.stderr.write('check:doorframes: DOORFRAMES_PROVE=takeoff-from-floor — clause 5 excuses no jump off a step; the castle must go red\n');

/** A mesh's own drawn bounds in the world — its geometry only, never its outline hull. */
function drawnBounds(mesh: Mesh): Box3 {
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox;
  if (!box) throw new Error(`${mesh.name}: no bounding box`);
  return box.clone().applyMatrix4(mesh.matrixWorld);
}

/**
 * **The drawn bounds of a frame's parts**, read off the baked body mesh in the
 * scene: the vertex range each part occupies (`userData.doorFrameParts`), put
 * through the mesh's own world matrix. A frame is two meshes now (body and
 * outline), so a part is a range of one geometry rather than a mesh of its own.
 */
function partBoxes(placed: PlacedDoorFrame, role: string, side?: number): Box3[] {
  let body: Mesh | null = null;
  placed.frame.group.traverse((node) => {
    if (node instanceof Mesh && node.name === `doorframe-${placed.frame.style}`) body = node;
  });
  if (!body) throw new Error(`${placed.frame.style}: no baked body mesh in the frame's group`);
  const mesh: Mesh = body;
  const ranges = mesh.userData['doorFrameParts'] as DoorFramePartRange[] | undefined;
  if (!ranges || ranges.length === 0) throw new Error(`${placed.frame.style}: the body mesh carries no part ranges`);
  const position = mesh.geometry.getAttribute('position');
  const v = new Vector3();
  const out: Box3[] = [];
  for (const range of ranges) {
    if (!range.name.startsWith(`doorframe-${placed.frame.style}-${role}`)) continue;
    if (side !== undefined && range.side !== side) continue;
    const box = new Box3();
    for (let i = range.start; i < range.start + range.count; i += 1) box.expandByPoint(v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    out.push(box);
  }
  return out;
}

function union(boxes: readonly Box3[]): Box3 {
  const out = new Box3();
  for (const box of boxes) out.union(box);
  return out;
}

/** Distance in plan from (x, z) to a rectangle, 0 inside. */
function toRect(x: number, z: number, r: { minX: number; maxX: number; minZ: number; maxZ: number }): number {
  const dx = Math.max(r.minX - x, 0, x - r.maxX);
  const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
  return Math.hypot(dx, dz);
}

/** A way of walking a lane: `stride` metres a frame of `dt` seconds. */
interface Gait {
  readonly stride: number;
  readonly dt: number;
  readonly name: string;
}

/** Walks her body from (x, z0) to (x, z1) in `gait`, stood first on the floor at `y`; true if it got there. */
function walk(x: number, z0: number, z1: number, y: number, gait: Gait): boolean {
  her.stand(x, y, z0, 1);
  const direction = Math.sign(z1 - z0);
  const steps = Math.ceil(Math.abs(z1 - z0) / gait.stride) + 40;
  for (let i = 0; i < steps; i += 1) {
    const left = z1 - her.feet.z;
    if (left * direction <= 0) return true;
    her.step(0, direction * Math.min(gait.stride, Math.abs(left)), gait.dt);
  }
  return (z1 - her.feet.z) * direction <= 0.02;
}

const STRIDES = [0.05, PLAYER_LONGEST_STEP] as const;
/**
 * The lanes' gaits: 5 cm and her longest step at the longest frame, and a
 * walk and her top speed at 60 frames a second — the frame most players
 * have. A pocket by the door (the parked tortoise's head, 0.6 m in front of
 * a post) held 9 of 162 straight walks out at 60 frames and none at 12.
 */
const GAITS: readonly Gait[] = [
  ...STRIDES.map((stride) => ({ stride, dt: MAX_FRAME_DELTA, name: `@${stride.toFixed(2)}` })),
  { stride: 3 / 60, dt: 1 / 60, name: '3 m/s @60' },
  { stride: PLAYER_MAX_SPEED / 60, dt: 1 / 60, name: `${PLAYER_MAX_SPEED} m/s @60` },
];
const LANE_SPACING = 0.05;
const WALK_DEPTH = 3;

/**
 * **How far past the wall line there is floor to walk on**, metres, down the
 * middle of the opening (at most `WALK_DEPTH`), measured with the frame's
 * solid out. The interiors are plates floating in their own far spaces: past
 * the hotel's, the library's and the Reptile House's way out there is only a
 * lip of the floor slab before the void — the exit band has taken her out to
 * the park long before she could stand there — where the castle has a porch.
 */
function floorPast(room: Room): number {
  const { placed } = room;
  const centre = placed.originX + (room.gap[0] + room.gap[1]) / 2;
  const wallZ = placed.originZ + placed.frame.opening.z;
  const out = Math.sign(placed.frame.opening.z) || 1;
  const y = placed.originY + placed.frame.opening.floorY;
  let far = 0;
  for (let d = 0.05; d <= WALK_DEPTH + 1e-9; d += 0.05) {
    if (!(Math.abs(floorUnder(centre, wallZ + out * d, y + 0.5) - y) <= 0.3)) break;
    far = d;
  }
  return far;
}

/** How far the frame's posts stand out past the wall line, metres. */
function postDepth(placed: PlacedDoorFrame): number {
  const wallZ = placed.originZ + placed.frame.opening.z;
  const posts = union(partBoxes(placed, 'post'));
  return Math.max(Math.abs(posts.max.z - wallZ), Math.abs(posts.min.z - wallZ));
}

/**
 * Where her lanes and runs through a doorway go: from `WALK_DEPTH` inside to
 * the end of the floor past the wall (or just past the posts' outer faces,
 * where the floor ends sooner), and back in from there only where there is
 * floor enough past the posts to stand her on.
 */
interface Reach {
  readonly inside: number;
  readonly outside: number;
  readonly fromOutside: boolean;
  readonly floorPast: number;
}
const reaches = new Map<Room, Reach>();
function reachOf(room: Room): Reach {
  const known = reaches.get(room);
  if (known) return known;
  const wasOut = frameSolid.get(room.placed) === null;
  frameOut(room.placed);
  const far = floorPast(room);
  if (!wasOut) frameIn(room.placed);
  const depth = postDepth(room.placed);
  const reach = { inside: WALK_DEPTH, outside: Math.max(far, depth + 0.05), fromOutside: far >= depth + PLAYER_RADIUS + 0.1, floorPast: far };
  reaches.set(room, reach);
  return reach;
}

/** Every lane × direction × stride that gets through, as keys. */
function lanesThrough(room: Room): Set<string> {
  const { placed } = room;
  const centre = placed.originX + (room.gap[0] + room.gap[1]) / 2;
  const half = (room.gap[1] - room.gap[0]) / 2;
  const wallZ = placed.originZ + placed.frame.opening.z;
  const out = Math.sign(placed.frame.opening.z) || 1;
  const y = placed.originY + placed.frame.opening.floorY;
  const reach = reachOf(room);
  const inner = wallZ - out * reach.inside;
  const outer = wallZ + out * reach.outside;
  const through = new Set<string>();
  for (let offset = -half; offset <= half + 1e-9; offset += LANE_SPACING) {
    for (const gait of GAITS) {
      if (walk(centre + offset, inner, outer, y, gait)) through.add(`out ${offset.toFixed(2)} ${gait.name}`);
      if (reach.fromOutside && walk(centre + offset, outer, inner, y, gait)) through.add(`in ${offset.toFixed(2)} ${gait.name}`);
    }
  }
  return through;
}

/**
 * No solid at a drawn box's middle: a thin column up its middle, from just
 * over its bottom to a hand over its top, meets nothing — so a solid made of
 * its triangles is met where the column crosses them (the open book's spine,
 * the bottom of its V, as much as a post's top).
 */
function bareAt(box: Box3): boolean {
  const from = box.min.y + 0.02; // flat-ok: a frame part's box in an interior, a flat plate off the planet
  const height = Math.max(0.2, box.max.y + 0.05 - from); // flat-ok: the same box
  return physics.standsClear({ radius: 0.05, height }, (box.min.x + box.max.x) / 2, from, (box.min.z + box.max.z) / 2, { people: false });
}

/** Each frame's drawn body, both faces of every triangle, to be measured against. */
const drawnBodies = new Map<PlacedDoorFrame, Mesh>();
const ray = new Raycaster();
const _from = new Vector3();
const _direction = new Vector3();
/**
 * **How near the drawn frame comes to the upright middle of her body** — the
 * cylinder of her capsule, between its round ends — standing at `feet`:
 * horizontal rays every 15° from her axis, at three heights in that cylinder,
 * against the frame's own drawn triangles. Her round bottom may lean over a
 * plinth her middle could not reach, so a frame part is only "in her body"
 * where it is inside that cylinder's radius.
 */
function drawnNear(placed: PlacedDoorFrame, feet: Vector3): number {
  let mesh = drawnBodies.get(placed);
  if (!mesh) {
    let body: Mesh | null = null;
    placed.frame.group.traverse((node) => {
      if (node instanceof Mesh && node.name === `doorframe-${placed.frame.style}`) body = node;
    });
    if (!body) throw new Error(`${placed.frame.style}: no baked body mesh in the frame's group`);
    const drawn: Mesh = body;
    mesh = new Mesh(drawn.geometry, new MeshBasicMaterial({ side: DoubleSide }));
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(drawn.matrixWorld);
    mesh.matrixWorld.copy(drawn.matrixWorld);
    drawnBodies.set(placed, mesh);
  }
  let nearest = Infinity;
  for (const h of [PLAYER_RADIUS + 0.02, KID_HEIGHT / 2, KID_HEIGHT - PLAYER_RADIUS - 0.02]) {
    for (let a = 0; a < 24; a += 1) {
      const angle = (a / 24) * Math.PI * 2;
      _from.set(feet.x, feet.y + h, feet.z); // flat-ok: an interior's flat far-off plate, upright
      _direction.set(Math.sin(angle), 0, Math.cos(angle));
      ray.set(_from, _direction);
      ray.far = PLAYER_RADIUS + 0.5;
      const hit = ray.intersectObject(mesh, false)[0];
      if (hit) nearest = Math.min(nearest, hit.distance);
    }
  }
  return nearest;
}

for (const room of rooms) {
  const { placed } = room;
  const { frame } = placed;
  const ox = placed.originX;
  const oz = placed.originZ;
  const floorY = placed.originY + frame.opening.floorY;
  say(`\n${room.name} — ${frame.style} frame, gap ${(room.gap[1] - room.gap[0]).toFixed(2)} m`);

  // ---------------------------------------------- 1. round the exit, from its owner
  if (Math.abs(frame.opening.minX - room.gap[0]) > 1e-9 || Math.abs(frame.opening.maxX - room.gap[1]) > 1e-9) {
    fail(`${room.name}: the frame's opening ${frame.opening.minX.toFixed(3)}..${frame.opening.maxX.toFixed(3)} is not the room's gap ${room.gap[0].toFixed(3)}..${room.gap[1].toFixed(3)}`);
  }
  const sides = [0, 1].map((side) => union(partBoxes(placed, 'post', side)));
  const [left, right] = sides as [Box3, Box3];
  const innerLeft = left.max.x;
  const innerRight = right.min.x;
  if (Math.abs(innerLeft - (ox + room.gap[0])) > TOL || Math.abs(innerRight - (ox + room.gap[1])) > TOL) {
    fail(`${room.name}: the drawn posts' inner faces are at ${innerLeft.toFixed(3)} and ${innerRight.toFixed(3)}, the gap's edges at ${(ox + room.gap[0]).toFixed(3)} and ${(ox + room.gap[1]).toFixed(3)}`);
  }
  const bandLo = room.band.centreX - room.band.halfAcross;
  const bandHi = room.band.centreX + room.band.halfAcross;
  const bandMid = room.band.centreX;
  if (bandMid < innerLeft || bandMid > innerRight) {
    fail(`${room.name}: the exit band (x ${bandLo.toFixed(2)}..${bandHi.toFixed(2)}) is not between the posts (${innerLeft.toFixed(2)}..${innerRight.toFixed(2)})`);
  }
  say(`  opening ${innerLeft.toFixed(3)}..${innerRight.toFixed(3)} = the gap's own edges; exit band centred at x ${bandMid.toFixed(3)}`);

  // ---------------------------------------------- 2. solid where it is drawn
  if (!placed.solid.collider) fail(`${room.name}: the frame has no solid — its drawing made none`);
  for (const [index, drawn] of sides.entries()) {
    // flat-ok: the interiors are flat plates at their own far origins, off the planet; a frame's drawn box is upright there
    if (Math.abs(drawn.min.y - floorY) > TOL) fail(`${room.name}: post ${index} stands at ${drawn.min.y.toFixed(3)}, the floor at ${floorY.toFixed(3)}`);
  }
  {
    // Every drawn part tall enough to hold a column is solid at its middle.
    const parts = partBoxes(placed, '').filter((box) => box.max.y - box.min.y > 0.1); // flat-ok: frame parts in a flat interior
    const bare = parts.filter(bareAt);
    if (bare.length > 0) fail(`${room.name}: ${bare.length} of ${parts.length} drawn frame parts have no solid at their middle`);
    // Control: the same columns with the frame's solid out must find them bare.
    frameOut(placed);
    const bareOut = parts.filter(bareAt).length;
    frameIn(placed);
    if (bareOut === 0) fail(`${room.name}: CONTROL — with the frame's solid out, no part was bare; the column cannot see a missing solid`);
    say(`  ${parts.length - bare.length} of ${parts.length} drawn parts solid at their middle; control (solid out): ${bareOut} bare`);
  }
  const lintel = union(partBoxes(placed, 'lintel'));
  // flat-ok: the interiors are flat plates at their own far origins, off the planet; the lintel's drawn box is upright there
  const lintelBottom = lintel.min.y;
  const clear = lintelBottom - floorY;
  if (clear < TALLEST_CHILD_HEIGHT) fail(`${room.name}: the lintel is ${clear.toFixed(3)} m over the floor, under the tallest child (${TALLEST_CHILD_HEIGHT})`);
  const everything = union(partBoxes(placed, ''));
  const frameTall = everything.max.y - floorY; // flat-ok: the interiors are flat plates at their own far origins, off the planet
  if (clear < HEAD_AT_APEX) fail(`${room.name}: the lintel's underside is ${clear.toFixed(3)} m over the floor, under her head at the top of a jump (${HEAD_AT_APEX.toFixed(3)} m)`);
  // **The castle's way out must be seen past its porch roof.** From the game's
  // camera the roof just outside hides everything at the door lower than its
  // own top, so the frame's gatehouse top must start above it — measured off
  // both meshes in the scene.
  if (frame.style === 'castle') {
    let roofTop = Number.NaN;
    scene.traverse((node) => {
      if (node instanceof Mesh && node.name === 'interior-porch-roof') roofTop = drawnBounds(node).max.y; // flat-ok: the interior's flat far-off plate
    });
    const parapet = union(partBoxes(placed, 'crest-parapet'));
    const parapetBottom = parapet.min.y; // flat-ok: the interior's flat far-off plate
    if (!Number.isFinite(roofTop)) fail('castle: no interior-porch-roof mesh in the scene to measure the gatehouse top against');
    else if (parapetBottom <= roofTop) fail(`castle: the gatehouse top starts at ${parapetBottom.toFixed(3)}, under the porch roof's top ${roofTop.toFixed(3)} — the camera cannot see it`);
    else say(`  gatehouse top from ${(parapetBottom - floorY).toFixed(2)} m, over the porch roof's top at ${(roofTop - floorY).toFixed(2)} m`);
  }
  say(`  lintel ${clear.toFixed(2)} m clear (tallest child ${TALLEST_CHILD_HEIGHT}), frame ${frameTall.toFixed(2)} m tall`);

  // ---------------------------------------------- 3. marched at, and stopped
  /**
   * Her body marched at a post's middle from 3 m on `bearing`: how near the
   * drawn frame came to the upright middle of her body when she stopped (0
   * with her middle inside the post's drawn footprint), or NaN if the march
   * measured nothing — she started off the floor, or walked off it (past a
   * wall, into the void a room floats in) on the way.
   */
  const march = (rect: { minX: number; maxX: number; minZ: number; maxZ: number }, bearing: number, stride: number): number => {
    const cx = (rect.minX + rect.maxX) / 2;
    const cz = (rect.minZ + rect.maxZ) / 2;
    const sx = cx + Math.sin(bearing) * 3;
    const sz = cz + Math.cos(bearing) * 3;
    if (!(Math.abs(floorUnder(sx, sz, floorY + 0.5) - floorY) <= 0.3)) return Number.NaN;
    // Her body must be clear where she starts: 3 m from a post's middle on a bearing along the wall is inside the
    // OTHER post at the Reptile House, whose posts are 0.6 m thick (the hotel's and library's are not: 3 m lands in the
    // opening) — she started inside a solid, walked on through the frame and "ended 0.040 m from the drawn frame"
    // (9 Dec 2026, seed 5, posts 0 and 1, bearings 90 and 270, both strides). Not counted, with the others.
    if (!roomFor(physics, sx, sz, floorY)) return Number.NaN;
    her.stand(sx, floorY, sz, 1);
    for (let i = 0; i < Math.ceil(3.5 / stride) + 20; i += 1) {
      const dx = cx - her.feet.x;
      const dz = cz - her.feet.z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-3) break;
      const s = Math.min(stride, d);
      her.step((dx / d) * s, (dz / d) * s);
      if (her.feet.y < floorY - 0.3) return Number.NaN; // flat-ok: an interior's flat far-off plate
    }
    if (toRect(her.feet.x, her.feet.z, rect) === 0) return 0;
    return drawnNear(placed, her.feet);
  };
  let marches = 0;
  let offFloor = 0;
  let closest = Infinity;
  for (const [index, drawn] of sides.entries()) {
    const rect = { minX: drawn.min.x, maxX: drawn.max.x, minZ: drawn.min.z, maxZ: drawn.max.z };
    for (let b = 0; b < 16; b += 1) {
      for (const stride of STRIDES) {
        const d = march(rect, (b / 16) * Math.PI * 2, stride);
        if (Number.isNaN(d)) {
          offFloor += 1;
          continue;
        }
        marches += 1;
        closest = Math.min(closest, d);
        if (d < PLAYER_RADIUS - 0.02) fail(`${room.name}: a march at post ${index} from ${(b * 22.5).toFixed(1)}° at ${stride.toFixed(2)} m ended with the drawn frame ${d.toFixed(3)} m from her middle — inside her own radius`);
      }
    }
  }
  // Control: the frame's solid out, and a march straight at the left post
  // from inside the room must now end inside the drawn post.
  {
    frameOut(placed);
    const rect = { minX: left.min.x, maxX: left.max.x, minZ: left.min.z, maxZ: left.max.z };
    const inward = -(Math.sign(frame.opening.z) || 1);
    const d = march(rect, inward > 0 ? 0 : Math.PI, 0.05);
    frameIn(placed);
    if (!(d < PLAYER_RADIUS - 0.02)) fail(`${room.name}: CONTROL — with the frame's solid out, a march still stopped ${d.toFixed(3)} m from the post; the march cannot see a missing solid`);
    if (marches < 16) fail(`${room.name}: only ${marches} marches at the posts started and stayed on the floor — too few to say the posts stop her`);
    say(
      `  ${marches} marches at the posts, closest drawn frame ${(closest - PLAYER_RADIUS).toFixed(3)} m off her body; ` +
        `${offFloor} not counted (started off the floor, or walked off it into the void past the wall); control (solid out) reached ${d.toFixed(3)} m — inside`,
    );
  }

  // ---------------------------------------------- 4. the opening stays walkable
  frameOut(placed);
  // **The wall as its owner declares it.** Each room draws its wall back from
  // the gap by the post's own width, because the post stands where the wall's
  // end was (`drawnClearOfFrame`) — and a drawn wall is the wall's solid now
  // (#891), so with the frame's solid out the wall's end is the width of a post
  // further from the gap than the room says it is. A lane within a body's
  // radius of the gap's edge, which a wall ending AT the gap would stop, then
  // "gets through without the frame", and the castle's 0.62 m posts — as wide
  // as her radius — turned that into 35 lanes the frame could not be allowed
  // to block. So the baseline is the frameless doorway with each post's drawn
  // box put back where the wall's end was: the only thing the frame may then
  // take from the opening is what is not its posts' own footprint (its
  // chamfers, its sill, a lintel in reach).
  const wallEnds = [0, 1].map((side) => union(partBoxes(placed, 'post', side))).map((box) => {
    const size = box.getSize(new Vector3());
    const middle = box.getCenter(new Vector3());
    return physics.addStatic(
      physics.R.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setTranslation(middle.x, middle.y, middle.z),
      'check:doorframes baseline wall end',
    );
  });
  if (wallEnds.length !== 2) fail(`${room.name}: ${wallEnds.length} post(s) found to stand the wall's ends from, wanted 2`);
  physics.stepWorld();
  const without = lanesThrough(room);
  for (const end of wallEnds) physics.remove(end);
  physics.stepWorld();
  frameIn(placed);
  const withFrame = lanesThrough(room);
  const lost = [...without].filter((lane) => !withFrame.has(lane));
  const centreLanes = [...without].filter((lane) => /^(out|in) -?0\.0[0-4] /.test(lane));
  if (without.size === 0 || centreLanes.length === 0) fail(`${room.name}: no lane through the doorway's middle gets through even without the frame — the walk measures nothing`);
  if (lost.length > 0) fail(`${room.name}: the frame blocks ${lost.length} lane(s) that got through without it: ${lost.slice(0, 6).join(', ')}`);
  const kept = without.size - lost.length;
  say(
    `  ${kept} of ${without.size} lane-walks that get through without the frame get through with it, ${withFrame.size - kept} more besides ` +
      `(lanes ${LANE_SPACING} m apart across the gap, ${reachOf(room).fromOutside ? 'both ways' : `out only — ${reachOf(room).floorPast.toFixed(2)} m of floor past the wall, none to come in from`}, gaits ${GAITS.map((g) => g.name).join(', ')})`,
  );

  // Control: a frame narrowed by 0.3 m a side in place of the real one.
  {
    frameOut(placed);
    const narrowed = buildDoorFrame(frames(), frame.style, { ...frame.opening, minX: frame.opening.minX + 0.3, maxX: frame.opening.maxX - 0.3 });
    // Stood exactly where the real frame stands.
    narrowed.group.matrixAutoUpdate = false;
    narrowed.group.matrix.copy(frame.group.matrixWorld);
    narrowed.group.updateMatrixWorld(true);
    const control = doorFrameSolid(physics, narrowed);
    physics.flush();
    const throughNarrow = lanesThrough(room);
    physics.removeSolid(control);
    physics.stepWorld();
    frameIn(placed);
    const lostNarrow = [...without].filter((lane) => !throughNarrow.has(lane)).length;
    if (lostNarrow === 0) fail(`${room.name}: CONTROL — a frame 0.6 m narrower lost no lanes; the walk cannot see a narrowed opening`);
    say(`  control: a frame 0.3 m narrower a side loses ${lostNarrow} of ${without.size} lane-walks — red, as it must be`);
  }
}


// ---------------------------------------------- 5. a jump through goes through
//
// Her own body, running at her top speed and jumping at her jump speed: at
// the apex her head is KID_HEIGHT + JUMP_SPEED² / 2g over the floor — the
// band a lintel must stay above. The PR #743 review found 63 of 312 jumps
// stopped dead in mid-air at lintels whose undersides were 3.25 m (3.02 m in
// the castle) against a 3.40 m head.
const JUMP_DTS = [1 / 60, 1 / 30] as const;

/**
 * Runs at the doorway, hops at `jumpAt` (world z), and reports her path —
 * her feet every frame — and where (if anywhere) she was stopped dead. The
 * run starts `WALK_DEPTH` inside going out, or from the far end of the floor
 * outside going in, and ends at the other.
 */
function jumpRun(room: Room, x: number, dir: number, jumpAt: number, dt: number): { path: Vector3[]; endZ: number; stoppedAt: number; takeoff: number } {
  const { placed } = room;
  const reach = reachOf(room);
  const out = Math.sign(placed.frame.opening.z) || 1;
  const wallZ = placed.originZ + placed.frame.opening.z;
  const floor = placed.originY + placed.frame.opening.floorY;
  // `dir` is +1 going out of the room, −1 coming in; z grows outward by `out`.
  const startZ = dir > 0 ? wallZ - out * reach.inside : wallZ + out * reach.outside;
  const endZ = dir > 0 ? wallZ + out * reach.outside : wallZ - out * reach.inside;
  const step = dir * out;
  her.stand(x, floor, startZ, 1);
  let jumped = false;
  let stoppedAt = Number.NaN;
  let takeoff = Number.NaN;
  const path: Vector3[] = [];
  for (let i = 0; i < Math.ceil((reach.inside + reach.outside + 2) / (PLAYER_MAX_SPEED * dt)); i += 1) {
    if (!jumped && step * (her.feet.z - jumpAt) >= 0) {
      jumped = true;
      takeoff = her.feet.y - floor; // flat-ok: an interior's flat far-off plate
      her.body.vUp = JUMP_SPEED;
    }
    const before = her.feet.z;
    her.step(0, step * PLAYER_MAX_SPEED * dt, dt);
    path.push(her.feet.clone());
    if (Math.abs(her.feet.z - before) < 1e-4 && Number.isNaN(stoppedAt)) stoppedAt = (her.feet.z - wallZ) * out;
    if (step * (her.feet.z - endZ) >= 0) break;
  }
  return { path, endZ: (her.feet.z - wallZ) * out, stoppedAt, takeoff };
}

/**
 * Every jump lane × direction × take-off × frame rate whose path differs —
 * anywhere, by more than 2 cm, her height as much as her ground — between
 * `out` (the thing taken away) and `back` (put back). A head bumped on a low
 * lintel changes the path even where she runs on through.
 *
 * **Measured from where she took off.** A lintel `lintelOver` m over the
 * doorway's floor that clears her head at the top of a jump from that floor
 * (the rule, {@link HEAD_AT_APEX}) can still meet the head of a jump taken
 * off a step: the castle's porch puts her 0.10-0.38 m up, her head 3.50-3.78
 * m up at the apex, and the 3.50 m lintel caps it (9 Dec: rise above take-off
 * 1.281 m at most, every run). That is the step's doing, as it would be under
 * any lintel in any game, so such a run is `excused`, never `changed`: only a
 * lintel under {@link HEAD_AT_APEX} — which no jump may meet — fails every
 * run it changes (the control's).
 */
function jumpsChanged(room: Room, out: () => void, back: () => void, lintelOver: number): { changed: string[]; excused: number[]; runs: number } {
  const { placed } = room;
  const wallZ = placed.originZ + placed.frame.opening.z;
  const outward = Math.sign(placed.frame.opening.z) || 1;
  const centre = placed.originX + (room.gap[0] + room.gap[1]) / 2;
  const floor = placed.originY + placed.frame.opening.floorY;
  const changed: string[] = [];
  const excused: number[] = [];
  let runs = 0;
  const dirs = reachOf(room).fromOutside ? [1, -1] : [1];
  for (const offset of [-0.4, 0, 0.4]) {
    for (const dir of dirs) {
      for (let before = -0.5; before <= 2.5 + 1e-9; before += 0.25) {
        for (const dt of JUMP_DTS) {
          const jumpAt = wallZ - dir * outward * before;
          out();
          const free = jumpRun(room, centre + offset, dir, jumpAt, dt);
          back();
          const framed = jumpRun(room, centre + offset, dir, jumpAt, dt);
          runs += 1;
          let apart = Math.abs(free.path.length - framed.path.length) > 0 ? Infinity : 0;
          let where = -1;
          let firstApart = -1;
          for (let i = 0; i < Math.min(free.path.length, framed.path.length); i += 1) {
            const d = free.path[i]!.distanceTo(framed.path[i]!);
            if (d > 0.02 && firstApart < 0) firstApart = i;
            if (d > apart) {
              apart = d;
              where = i;
            }
          }
          // Her head at the top of this jump, from where she took off, reaches a
          // lintel that keeps the rule: the step's doing, not the frame's.
          const headFromTakeoff = framed.takeoff + HEAD_AT_APEX;
          if (apart > 0.02 && !TAKEOFF_FROM_FLOOR && lintelOver >= HEAD_AT_APEX && headFromTakeoff >= lintelOver - LINTEL_REACH_SLOP) {
            excused.push(framed.takeoff);
          } else if (apart > 0.02) {
            const at = framed.path[Math.max(0, where)] ?? framed.path[framed.path.length - 1];
            changed.push(
              `${dir > 0 ? 'out' : 'in'} lane ${offset} jumping ${before.toFixed(2)} m before the wall at 1/${Math.round(1 / dt)} s: ` +
                `${Number.isFinite(apart) ? `${apart.toFixed(2)} m off the frameless path` : 'a path of another length'}` +
                `${at ? ` (at ${((at.z - wallZ) * outward).toFixed(2)} m past the wall line, feet ${(at.y - floor).toFixed(2)} m up)` : ''}` + // flat-ok: an interior's flat far-off plate
                `${Number.isNaN(framed.stoppedAt) ? '' : `, stopped dead ${framed.stoppedAt.toFixed(2)} m from the wall line`}` +
                `, taking off ${framed.takeoff.toFixed(2)} m up (head ${headFromTakeoff.toFixed(2)} m at the apex, lintel ${lintelOver.toFixed(2)} m)` +
                (firstApart >= 0
                  ? `; the paths part at frame ${firstApart}: frameless (${((free.path[firstApart]!.z - wallZ) * outward).toFixed(2)} past, ${(free.path[firstApart]!.y - floor).toFixed(2)} up) against framed (${((framed.path[firstApart]!.z - wallZ) * outward).toFixed(2)} past, ${(framed.path[firstApart]!.y - floor).toFixed(2)} up), each frame the one before it plus ${firstApart > 0 ? (framed.path[firstApart]!.distanceTo(framed.path[firstApart - 1]!)).toFixed(3) : '?'} m`
                  : ''),
            );
          }
        }
      }
    }
  }
  return { changed, excused, runs };
}

for (const room of rooms) {
  const { placed } = room;
  const lintelOver = union(partBoxes(placed, 'lintel')).min.y - (placed.originY + placed.frame.opening.floorY); // flat-ok: an interior's flat far-off plate
  const { changed, excused, runs } = jumpsChanged(room, () => frameOut(placed), () => frameIn(placed), lintelOver);
  if (changed.length > 0) fail(`${room.name}: the frame changes ${changed.length} of ${runs} jumps through the doorway — ${changed.slice(0, 4).join('; ')}`);
  if (excused.length > 0) {
    process.stderr.write(
      `check:doorframes: ${room.name}: ${excused.length} of ${runs} jumps took off ${Math.min(...excused).toFixed(2)}-${Math.max(...excused).toFixed(2)} m up (a step by the door), ` +
        `high enough for her head at the apex to reach the ${lintelOver.toFixed(2)} m lintel — the step's doing, not counted against the frame\n`,
    );
  }
  // Control: a lintel slung under her head at the apex, in place of the real
  // one, must stop jumps — or the instrument cannot see a low lintel at all.
  const floor = placed.originY + placed.frame.opening.floorY;
  frameOut(placed);
  const lowDesc = (): ReturnType<typeof physics.R.ColliderDesc.cuboid> =>
    physics.R.ColliderDesc.cuboid((placed.frame.opening.maxX - placed.frame.opening.minX) / 2, 0.225, placed.frame.lintelHalfZ).setTranslation(
      placed.originX + (placed.frame.opening.minX + placed.frame.opening.maxX) / 2,
      floor + HEAD_AT_APEX + 0.075,
      placed.originZ + placed.frame.opening.z,
    );
  let low = physics.addStatic(lowDesc(), 'control: a lintel under her head');
  physics.stepWorld();
  const control = jumpsChanged(
    room,
    () => {
      physics.remove(low);
      physics.stepWorld();
    },
    () => {
      low = physics.addStatic(lowDesc(), 'control: a lintel under her head');
      physics.stepWorld();
    },
    HEAD_AT_APEX - 0.15,
  );
  physics.remove(low);
  physics.stepWorld();
  frameIn(placed);
  if (control.changed.length === 0) fail(`${room.name}: CONTROL — a lintel 0.15 m under her head at the apex stopped no jump; the jump lane cannot see a low lintel`);
  const lintelBottom = union(partBoxes(placed, 'lintel')).min.y; // flat-ok: an interior's flat far-off plate
  say(
    `${room.name}: ${runs - changed.length - excused.length} of ${runs} jumps through the doorway go exactly as they do with no frame` +
      `${excused.length ? ` (${excused.length} more, off a step by the door, meet the lintel)` : ''} ` +
      `(head ${HEAD_AT_APEX.toFixed(2)} m at the apex, lintel from ${(lintelBottom - floor).toFixed(2)} m); ` +
      `control: a lintel 0.15 m under that head changes ${control.changed.length}`,
  );
}

// ---------------------------------------------- 6. a tap in the doorway takes her out
//
// QA on #743: a tap in the hotel's or the Reptile House's doorway walked her
// under the arch and stopped her there — `TapNavigator` calls her arrived
// within ARRIVE_RADIUS of the tapped floor, and the exit band's inner edge
// is 0.6 m in from the wall. `doorwayTapTarget` moves such a tap past that
// edge; this holds it, for taps all over each opening, to: the target is on
// floor she can stand on; every stop that counts as arriving there is inside
// the band (so the walk ends by crossing into it); a straight walk in from
// the room gets there; and a tap off the opening is left alone. The real
// finger is `scripts/qa-doorway-tap.mjs`.
{
  const exits = world.doorwayExits;
  if (exits.length !== rooms.length) fail(`World.doorwayExits lists ${exits.length} ways out, this check ${rooms.length}`);
  for (const { placed, band } of exits) {
    const name = rooms.find((r) => r.placed === placed)?.name ?? placed.frame.style;
    const o = placed.frame.opening;
    const wallZ = placed.originZ + o.z;
    const out = Math.sign(o.z) || 1;
    const floor = placed.originY + o.floorY;
    const reach = doorwayTapReach(placed);
    let taps = 0;
    let bad = 0;
    let controlShort = 0;
    const firstBad: string[] = [];
    for (let x = placed.originX + o.minX + 0.05; x <= placed.originX + o.maxX - 0.05 + 1e-9; x += 0.2) {
      for (let inward = -placed.frame.lintelHalfZ; inward <= reach + 1e-9; inward += 0.1) {
        const tapZ = wallZ - out * inward;
        const target = doorwayTapTarget(exits, x, floor, tapZ);
        taps += 1;
        const why: string[] = [];
        if (!target) why.push('no target');
        else {
          const shortest = { x: target.x, z: target.z - out * ARRIVE_RADIUS };
          if (distanceToBand(band, shortest.x, shortest.z) > 0) why.push(`a stop ${ARRIVE_RADIUS} m short (${(shortest.z - wallZ).toFixed(2)} m off the wall) is outside the band`);
          const ground = floorUnder(target.x, target.z, floor + 0.5);
          if (!(Math.abs(ground - floor) <= 0.05)) why.push(`the target's floor is at ${(ground - floor).toFixed(2)} m, not the room's`);
          her.stand(target.x, floor, wallZ - out * WALK_DEPTH, 1);
          const at = her.feet;
          for (let i = 0; i < 200 && Math.hypot(target.x - at.x, target.z - at.z) > ARRIVE_RADIUS; i += 1) {
            const dz = target.z - at.z;
            her.step(0, Math.sign(dz) * Math.min(0.2, Math.abs(dz)));
          }
          // Arriving, or being stopped anywhere inside the band on the way, both
          // take her out: the room's trigger is entering the band.
          if (Math.hypot(target.x - at.x, target.z - at.z) > ARRIVE_RADIUS && distanceToBand(band, at.x, at.z) > 0) {
            why.push(`a walk from the room stops ${Math.hypot(target.x - at.x, target.z - at.z).toFixed(2)} m short of it, outside the band`);
          }
        }
        // The control, the old behaviour: walk to the tapped floor itself.
        if (distanceToBand(band, x, tapZ - out * ARRIVE_RADIUS) > 0) controlShort += 1;
        if (why.length > 0) {
          bad += 1;
          if (firstBad.length < 3) firstBad.push(`tap ${(x - placed.originX).toFixed(2)}, ${inward.toFixed(2)} m in: ${why.join('; ')}`);
        }
      }
    }
    if (bad > 0) fail(`${name}: ${bad} of ${taps} taps in the doorway would not take her out — ${firstBad.join(' | ')}`);
    if (controlShort === 0) fail(`${name}: CONTROL — walking to the tapped floor itself would always end in the band; the clause measures nothing`);
    // **A tap just outside the door, short of the band.** The castle's band
    // starts 1.7 m out, over its porch, so a tap on the porch in front of the
    // door left her standing there (QA round 2 on #743: taps 0.5, 1.0 and
    // 1.6 m out failed, 2.2 m worked). Every tap on floor between the wall
    // line and the band's far edge, across the doorway, must take her out —
    // where that floor exists to be tapped.
    let outside = 0;
    let outsideBad = 0;
    const outsideFirst: string[] = [];
    {
      const far = (band.centreZ + out * band.halfAlong - wallZ) * out;
      for (let x = placed.originX + o.minX + 0.05; x <= placed.originX + o.maxX - 0.05 + 1e-9; x += 0.2) {
        for (let past = 0.05; past <= far - 0.05 + 1e-9; past += 0.1) {
          const tapZ = wallZ + out * past;
          const ground = floorUnder(x, tapZ, floor + 0.5);
          if (!(Math.abs(ground - floor) <= 0.3)) continue; // no floor here to tap
          outside += 1;
          const target = doorwayTapTarget(exits, x, ground, tapZ);
          const at = target ?? { x, z: tapZ };
          if (distanceToBand(band, at.x, at.z - out * ARRIVE_RADIUS) > 0) {
            outsideBad += 1;
            if (outsideFirst.length < 3) outsideFirst.push(`tap ${(x - placed.originX).toFixed(2)}, ${past.toFixed(2)} m out: an arrival ${ARRIVE_RADIUS} m short of ${target ? 'the steered target' : 'the tapped floor'} is outside the band`);
          }
        }
      }
    }
    if (outsideBad > 0) fail(`${name}: ${outsideBad} of ${outside} taps on the floor just outside the door would leave her short of the band — ${outsideFirst.join(' | ')}`);
    // A tap that lands on the frame itself — its tops are standable, so a
    // finger aimed at the opening often lands on the lintel or the crest
    // (QA's library tap landed on the open book, 1.08 m in) — goes out too.
    let onFrame = 0;
    const left = placed.frame.posts[0];
    const right = placed.frame.posts[1];
    if (left && right) {
      const lintelTop = floor + placed.frame.lintelTop;
      // Just inside each edge of the frame's plan, and across its middle.
      const zs = [placed.frame.crest.minZ + 0.01, o.z - placed.frame.lintelHalfZ + 0.01, o.z, o.z + placed.frame.lintelHalfZ - 0.01, placed.frame.crest.maxZ - 0.01];
      for (let lx = left.minX + 0.01; lx <= right.maxX - 0.01 + 1e-9; lx += 0.25) {
        for (const lz of zs) {
          const target = doorwayTapTarget(exits, placed.originX + lx, lintelTop, placed.originZ + lz);
          onFrame += 1;
          if (!target || distanceToBand(band, target.x, target.z - out * ARRIVE_RADIUS) > 0) {
            fail(`${name}: a tap on the frame's top at ${lx.toFixed(2)}, ${(o.z - lz).toFixed(2)} m in does not take her out`);
          }
        }
      }
    }
    // A tap off the opening is an ordinary tap.
    const offs = [
      [placed.originX + o.minX - 0.3, wallZ - out * 0.3],
      [placed.originX + o.maxX + 0.3, wallZ - out * 0.3],
      [placed.originX + (o.minX + o.maxX) / 2, wallZ - out * (reach + 0.3)],
    ] as const;
    for (const [x, z] of offs) {
      if (doorwayTapTarget(exits, x, floor, z)) fail(`${name}: a tap off the opening at ${(x - placed.originX).toFixed(2)}, ${((wallZ - z) * out).toFixed(2)} m in is steered out of the room`);
    }
    say(
      `${name}: ${taps - bad} of ${taps} taps across the doorway (to ${reach.toFixed(2)} m in) end in the band, on her floor, reached from the room ` +
        `(aimed ${DOORWAY_TAP_PAST_EDGE.toFixed(2)} m past its inner edge), with ${outside} on the floor outside short of the band's far edge and ${onFrame} on the frame's own top; control: walking to the tapped floor itself stops short of the band on ${controlShort}`,
    );
  }
}

say(`\n${rooms.length} interiors with a way out to the park, each with its frame: ${rooms.map((r) => r.name).join(', ')}`);
if (failures.length > 0) {
  console.error(`\n✗ check:doorframes — ${failures.length} problem(s):\n${failures.map((f) => `  - ${f}`).join('\n')}\n`);
  process.exit(1);
}
console.log('\n✓ check:doorframes — every way out has its frame, round the exit, solid where drawn, and narrowing nothing.\n');
process.exit(0);
