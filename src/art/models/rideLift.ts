import { Box3, BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, Sphere, SphereGeometry, Vector3, type BufferGeometry, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { bakeModel, bakedBodyMaterial, bakedOutlineMaterial } from '../style/bake';
import { addOutline, markShared, solid, toonMaterial } from '../style/materials';
import {
  RIDE_LIFT_BURY,
  RIDE_LIFT_CAR_HALF_DEPTH,
  RIDE_LIFT_CAR_HALF_WIDTH,
  RIDE_LIFT_CAR_HEIGHT,
  RIDE_LIFT_CAR_SLAB,
  RIDE_LIFT_FINIAL_RADIUS,
  RIDE_LIFT_FINIAL_RISE,
  RIDE_LIFT_HEADROOM,
  RIDE_LIFT_ROOF,
  RIDE_LIFT_DOOR_HALF_WIDTH,
  RIDE_LIFT_DOOR_HEIGHT,
  RIDE_LIFT_HALF_DEPTH,
  RIDE_LIFT_HALF_WIDTH,
} from '../../world/lift/rideLiftDimensions';

/**
 * **A ride's lift, drawn** — a glass shaft on four cream posts with a pink
 * roof, a car you can see climbing inside it, and a pair of sliding blue doors
 * at each stop. Built from primitives: it is architecture, a box with a box
 * going up and down inside it, and nothing about it has a face.
 *
 * Everything is in the lift's own frame (`world/lift/rideLiftDimensions.ts`):
 * origin in the shaft's middle on the bottom stop's floor, `+Z` out of the top
 * door, `−Z` out of the bottom one.
 *
 * **No two faces share a plane** (ART_DIRECTION §7, `check:coplanar`): every
 * part is set off from the ones it touches by a few centimetres — the posts
 * stand on the plinth rather than in it, the jambs stand inside the posts'
 * outer faces, the leaves inside the jambs — and the numbers below say how.
 *
 * **Drawn in seven draws, not sixty.** Its parts are built one by one and
 * then baked (`style/bake.ts`): the shaft's frame and its roof ball into one body and its ink,
 * its panes into one sheet of glass, the car into one more body and ink, and
 * its four door leaves are one instanced leaf and its ink. Each part drawn
 * alone, three lifts cost the park 100 draw calls a frame and the Rail Race
 * 213 (`check:render-budget`, seed 5) — over both ceilings.
 */

/** The posts' square section. */
const POST = 0.18;
/** The glass's thickness. */
const GLASS = 0.04;
/** The jambs', lintels' and sill band's thickness, and how far in from the shaft's face they stand. */
const FRAME = 0.06;
const FRAME_IN = 0.02;
/** The leaves' thickness, and how far inside the jambs they slide. */
const LEAF = 0.04;
const LEAF_IN = 0.09;
/**
 * Where the posts and glass stand on the plinth: its top, under the bottom
 * stop's floor by more than the car's floor slab and its ink — at -0.14 the
 * car's outline hung 6 mm over it, a 5.5 m² seam (`check:coplanar`).
 */
const PLINTH_TOP = -0.2;
const CAR_SLAB = RIDE_LIFT_CAR_SLAB;
/** How far the car's pillars run into its floor and its ceiling, so neither their ends nor their ink lie in a slab's face. */
const PILLAR_SINK = 0.06;
/**
 * The gap between a stop's two leaves when shut: side by side, never
 * overlapping in one plane, and wide enough that one leaf's ink is clear of the
 * other's end (at 2 cm it stood 8 mm off it).
 */
const LEAF_GAP = 0.04;
/** How far in from the car's slab edges its pillars stand, so a pillar's face and ink are clear of the slabs'. */
const PILLAR_IN = 0.03;
const ROOF = RIDE_LIFT_ROOF;

// Faint: she is seen through two panes of it (in front of the car and behind),
// and at 0.32 the shaft read as a white box with nobody in it (first headless look).
const glassMaterial = markShared(toonMaterial(PALETTE.glassTint, { transparent: true, opacity: 0.14 }));
const frameMaterial = markShared(toonMaterial(PALETTE.buildingWall));
const roofMaterial = markShared(toonMaterial(PALETTE.markerPink));
const finialMaterial = markShared(toonMaterial(PALETTE.markerLemon));
const leafMaterial = markShared(toonMaterial(PALETTE.markerSky));
const carFloorMaterial = markShared(toonMaterial(PALETTE.wood));
const carMaterial = markShared(toonMaterial(PALETTE.woodLight));
const bakedBody = markShared(bakedBodyMaterial());
const bakedInk = markShared(bakedOutlineMaterial());

/** Parts built one by one under `parts`, drawn as one body and its ink (`style/bake.ts`): two draws, however many parts. */
function baked(parts: Group, name: string): Mesh {
  const { body, outline } = bakeModel(parts);
  const mesh = solid(new Mesh(body, bakedBody));
  mesh.name = name;
  if (outline) {
    const ink = new Mesh(outline, bakedInk);
    ink.castShadow = false;
    ink.receiveShadow = false;
    ink.renderOrder = -1;
    mesh.add(ink);
  }
  return mesh;
}

/** Panes built one by one, drawn as one sheet of glass. */
function glassOf(panes: readonly Mesh[]): Mesh {
  const geometry = mergeGeometries(
    panes.map((pane) => {
      pane.updateMatrix();
      return pane.geometry.clone().applyMatrix4(pane.matrix);
    }),
    false,
  );
  if (!geometry) throw new Error('rideLift: its panes would not merge');
  geometry.computeBoundingSphere();
  const mesh = solid(new Mesh(geometry, glassMaterial));
  mesh.castShadow = false;
  mesh.name = 'ride-lift-glass';
  return mesh;
}

/** A box from `x0..x1`, `y0..y1`, `z0..z1`; `underside: false` leaves its bottom face out (see {@link withoutUnderside}). */
function box(
  material: MeshToonMaterial,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  outline = 0.012,
  underside = true,
): Mesh {
  const shape = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  const geometry: BufferGeometry = underside ? shape : withoutUnderside(shape);
  const mesh = solid(new Mesh(geometry, material));
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  if (outline > 0) addOutline(mesh, outline);
  return mesh;
}

/**
 * **A box with no bottom face, for a part that stands on something.** The
 * doors' jambs stand on the floor of their stop — the path's own paving at the
 * bottom stop, the cream band under the sill at the top — so their undersides
 * (and their ink's, 12 mm under) are never seen, and at the bottom stop the
 * path's kerb ran in that plane: `check:coplanar`'s `path-kerb |
 * ride-lift-shaft` (20 December 2026, seed 5 restart 0 on the 198 m planet: the
 * exit lift's jamb's ink 0.5 mm off the kerb's top). `ART_DIRECTION.md` §7:
 * delete the hidden face, never offset a surface. The solid is the box round
 * the drawn frame (`RideLiftModel.solids`), which the vertices still bound.
 * `BoxGeometry`'s fourth group (material 3) is its `-y` face.
 */
function withoutUnderside(geometry: BoxGeometry): BufferGeometry {
  const index = geometry.getIndex();
  const bottom = geometry.groups.find((group) => group.materialIndex === 3);
  if (!index || !bottom) throw new Error('rideLift: expected an indexed box with a -y group');
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 1) {
    if (i >= bottom.start && i < bottom.start + bottom.count) continue;
    kept.push(index.getX(i));
  }
  geometry.setIndex(kept);
  geometry.clearGroups();
  return geometry;
}

/** A pane of glass: no outline, which on a see-through pane reads as a heavy wire frame. */
function pane(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Mesh {
  const mesh = box(glassMaterial, x0, x1, y0, y1, z0, z1, 0);
  mesh.castShadow = false;
  return mesh;
}

/** One stop's sliding doors: two leaves, shut in the middle, each sliding behind its own jamb. */
export interface RideLiftDoors {
  /** 0 shut, 1 wide open — `lift/phases.ts`'s `liftDoorOpenness`. */
  setOpen(open01: number): void;
}

/** The lift, built, in its own frame. */
export interface RideLiftModel {
  readonly root: Group;
  /** The shaft as drawn: its frame (plinth, posts, jambs, roof and its ball), and its glass. */
  readonly shaft: readonly Mesh[];
  /**
   * **What is solid, in the frame of `shaft[0]`** (`Physics.solidPart`): the
   * box round the frame and glass, and the lemon ball on the roof, which is
   * baked into the frame to save its draws but is its own solid. Inside the
   * frame's box it topped the box out at the ball's crown, 0.38 m over the
   * roof, and over the roof's middle the drawn top was the ball's shoulder
   * 0.11-0.14 m under the box's (`check:collider-fit`, seeds 9 and 13).
   */
  readonly solids: { readonly box: BufferGeometry; readonly ball: BufferGeometry };
  /** The car, its origin on its own floor: `position.y` is the floor's height in the shaft. */
  readonly car: Group;
  /** The doors at the bottom stop and at the top one. */
  readonly doors: readonly [RideLiftDoors, RideLiftDoors];
  /** The top of the shaft's posts, over the bottom stop's floor. */
  readonly top: number;
}

/**
 * **The lift for a rise of `rise` metres**: from the bottom stop's floor
 * (y 0) to the top stop's (y `rise`).
 */
export function createRideLift(rise: number): RideLiftModel {
  const root = new Group();
  root.name = 'ride-lift';
  // Built part by part, then baked (see the header): the frame, and the glass.
  const frame = new Group();
  const panes: Mesh[] = [];
  const add = (mesh: Mesh): Mesh => {
    if (mesh.material === glassMaterial) panes.push(mesh);
    else frame.add(mesh);
    return mesh;
  };
  const hw = RIDE_LIFT_HALF_WIDTH;
  const hd = RIDE_LIFT_HALF_DEPTH;
  const door = RIDE_LIFT_DOOR_HALF_WIDTH;
  const top = rise + RIDE_LIFT_CAR_HEIGHT + CAR_SLAB + RIDE_LIFT_HEADROOM;

  // The plinth first: the lift's solid is the box round the shaft in its frame.
  add(box(frameMaterial, -hw - 0.04, hw + 0.04, -RIDE_LIFT_BURY, PLINTH_TOP, -hd - 0.04, hd + 0.04, 0.016));
  // Four posts, standing on it.
  const px = hw - POST / 2;
  const pz = hd - POST / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(box(frameMaterial, sx * px - POST / 2, sx * px + POST / 2, PLINTH_TOP, top, sz * pz - POST / 2, sz * pz + POST / 2, 0.015));
    }
  }
  // The two sides with no door: glass, post to post, between the posts' faces.
  const sideX = hw - 0.06;
  for (const sx of [-1, 1]) {
    add(pane(sx * sideX - GLASS / 2, sx * sideX + GLASS / 2, PLINTH_TOP, top, -pz, pz));
  }
  // The two faces with a door: jambs and a lintel round the doorway, glass
  // everywhere else — and, on the top face, a cream band under the sill.
  const faceZ = hd - FRAME_IN - FRAME / 2;
  const jambX1 = px - POST / 2 + 0.04;
  const face = (sz: number, sill: number): void => {
    const z0 = sz * faceZ - FRAME / 2;
    const z1 = sz * faceZ + FRAME / 2;
    for (const sx of [-1, 1]) {
      const a = sx * door;
      const b = sx * jambX1;
      add(box(frameMaterial, Math.min(a, b), Math.max(a, b), sill, sill + RIDE_LIFT_DOOR_HEIGHT, z0, z1, undefined, false));
    }
    add(box(frameMaterial, -jambX1, jambX1, sill + RIDE_LIFT_DOOR_HEIGHT, sill + RIDE_LIFT_DOOR_HEIGHT + 0.3, z0, z1));
    const g0 = sz * faceZ - GLASS / 2 + sz * 0.005;
    const g1 = g0 + GLASS;
    add(pane(-jambX1, jambX1, sill + RIDE_LIFT_DOOR_HEIGHT + 0.3, top, Math.min(g0, g1), Math.max(g0, g1)));
    if (sill > 0) {
      // Under the top door: the band its sill stands on, and glass down to the plinth.
      add(box(frameMaterial, -jambX1, jambX1, sill - 0.3, sill, z0, z1));
      add(pane(-jambX1, jambX1, PLINTH_TOP, sill - 0.3, Math.min(g0, g1), Math.max(g0, g1)));
    }
  };
  face(-1, 0);
  face(1, rise);
  // The roof, and a lemon ball on it, as on every newel of the stations.
  add(box(roofMaterial, -hw - 0.08, hw + 0.08, top, top + ROOF, -hd - 0.08, hd + 0.08, 0.02));
  // The solid's box: round the frame and the glass as drawn (their bodies, not their ink), before the ball goes on.
  const bounds = new Box3();
  const each = new Box3();
  for (const part of [...frame.children, ...panes]) {
    if (!(part instanceof Mesh)) continue;
    part.updateMatrixWorld();
    part.geometry.computeBoundingBox();
    bounds.union(each.copy(part.geometry.boundingBox!).applyMatrix4(part.matrixWorld));
  }
  const size = bounds.getSize(new Vector3());
  const middle = bounds.getCenter(new Vector3());
  const boxPart = new BoxGeometry(size.x, size.y, size.z).translate(middle.x, middle.y, middle.z);
  const ballY = top + ROOF + RIDE_LIFT_FINIAL_RISE;
  const finial = solid(new Mesh(new SphereGeometry(RIDE_LIFT_FINIAL_RADIUS, 16, 10), finialMaterial));
  finial.position.set(0, ballY, 0);
  addOutline(finial, 0.014);
  frame.add(finial);
  const ballPart = new SphereGeometry(RIDE_LIFT_FINIAL_RADIUS, 16, 10).translate(0, ballY, 0);
  const shaft = [baked(frame, 'ride-lift-shaft'), glassOf(panes)];
  root.add(...shaft);

  // The doors: two leaves at each stop, sliding inside the jambs. **All four
  // drawn as one instanced leaf and its ink**: each leaf drawn alone cost two
  // draws, eight a lift — over half the lift's draws, and the park's ceiling
  // (`check:render-budget`, seed 5: 443 against 437 with them so).
  const leafZ = hd - FRAME_IN - FRAME - LEAF_IN + LEAF / 2;
  // Each leaf runs from the gap in the middle to a couple of centimetres behind its jamb.
  const leafHalf = (door - LEAF_GAP / 2 + 0.02) / 2;
  const leafTall = RIDE_LIFT_DOOR_HEIGHT - 0.02;
  const leafParts = new Group();
  leafParts.add(box(leafMaterial, -leafHalf, leafHalf, -leafTall / 2, leafTall / 2, -LEAF / 2, LEAF / 2, 0.012));
  const leafBaked = bakeModel(leafParts);
  const leaves = solid(new InstancedMesh(leafBaked.body, bakedBody, 4));
  leaves.name = 'ride-lift-leaves';
  // No shadow of their own: they stand in the shaft's doorways, and its shadow is the lift's.
  leaves.castShadow = false;
  const leafInk = leafBaked.outline ? new InstancedMesh(leafBaked.outline, bakedInk, 4) : null;
  if (leafInk) {
    leafInk.name = 'ride-lift-leaves-ink';
    leafInk.castShadow = false;
    leafInk.receiveShadow = false;
    leafInk.renderOrder = -1;
  }
  // Culled as the shaft is: a sphere round everything the leaves can reach, open or shut.
  const reach = new Sphere(new Vector3(0, (rise + RIDE_LIFT_DOOR_HEIGHT) / 2, 0), Math.hypot(hw + 0.5, (rise + RIDE_LIFT_DOOR_HEIGHT) / 2 + 0.5, hd + 0.5));
  for (const mesh of leafInk ? [leaves, leafInk] : [leaves]) {
    mesh.boundingSphere = reach.clone();
    root.add(mesh);
  }
  const placed = new Matrix4();
  const doorsAt = (stop: 0 | 1, sz: number, sill: number): RideLiftDoors => {
    const set = (open01: number): void => {
      const open = Math.min(1, Math.max(0, open01));
      for (const [i, sx] of [-1, 1].entries()) {
        placed.makeTranslation(sx * (leafHalf + LEAF_GAP / 2 + open * (2 * leafHalf - 0.02)), sill + 0.01 + leafTall / 2, sz * leafZ);
        leaves.setMatrixAt(stop * 2 + i, placed);
        leafInk?.setMatrixAt(stop * 2 + i, placed);
      }
      leaves.instanceMatrix.needsUpdate = true;
      if (leafInk) leafInk.instanceMatrix.needsUpdate = true;
    };
    set(0);
    return { setOpen: set };
  };
  const doors: [RideLiftDoors, RideLiftDoors] = [doorsAt(0, -1, 0), doorsAt(1, 1, rise)];

  // The car: a floor, a ceiling, four pillars and a handrail each side, open
  // at both ends — no glass of its own, so the shaft's is the only pane
  // between her and the park.
  const car = new Group();
  car.name = 'ride-lift-car';
  car.userData['drivenBy'] = 'ride lift';
  const carParts = new Group();
  const cw = RIDE_LIFT_CAR_HALF_WIDTH;
  const cd = RIDE_LIFT_CAR_HALF_DEPTH;
  carParts.add(box(carFloorMaterial, -cw, cw, -CAR_SLAB, 0, -cd, cd, 0.014));
  carParts.add(box(carMaterial, -cw, cw, RIDE_LIFT_CAR_HEIGHT, RIDE_LIFT_CAR_HEIGHT + CAR_SLAB, -cd, cd, 0.014));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pxc = cw - PILLAR_IN - 0.04;
      const pzc = cd - PILLAR_IN - 0.04;
      carParts.add(box(carMaterial, sx * pxc - 0.04, sx * pxc + 0.04, -PILLAR_SINK, RIDE_LIFT_CAR_HEIGHT + PILLAR_SINK, sz * pzc - 0.04, sz * pzc + 0.04, 0.01));
    }
    carParts.add(box(frameMaterial, sx * (cw - 0.12) - 0.025, sx * (cw - 0.12) + 0.025, 0.92, 0.97, -cd + 0.1, cd - 0.1, 0.008));
  }
  car.add(baked(carParts, 'ride-lift-car-body'));
  root.add(car);

  return { root, shaft, solids: { box: boxPart, ball: ballPart }, car, doors, top };
}
