import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type MeshToonMaterial } from 'three';
import type { Physics, Solid } from '../../physics/Physics';
import { segmentsMinusGaps, cornerClosedSpans } from '../wallRuns';
import { PALETTE } from '../../core/palette';
import { solid, toonMaterial } from '../../art/style/materials';
import { libraryBookcaseSize } from '../../art/models/libraryAssets';
import { createLibraryDen, createLibraryDenLantern, type LibraryDenHandle } from '../../art/models/libraryDenAssets';
import { LIBRARY_DEN_PLAN, type LibraryDenNiche, type LibraryDenPlan } from '../../art/models/libraryDenKit';
import { SHELF_LAMP_SOLID, shelfLampGeometry } from '../../art/models/shelfLamp';
import { SHELF_LAMP_LENGTH } from '../../art/models/shelfLampPlan';
import { bakedBodyMaterial } from '../../art/style/bake';
import { buildDoorFrame, doorFrameSolid, drawnClearOfFrame, type DoorFrame, type DoorFrameKit } from '../../art/models/doorFrames';
import { shelveDenNiches } from './furnish';
import { LIBRARY_INTERIOR_LIFT } from './lighting';
import type { LibraryProps } from './props';
import { libraryDenGap, libraryDoorGap } from './shell';
import {
  DEN_NORTH_PAST_DOOR,
  LIBRARY_DEN_DEPTH,
  LIBRARY_DEN_DOOR_HALF,
  LIBRARY_DEN_INNER,
  LIBRARY_HALF_X,
  LIBRARY_HALF_Z,
  LIBRARY_OLDER_DOOR_HALF,
  LIBRARY_OLDER_DOOR_Z,
  LIBRARY_OLDER_LIFT,
  LIBRARY_SCONCE_HEIGHT,
  LIBRARY_SECRET_BOOKCASE,
  LIBRARY_WALL_HALF,
  LIBRARY_WALL_HEIGHT,
  type LocalPoint,
} from './layout';

/**
 * **The reading room's shell and the secret den's** — the floor, the four
 * walls with the front doorway and the den's, and the Artist's den behind the
 * west wall, every one of them solid as it is built.
 *
 * Split out of `shell.ts` (which keeps the building in the park, its frame,
 * its colliders and the bands of every doorway) so it can be part of the
 * reading room's lazy chunk (`room.ts`, `world/interiors.ts`'s `LIBRARY_ROOM`):
 * the den's kit is drawn only in here, and nothing in here is built until she
 * first goes in. Every collider is registered as its piece is built, and the
 * door holds its iris shut until all of them are (`SpaceManager.changeToFurnished`).
 * Every solid is the drawing itself (#891, `Physics.solid`).
 */


/**
 * How far the reading room's floor slab runs on past each wall's centre line:
 * the wall's whole thickness, so the doorway's threshold has floor under it
 * and the slab's edge is the wall's outer face. The den's floor (#719) abuts
 * that edge, so the two slabs meet at a line and share no face.
 */
const FLOOR_APRON = LIBRARY_WALL_HALF * 2;
/** The floor slab's thickness, its top on the floor. */
const FLOOR_THICKNESS = 0.5;

/** The reading room's own paint, for anything built of the same stuff — the secret den (#719). */
export interface ReadingRoomFabric {
  /** The floor's boards. */
  readonly floor: MeshToonMaterial;
  /** The walls' green — the north, south and east walls' own material (never the west wall's, which fades). */
  readonly wall: MeshToonMaterial;
}

/** What {@link buildReadingRoomShell} built. */
export interface ReadingRoomShell {
  /** The doorway frame round the way out, in the room's own metres (`doorFrames.ts`). */
  readonly exitFrame: DoorFrame;
  /** Its colliders, world metres. */
  readonly exitFrameSolid: Solid;
  /** Every room wall's solid, as drawn, in the order they were built — the west wall's two spans either side of the den's doorway among them. */
  readonly walls: readonly Solid[];
  /** The floor's solid, as drawn: one slab, a wall's thickness past every wall's centre line. */
  readonly floor: Solid;
  /**
   * **The west wall, as one group**: its two spans either side of the den's
   * doorway, and — once the den is built ({@link buildLibraryDenShell}) — the
   * Artist's lintel over the doorway (#719). One group with one material of
   * its own ({@link westMaterial}), so it can fade while she is in the den
   * (plan Step 12) without fading the north wall.
   */
  readonly westWall: Group;
  /** The west wall's material: the walls' green, cloned, so fading it fades nothing else. */
  readonly westMaterial: MeshToonMaterial;
  readonly fabric: ReadingRoomFabric;
  /**
   * **The east wall, as one group in a paint of its own** (the older readers'
   * room's): hidden while she is in the reading room, so the camera can look
   * in, and shown while she is in the older readers' room behind it.
   */
  readonly eastWall: Group;
  readonly eastMaterial: MeshToonMaterial;
}

/**
 * The reading room's floor and walls, in `root` (which stands at the room's
 * origin), each solid as it is drawn (#891).
 *
 * **The west wall has a doorway into the secret den** (#719,
 * {@link libraryDenGap}), so it is two spans; the lintel over the gap is the
 * Artist's, drawn and made solid with the rest of the den
 * ({@link buildLibraryDenShell}), and hung in this wall's group. The secret
 * shelf fills the doorway shut (`secretShelf.ts`), so the den beyond is a
 * sealed pocket until the shelf swings.
 *
 * Returns the solids and the west wall's group, for a check to open one
 * deliberately and for the west wall's fade.
 */
export function buildReadingRoomShell(root: Group, physics: Physics, frames: DoorFrameKit): ReadingRoomShell {

  // The floor: warm boards under the dim light, one slab with a little apron
  // past the walls so the doorway's threshold has floor under it.
  const floorMaterial = roomMaterial(PALETTE.wood);
  const floor = solid(
    new Mesh(new BoxGeometry(LIBRARY_HALF_X * 2 + FLOOR_APRON * 2, FLOOR_THICKNESS, LIBRARY_HALF_Z * 2 + FLOOR_APRON * 2), floorMaterial),
  );
  floor.position.set(0, -FLOOR_THICKNESS / 2, 0);
  floor.name = 'library.floor';
  root.add(floor);
  const floorSolid = physics.solid(floor, 'mesh', 'library floor');

  // The walls: the classic reading-room green. The west wall's spans (and the
  // den's lintel, hung here when the den is built) are one group in a material
  // of their own, so they can fade together while she is in the den behind them.
  const sides = [
    { side: 'north', x1: -LIBRARY_HALF_X, z1: -LIBRARY_HALF_Z, x2: LIBRARY_HALF_X, z2: -LIBRARY_HALF_Z, hidden: false },
    { side: 'south', x1: -LIBRARY_HALF_X, z1: LIBRARY_HALF_Z, x2: LIBRARY_HALF_X, z2: LIBRARY_HALF_Z, hidden: true },
    { side: 'west', x1: -LIBRARY_HALF_X, z1: -LIBRARY_HALF_Z, x2: -LIBRARY_HALF_X, z2: LIBRARY_HALF_Z, hidden: false },
    { side: 'east', x1: LIBRARY_HALF_X, z1: -LIBRARY_HALF_Z, x2: LIBRARY_HALF_X, z2: LIBRARY_HALF_Z, hidden: true },
  ] as const;
  const material = roomMaterial(PALETTE.buildingTrimDeep);
  const westMaterial = material.clone();
  const westWall = new Group();
  westWall.name = 'library.westWall';
  root.add(westWall);
  const eastMaterial = toonMaterial(PALETTE.spookyPurpleLight, { emissive: PALETTE.spookyPurpleLight, emissiveIntensity: LIBRARY_OLDER_LIFT });
  const eastWall = new Group();
  eastWall.name = 'library.eastWall';
  eastWall.visible = false;
  root.add(eastWall);
  const olderGap = [LIBRARY_OLDER_DOOR_Z - LIBRARY_OLDER_DOOR_HALF, LIBRARY_OLDER_DOOR_Z + LIBRARY_OLDER_DOOR_HALF] as const;
  const denGap = libraryDenGap();
  const walls: Solid[] = [];
  for (const { side, x1, z1, x2, z2, hidden } of sides) {
    const along = side === 'north' || side === 'south' ? 'x' : 'z';
    const from = along === 'x' ? x1 : z1;
    const to = along === 'x' ? x2 : z2;
    const gaps: (readonly [number, number])[] = side === 'south' ? [libraryDoorGap()] : side === 'west' ? [denGap] : side === 'east' ? [olderGap] : [];
    const spans = segmentsMinusGaps(from, to, gaps);
    // North and south take the corners; east and west stop short of them by
    // the wall's depth, so no two boxes share a corner column (the reptile
    // hall's rule, which `check:coplanar` taught it).
    const cornered =
      along === 'x'
        ? cornerClosedSpans(spans, from, to, LIBRARY_WALL_HALF)
        : spans.map(([a, b]): [number, number] => [a <= from + 1e-6 ? a + LIBRARY_WALL_HALF : a, b >= to - 1e-6 ? b - LIBRARY_WALL_HALF : b]);
    // The south wall is drawn back from the way out by the doorway frame's
    // posts, which stand where its ends were (`doorFrames.ts`).
    const drawn = side === 'south' ? drawnClearOfFrame(cornered, libraryDoorGap(), 'library') : side === 'east' ? drawnClearOfFrame(cornered, olderGap, 'library') : cornered;
    const west = side === 'west';
    const east = side === 'east';
    for (const [index, [a, b]] of spans.entries()) {
      if (b - a < 0.05) continue;
      const [drawnA, drawnB] = drawn[index] ?? [a, b];
      const length = drawnB - drawnA;
      const mid = (drawnA + drawnB) / 2;
      const box = solid(
        new Mesh(
          along === 'x'
            ? new BoxGeometry(length, LIBRARY_WALL_HEIGHT, LIBRARY_WALL_HALF * 2)
            : new BoxGeometry(LIBRARY_WALL_HALF * 2, LIBRARY_WALL_HEIGHT, length),
          west ? westMaterial : east ? eastMaterial : material,
        ),
      );
      box.name = `library.wall.${side}`;
      box.position.set(along === 'x' ? mid : x1, LIBRARY_WALL_HEIGHT / 2, along === 'x' ? z1 : mid);
      // Hidden, not shortened: its solid is the same either way.
      // The east wall's is its group's: the older readers' room shows it.
      if (hidden && !east) box.visible = false;
      (west ? westWall : east ? eastWall : root).add(box);
      // Solid as drawn (#891), hidden or not; the doorway's posts are the
      // frame's (`doorFrames.ts`), drawn where the south wall's ends were.
      walls.push(physics.solid(box, 'box', `library room wall (${side})`));
    }
  }

  // **The way out's doorway frame** (Jim, 11 Nov 2026): a frame of books
  // round the south gap, so the exit in the hidden wall can be seen.
  const [doorMin, doorMax] = libraryDoorGap();
  const exitFrame = buildDoorFrame(frames, 'library', { minX: doorMin, maxX: doorMax, z: LIBRARY_HALF_Z, floorY: 0 });
  root.add(exitFrame.group);
  const exitFrameSolid = doorFrameSolid(physics, exitFrame);
  // The bookcases' own lamp along its top as well, shining on the floor she first walks in on (`shelfLamps.ts`).
  const lamp = new Mesh(shelfLampGeometry(), bakedBodyMaterial());
  lamp.name = 'library.exitLamp';
  lamp.position.set((doorMin + doorMax) / 2, exitFrame.lintelTop, LIBRARY_HALF_Z - exitFrame.lintelHalfZ);
  lamp.rotation.y = Math.PI; // flat-ok: room-local yaw in the library's own flat space, off the sphere
  root.add(lamp);
  physics.solid(lamp, SHELF_LAMP_SOLID, 'the lamp over the way out');
  return { walls, floor: floorSolid, westWall, westMaterial, eastWall, eastMaterial, exitFrame, exitFrameSolid, fabric: { floor: floorMaterial, wall: material } };
}

// ---------------------------------------------------------------------------
// The secret den (#719): the Artist's kit, held to the layout, made solid
// ---------------------------------------------------------------------------

/** How far a drawn den figure may stand off the layout's before the build refuses it: the art contract's 5 mm. */
const DEN_DRAWN_TOLERANCE = 0.005;

/**
 * **Where the drawn den stands in the reading room** (#719): the Artist's kit
 * (`libraryDen.glb`, measured once as `LIBRARY_DEN_PLAN`) with its origin —
 * the middle of the doorway, on the west wall's centre line, at the bottom of
 * its floor slab — at the doorway's middle, `floorTop` under the room's floor,
 * and turned to the secret shelf's own facing, so the kit's +Z runs out
 * through the doorway into the room.
 */
export interface LibraryDenPlacement {
  /** The kit's root, room-local. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Its turn: `Player.facing` degrees (the secret shelf's), and as `rotation.y`. */
  readonly facing: number;
  readonly yaw: number;
  /** A point of the kit's own plan (asset x, z), room-local. */
  toRoom(ax: number, az: number): LocalPoint;
}

/**
 * **The drawn den's placement, held to the layout as it loads** (#719). The
 * layout owns where the den is — `LIBRARY_DEN_INNER`, the one rectangle
 * `libraryDenContains` asks and every body below is laid out from — and the
 * Artist's kit owns what is drawn there, built from those same figures. This
 * reads every drawn figure back into the room (the doorway, the three inner
 * faces, the walls' thickness and height, the lintel's band, the floor slab's
 * edges) and throws, naming each one, unless the two agree within 5 mm: a
 * wall a child walks up to is never drawn off the body that stops her, and
 * neither number is taken on the other's word.
 */
export function libraryDenPlacement(plan: LibraryDenPlan = LIBRARY_DEN_PLAN): LibraryDenPlacement {
  const facing = LIBRARY_SECRET_BOOKCASE.facing;
  const yaw = (facing * Math.PI) / 180;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const x = -LIBRARY_HALF_X;
  const z = LIBRARY_SECRET_BOOKCASE.at.z;
  const toRoom = (ax: number, az: number): LocalPoint => ({ x: x + ax * cos + az * sin, z: z - ax * sin + az * cos });
  const inner = LIBRARY_DEN_INNER;
  const [gapNorth, gapSouth] = libraryDenGap();
  const floorA = toRoom(plan.floor.minX, plan.floor.minZ);
  const floorB = toRoom(plan.floor.maxX, plan.floor.maxZ);
  const figures: readonly (readonly [what: string, drawn: number, laidOut: number])[] = [
    ["the walls' half-thickness", plan.wallHalf, LIBRARY_WALL_HALF],
    ["the walls' height", plan.wallHeight, LIBRARY_WALL_HEIGHT],
    ["the doorway's half-width", plan.doorHalf, LIBRARY_DEN_DOOR_HALF],
    ["the doorway's north edge, z", toRoom(plan.doorHalf, 0).z, gapNorth],
    ["the doorway's south edge, z", toRoom(-plan.doorHalf, 0).z, gapSouth],
    ["the far (west) wall's inner face, x", toRoom(0, plan.farInnerZ).x, inner.west],
    ["the north wall's inner face, z", toRoom(plan.northInnerX, 0).z, inner.north],
    ["the south wall's inner face, z", toRoom(plan.southInnerX, 0).z, inner.south],
    ["the den's depth", plan.depth, LIBRARY_DEN_DEPTH],
    ['its run north past the doorway', plan.northPastDoor, DEN_NORTH_PAST_DOOR],
    ["the lintel's underside over the floor (the shut shelf's top)", plan.lintelBase, libraryBookcaseSize(LIBRARY_SECRET_BOOKCASE.kind).height],
    ["the lintel's top over the floor (the wall's)", plan.lintelTop, LIBRARY_WALL_HEIGHT],
    ["the floor slab's west edge, x", Math.min(floorA.x, floorB.x), inner.west - 2 * LIBRARY_WALL_HALF],
    ["the floor slab's east edge, x (on the room floor's apron edge)", Math.max(floorA.x, floorB.x), -LIBRARY_HALF_X - FLOOR_APRON],
    ["the floor slab's north edge, z", Math.min(floorA.z, floorB.z), inner.north - 2 * LIBRARY_WALL_HALF],
    ["the floor slab's south edge, z", Math.max(floorA.z, floorB.z), inner.south + 2 * LIBRARY_WALL_HALF],
  ];
  const off = figures.filter(([, drawn, laidOut]) => !(Math.abs(drawn - laidOut) <= DEN_DRAWN_TOLERANCE));
  if (off.length > 0) {
    throw new Error(
      `Library: the drawn den (libraryDen.glb) is not where layout.ts lays it out, so its walls would stand off the bodies that stop her:\n` +
        off.map(([what, drawn, laidOut]) => `  - ${what}: drawn ${drawn.toFixed(3)}, laid out ${laidOut.toFixed(3)}`).join('\n'),
    );
  }
  return { x, y: -plan.floorTop, z, facing, yaw, toRoom };
}

/**
 * **Where the den's two lanterns hang** (#719), in the kit's own frame: on the
 * far (west) wall over the pier between its first two niches, and on the north
 * wall over the pier between its last two — one glow over each run of books,
 * clear of every star and the moon — turned out of their wall as its niches
 * are. Their bottoms hang at the reading room's sconce height,
 * `LIBRARY_SCONCE_HEIGHT`, out of every reach a child has, a jumping head
 * included — the sconces' own reason for being drawn and lit with no body —
 * and like the sconces they light nothing: the room's eight pools are spent.
 */
export function libraryDenLanternSpots(plan: LibraryDenPlan = LIBRARY_DEN_PLAN): readonly { readonly x: number; readonly y: number; readonly z: number; readonly facing: number }[] {
  const west = plan.niches.filter((niche) => niche.wall === 'west');
  const north = plan.niches.filter((niche) => niche.wall === 'north');
  const along = (niche: LibraryDenNiche): number => (niche.wall === 'west' ? niche.centre.x : niche.centre.z);
  /** The middle of the pier between two niches on one wall: between their nearer reveals. */
  const pier = (a: LibraryDenNiche, b: LibraryDenNiche): number => {
    const step = Math.sign(along(b) - along(a));
    return (along(a) + step * a.innerHalf + along(b) - step * b.innerHalf) / 2;
  };
  const [w0, w1] = west;
  const [n1, n2] = north.slice(-2);
  if (!w0 || !w1 || !n1 || !n2) throw new Error(`Library: the den kit has ${west.length} west and ${north.length} north niche(s); its lanterns hang over a pier between two on each`);
  const y = plan.floorTop + LIBRARY_SCONCE_HEIGHT;
  return [
    { x: pier(w0, w1), y, z: w0.centre.z, facing: w0.facing },
    { x: n1.centre.x, y, z: pier(n1, n2), facing: n1.facing },
  ];
}

/** Where one of the den's bookcase lamps hangs: the middle of its wall's face, turned out of it, `half` its glass's half length, `y` its case's top over the floor. */
export interface DenLamp {
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  readonly half: number;
  readonly y: number;
}

/** The den's lamps: how far over their niches they hang, and how far out as a share of a room case's. */
const DEN_LAMP_UP = 0.25;
const DEN_LAMP_OUT = 0.5;

/** What {@link buildLibraryDenShell} built. */
export interface LibraryDenShell {
  /**
   * **The Artist's den, drawn** (`createLibraryDen`): its floor slab, its three
   * walls with their book niches (the south one hidden: the camera's near
   * side, the room's rule), the niches' boards and backs, the stars and the
   * moon — every node but the lintel, which hangs in the west wall's group.
   */
  readonly model: LibraryDenHandle;
  /** The den's three walls' solids, as drawn — west, north, south — named `den wall (west|north|south)` in `LibraryProps.solids`. */
  readonly walls: readonly [west: Solid, north: Solid, south: Solid];
  /**
   * **The lintel's solid**, as drawn: over the doorway from the shut shelf's
   * top to the wall's own top — so a flier high enough to clear the shut
   * shelf meets it, and a walker and a jump pass under it.
   */
  readonly lintel: Solid;
  /** The den's floor, as drawn. */
  readonly floor: Solid;
  /** The books on the niches' boards, one `InstancedMesh` in the kit's frame (`furnish.ts`'s `shelveDenNiches`). */
  readonly books: InstancedMesh;
  /** The two lanterns, each `library.denLantern` ({@link libraryDenLanternSpots}). */
  readonly lanterns: readonly Group[];
  /** The lamp along the top of each of its bookcases, room-local: `shelfLamps.ts` lights the den with them. */
  readonly lamps: readonly DenLamp[];
  /** Each lantern's solid, as drawn: hung out of a walker's and a jumper's reach, so only a jet-pack flier meets one. */
  readonly lanternSolids: readonly Solid[];
}

/**
 * **The secret den** (#719): a walled pocket of the reading room behind its
 * west wall — not a space of its own, so no iris, no boundary and no save
 * plumbing (plan Decision 20) — **drawn from the Artist's Blender kit**
 * (`libraryDen.glb`), in `denRoot`, which stands at the room's origin.
 *
 * - **What is drawn** is `createLibraryDen`'s, in the room's own paint (its
 *   floor the room floor's boards, its walls the room's green), placed by
 *   {@link libraryDenPlacement}, which throws unless every drawn figure is the
 *   layout's within 5 mm. Its book niches are filled from a seed of their own
 *   (`shelveDenNiches`), and two lanterns glow over them. The south wall is
 *   the camera's near side, so it is hidden, not shortened. **The lintel**
 *   over the doorway is the kit's too, moved into the west wall's group
 *   (`attach` keeps where it stands): it is part of that wall, painted in its
 *   cloned material so it fades with it, and seen from the room while the den
 *   itself is hidden.
 * - **What is solid** is what is drawn (#891): the den's floor slab, which
 *   meets the room floor's apron at the doorway; its three walls, each its
 *   own drawn box (the niches cut in it filled — bookshelves, not somewhere
 *   to stand), removable by name (`den wall (west|north|south)`), their
 *   footprints held clear of every stand spot through `LibraryProps`; the
 *   lintel over the doorway; and the two lanterns. The niches' boards, backs
 *   and books are inside a wall; the stars and the moon are a relief within
 *   a line's width of one, 25 mm proud, over every reach.
 *
 * Its east side is the reading room's west wall, with the doorway in it.
 */
export function buildLibraryDenShell(denRoot: Group, props: LibraryProps, room: ReadingRoomShell): LibraryDenShell {
  const place = libraryDenPlacement();
  const plan = LIBRARY_DEN_PLAN;

  // What is drawn: the Artist's den, in the room's own paint.
  const model = createLibraryDen({ floor: room.fabric.floor, wall: room.fabric.wall, lintel: room.westMaterial });
  model.root.position.set(place.x, place.y, place.z);
  model.root.rotation.y = place.yaw; // flat-ok: room-local yaw in the library's own flat space at (-600, -600), off the sphere
  denRoot.add(model.root);
  // Hidden, not shortened: its body is the same either way.
  model.walls.south.visible = false;
  // The lintel is the west wall's: shown with the room while the den is
  // hidden, and faded with the wall's spans while she is in the den.
  room.westWall.attach(model.lintel);
  const books = shelveDenNiches(plan.niches, plan.floorTop);
  model.root.add(books);
  const lanterns = libraryDenLanternSpots(plan).map((spot) => {
    const lantern = createLibraryDenLantern().root;
    lantern.position.set(spot.x, spot.y, spot.z);
    lantern.rotation.y = (spot.facing * Math.PI) / 180; // flat-ok: the lantern turned out of its wall, in the den kit's own frame
    model.root.add(lantern);
    return lantern;
  });

  // Each wall's footprint held clear of every stand spot, from the layout
  // the drawn den was just held to: the west one through both corners, the
  // north and south from it to the room's west wall's centre line.
  const t = LIBRARY_WALL_HALF;
  const inner = LIBRARY_DEN_INNER;
  const westX = inner.west - t;
  const northZ = inner.north - t;
  const southZ = inner.south + t;
  const roomWallX = -LIBRARY_HALF_X;
  props.wall('den wall (west)', { x: westX, z: northZ }, { x: westX, z: southZ }, t, LIBRARY_WALL_HEIGHT);
  props.wall('den wall (north)', { x: westX, z: northZ }, { x: roomWallX, z: northZ }, t, LIBRARY_WALL_HEIGHT);
  props.wall('den wall (south)', { x: westX, z: southZ }, { x: roomWallX, z: southZ }, t, LIBRARY_WALL_HEIGHT);
  // Solid as drawn (#891): the den's floor, its three walls (the niches cut
  // in them filled — bookshelves, not somewhere to stand), the lintel over the
  // doorway and the two lanterns. The niches' boards, books, stars and moon
  // are inside a wall or a relief on one.
  const floor = props.drawn('library den floor', model.floor, 'mesh');
  const west = props.drawn('den wall (west)', model.walls.west, 'box');
  const north = props.drawn('den wall (north)', model.walls.north, 'box');
  const south = props.drawn('den wall (south)', model.walls.south, 'box');
  const lintel = props.drawn('library lintel', model.lintel, 'box');
  const lanternSolids = lanterns.map((lantern) => props.drawn('library den lantern', lantern, 'box'));
  // A lamp along the top of every one of its bookcases, all one draw. On the
  // wall over the niche, and closer to it than a room case's lamp: out over
  // the dragon's corner it stopped a jump short and stood her on the dragon.
  const spots = plan.niches.map((niche) => {
    const top = plan.floorTop + niche.shelfTops.at(-1)! + niche.shelfClear.at(-1)! + DEN_LAMP_UP;
    const long = Math.min(1, (niche.length + 0.1) / SHELF_LAMP_LENGTH);
    const yaw = (niche.facing * Math.PI) / 180;
    return { niche, top, long, matrix: new Matrix4().compose(new Vector3(niche.centre.x, top, niche.centre.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(long, 1, DEN_LAMP_OUT)) }; // flat-ok: turned out of its wall, in the den kit's own frame
  });
  const shelfLamps = new InstancedMesh(shelfLampGeometry(), bakedBodyMaterial(), spots.length);
  shelfLamps.name = 'library.den.shelfLamps';
  spots.forEach(({ matrix }, i) => shelfLamps.setMatrixAt(i, matrix));
  shelfLamps.instanceMatrix.needsUpdate = true;
  shelfLamps.computeBoundingSphere();
  model.root.add(shelfLamps);
  props.drawnInstanceParts(spots.map((_, i) => `den bookcase lamp ${i + 1}`), shelfLamps, [shelfLampGeometry()], SHELF_LAMP_SOLID);
  const lamps = spots.map(({ niche, top, long }): DenLamp => {
    const at = place.toRoom(niche.centre.x, niche.centre.z);
    return { x: at.x, z: at.z, facing: niche.facing + (place.yaw * 180) / Math.PI, half: (long * SHELF_LAMP_LENGTH) / 2, y: top - plan.floorTop };
  });
  return { model, walls: [west, north, south], lintel, floor, books, lanterns, lanternSolids, lamps };
}

/**
 * The reading room's own fabric — floor and walls: toon-shaded like every
 * interior, with the room's own small lift (`lighting.ts`'s
 * `LIBRARY_INTERIOR_LIFT`) so the lamps, not the paint, light it.
 */
function roomMaterial(colour: number) {
  return toonMaterial(colour, { emissive: colour, emissiveIntensity: LIBRARY_INTERIOR_LIFT });
}

