import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Group,
  Material,
  Mesh,
  type MeshToonMaterial,
  Object3D,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { ART } from '../../art/style/artPalette';
import { PALETTE } from '../../core/palette';
import { createFacePatch, type FacePatch } from '../../art/style/faces';
import { toonMaterial, GLOW } from '../../art/style/materials';
import { RAIL_HEIGHT } from './trackDimensions';
import { CAR_FLOOR_Y, CARRIAGE_BODY_HALF_WIDTH, LOCO_BODY_TOP_Y, SEAT_Y } from './trainDimensions';

/**
 * Puffing Percy and her three open carriages.
 *
 * Built to the asset contract in ARCHITECTURE.md: a `Group` with its origin on
 * the ground — the top of the *sleepers*, not the rail head — facing +Z, in
 * metres. `ParkTrain` sets `rotation.y` from the route tangent, so +Z has to be
 * the way she is going.
 *
 * She is a friendly little engine with a painted face, and she is nobody in
 * particular: round face, big eyes low on a domed smokebox, a lamp for a nose.
 * The proportions come from ART_DIRECTION.md's rules for a toy — chunky
 * cylinders, no small parts, everything either the palette's colours or a tint
 * of them.
 */

// The vertical dimensions live in their own leaf module — see
// `trainDimensions.ts` for why (issue #226: three floats that callers should be
// able to read without loading this file's whole module graph). Re-exported so
// every existing importer of `trainModel.ts` keeps working unchanged.
export { CAR_FLOOR_Y, LOCO_BODY_TOP_Y, SEAT_Y } from './trainDimensions';

/** Half the track gauge — where the wheels sit either side of the centre line. */
const WHEEL_OFFSET = 0.55;
/** A hub cap's length, from its tyre's middle outwards (the tyre is 0.12 wide). */
const HUB_LENGTH = 0.09;

export const LOCO_LENGTH = 3.8;
export const CARRIAGE_LENGTH = 2.6;

/** Gap between one car's end and the next one's. */
export const CAR_GAP = 0.42;

// One owner: `trainDimensions.ts`'s `CARRIAGE_BODY_HALF_WIDTH`, so a prop
// placer checking real clearance against the train's body reads the same
// number this geometry is actually built from.
const BODY_HALF_WIDTH = CARRIAGE_BODY_HALF_WIDTH;

/** Bright and different enough that a child can say which one they want. */
export const CARRIAGE_COLOURS = [
  PALETTE.markerLemon,
  PALETTE.markerMint,
  PALETTE.markerLilac,
] as const;

/** One carriage's paint: its sides, and the strip along their tops. */
export interface CarriagePaint {
  readonly body: number;
  readonly trim: number;
}

/**
 * **A train's paint job.** There are two trains on the railway (Jim, 19 Dec
 * 2026: *"make the trains different colours and one of them should be blue and
 * yellow"*), built from the one model; only this differs.
 */
export interface TrainLivery {
  /** The engine's boiler, smokebox and cab roof. */
  readonly body: number;
  /** Its bands, dome, whistle, funnel rim, bobble and buffer beam. */
  readonly trim: number;
  /** Its cab. */
  readonly cab: number;
  readonly carriages: readonly CarriagePaint[];
}

/** Puffing Percy: the red engine, with lemon, mint and lilac carriages. */
export const RED_LIVERY: TrainLivery = {
  body: ART.jumperRed,
  trim: ART.helmetGold,
  cab: ART.cream,
  carriages: CARRIAGE_COLOURS.map((body) => ({ body, trim: ART.cream })),
};

/** The blue-and-yellow train: a blue engine with a yellow cab, and yellow, blue, yellow carriages. */
export const BLUE_YELLOW_LIVERY: TrainLivery = {
  body: ART.trainBlue,
  trim: ART.trainYellow,
  cab: ART.trainYellow,
  carriages: [
    { body: ART.trainYellow, trim: ART.trainBlue },
    { body: ART.trainBlue, trim: ART.trainYellow },
    { body: ART.trainYellow, trim: ART.trainBlue },
  ],
};

/**
 * **One material a colour, shared by every train.** Two trains drawn from
 * separate-but-equal materials cost the same programs but twice the objects;
 * the static batches (`world/staticBatch.ts`) draw with whichever source
 * material they were given, so sharing changes nothing about the picture.
 */
const materials = new Map<number, Material>();
/** Wheels have paint of their own, as no snow lies on what rolls. */
const wheelMaterials = new Map<number, Material>();
function paint(colour: number, kept = materials): Material {
  let material = kept.get(colour);
  if (!material) {
    material = toonMaterial(colour);
    kept.set(colour, material);
  }
  return material;
}

export interface TrainCar {
  readonly root: Group;
  /** Spun by `ParkTrain` from distance travelled, so they never skate. */
  readonly wheels: Object3D[];
  /** Feet positions for riders, in car-local space. */
  readonly seats: Vector3[];
  /**
   * Lamp and lantern materials, brightened after dark.
   *
   * The materials rather than the meshes: `Mesh.material` may be an array, and
   * a caller that only ever wants to change a colour should not have to prove
   * to the type system that this one is not.
   */
  readonly lamps: MeshToonMaterial[];
}

export interface Locomotive extends TrainCar {
  /** Local position of the top of the funnel — where the chuffs come out. */
  readonly funnelTip: Vector3;
  readonly face: FacePatch;
}

// ---------------------------------------------------------------- locomotive

export function createLocomotive(livery: TrainLivery = RED_LIVERY): Locomotive {
  const root = new Group();
  root.name = 'train-locomotive';
  // A handle on a driven node: it runs the track (the browser's static passes
  // leave it live, and merge its static parts in its own frame instead —
  // `world/staticBatch.ts`).
  root.userData.drives = true;

  const bodyMaterial = paint(livery.body);
  const trimMaterial = paint(livery.trim);
  const darkMaterial = paint(PALETTE.ink);
  const creamMaterial = paint(livery.cab);

  const wheels: Object3D[] = [];
  const lamps: MeshToonMaterial[] = [];

  // --- chassis -------------------------------------------------------------
  const chassis = solidMesh(
    new BoxGeometry(BODY_HALF_WIDTH * 2, 0.22, LOCO_LENGTH - 0.2),
    darkMaterial,
  );
  chassis.position.y = CAR_FLOOR_Y - 0.11;
  root.add(chassis);

  // --- boiler --------------------------------------------------------------
  // Laid down in its shape and not by a turn: snow lies on what is up for the mesh (`art/style/snowTops.ts`).
  // flat-ok: in the engine's own frame, which the train lays along the rails
  const boiler = solidMesh(new CylinderGeometry(0.55, 0.55, 2.2, 16).rotateX(Math.PI / 2), bodyMaterial, true);
  boiler.position.set(0, CAR_FLOOR_Y + 0.55, 0.55);
  root.add(boiler);

  // Bands round the boiler, because a plain tube reads as a pipe.
  for (const z of [0, 1.1] as const) {
    // flat-ok: in the engine's own frame, as the boiler is
    const band = solidMesh(new TorusGeometry(0.56, 0.05, 8, 16).rotateY(Math.PI / 2).rotateX(Math.PI / 2), trimMaterial);
    band.position.set(0, CAR_FLOOR_Y + 0.55, z);
    root.add(band);
  }

  // --- smokebox: the face goes on this ------------------------------------
  const faceRadius = 0.56;
  const smokebox = solidMesh(new SphereGeometry(faceRadius, 16, 8), bodyMaterial, true);
  smokebox.position.set(0, CAR_FLOOR_Y + 0.55, 1.62);
  smokebox.scale.z = 0.86;
  root.add(smokebox);

  const face = createFacePatch({
    radius: faceRadius,
    size: 256,
    // Eyes low and wide, mouth close under them: the whole "friendly engine"
    // read is in those two numbers (ART_DIRECTION.md §3).
    eyeY: 0.44,
    eyeGap: 0.42,
    eyeW: 0.085,
    eyeH: 0.115,
    mouth: 'smile',
    mouthW: 0.13,
    mouthDrop: 0.2,
    blush: ART.blush,
    blushStyle: 'soft',
    blushR: 0.1,
  });
  face.mesh.scale.z = 0.86;
  smokebox.add(face.mesh);

  // --- funnel --------------------------------------------------------------
  const funnel = solidMesh(new CylinderGeometry(0.2, 0.16, 0.62, 10), darkMaterial, true);
  funnel.position.set(0, CAR_FLOOR_Y + 1.4, 1.25);

  const funnelRim = solidMesh(new CylinderGeometry(0.27, 0.21, 0.16, 10), trimMaterial);
  funnelRim.position.set(0, CAR_FLOOR_Y + 1.72, 1.25);
  thing(root, 'funnel', funnel, funnelRim);

  const funnelTip = new Vector3(0, LOCO_BODY_TOP_Y, 1.25);

  // --- dome and whistle ----------------------------------------------------
  const dome = solidMesh(new SphereGeometry(0.22, 10, 5), trimMaterial);
  dome.position.set(0, CAR_FLOOR_Y + 1.05, 0.35);
  dome.scale.y = 0.8;
  root.add(dome);

  const whistle = solidMesh(new CylinderGeometry(0.06, 0.07, 0.26, 8), trimMaterial);
  whistle.position.set(0, CAR_FLOOR_Y + 1.22, -0.05);
  root.add(whistle);

  // --- cab -----------------------------------------------------------------
  const cab = solidMesh(new BoxGeometry(BODY_HALF_WIDTH * 2, 1.15, 1.25), creamMaterial, true);
  cab.position.set(0, CAR_FLOOR_Y + 0.58, -1.05);
  root.add(cab);

  const cabRoof = solidMesh(new BoxGeometry(BODY_HALF_WIDTH * 2 + 0.24, 0.14, 1.5), bodyMaterial, true);
  cabRoof.position.set(0, CAR_FLOOR_Y + 1.2, -1.05);
  root.add(cabRoof);

  // A bobble on top, because everything in this park has a bobble on top.
  const bobble = solidMesh(new SphereGeometry(0.14, 10, 5), trimMaterial);
  bobble.position.set(0, CAR_FLOOR_Y + 1.32, -1.05);
  root.add(bobble);

  // --- buffer beam and lamp ------------------------------------------------
  const beam = solidMesh(new BoxGeometry(BODY_HALF_WIDTH * 2 + 0.2, 0.24, 0.18), trimMaterial);
  beam.position.set(0, CAR_FLOOR_Y - 0.02, LOCO_LENGTH / 2 - 0.05);
  root.add(beam);

  // It glows, like the fairy-light bulbs, or it is a black pebble after dark.
  const lampMaterial = toonMaterial(ART.cream, { glow: GLOW });
  const lamp = new Mesh(new SphereGeometry(0.15, 10, 5), lampMaterial);
  lamp.position.set(0, CAR_FLOOR_Y + 0.35, LOCO_LENGTH / 2 - 0.02);
  // Its colour follows the dusk (`ParkTrain`): a handle, so it stays live.
  lamp.userData.glows = true;
  root.add(lamp);
  lamps.push(lampMaterial);

  addWheels(root, wheels, paint(PALETTE.ink, wheelMaterials), paint(livery.trim, wheelMaterials), [-1.2, -0.35, 0.9], 0.26, true);

  return { root, wheels, seats: [], lamps, funnelTip, face };
}

// ----------------------------------------------------------------- carriage

export function createCarriage(colours: CarriagePaint, index: number): TrainCar {
  const root = new Group();
  root.name = `train-carriage-${index}`;
  // A handle on a driven node: it runs the track (the browser's static passes
  // leave it live, and merge its static parts in its own frame instead —
  // `world/staticBatch.ts`).
  root.userData.drives = true;

  const bodyMaterial = paint(colours.body);
  const trimMaterial = paint(colours.trim);
  const darkMaterial = paint(PALETTE.ink);
  const benchMaterial = paint(PALETTE.wood);

  const wheels: Object3D[] = [];
  const lamps: MeshToonMaterial[] = [];
  const seats: Vector3[] = [];

  const floor = solidMesh(
    new BoxGeometry(BODY_HALF_WIDTH * 2, 0.16, CARRIAGE_LENGTH - 0.1),
    darkMaterial,
  );
  floor.position.y = CAR_FLOOR_Y - 0.08;
  const tub = thing(root, 'tub', floor);

  // Open-topped sides, low enough to see the passengers over. **The sides
  // stop at the ends' inner faces** rather than running on into them: a side
  // that went 7 cm into an end put two outer faces and two tops in one plane
  // (`ART_DIRECTION.md` §7, `check:coplanar`), and the second train (#954)
  // showed the seam twice over. The outline is the same box it always was.
  const sideHeight = 0.44;
  const wallThickness = 0.12;
  for (const side of [-1, 1] as const) {
    const wall = solidMesh(
      new BoxGeometry(wallThickness, sideHeight, CARRIAGE_LENGTH - 2 * wallThickness),
      bodyMaterial,
      true,
    );
    wall.position.set(side * (BODY_HALF_WIDTH - wallThickness / 2), CAR_FLOOR_Y + sideHeight / 2, 0);
    tub.add(wall);
  }
  for (const end of [-1, 1] as const) {
    const wall = solidMesh(
      new BoxGeometry(BODY_HALF_WIDTH * 2, sideHeight, wallThickness),
      bodyMaterial,
    );
    wall.position.set(0, CAR_FLOOR_Y + sideHeight / 2, end * (CARRIAGE_LENGTH / 2 - wallThickness / 2));
    tub.add(wall);
  }

  // A cream rubbing strip along the top of each side.
  for (const side of [-1, 1] as const) {
    const strip = solidMesh(
      new BoxGeometry(0.16, 0.08, CARRIAGE_LENGTH - 0.06),
      trimMaterial,
    );
    strip.position.set(side * (BODY_HALF_WIDTH - 0.06), CAR_FLOOR_Y + sideHeight, 0);
    tub.add(strip);
  }

  // --- two bench seats, back to back ---------------------------------------
  for (const facing of [-1, 1] as const) {
    const bench = solidMesh(
      new BoxGeometry(BODY_HALF_WIDTH * 2 - 0.18, 0.14, 0.5),
      benchMaterial,
    );
    bench.position.set(0, SEAT_Y - 0.07, facing * 0.52);
    root.add(bench);

    const backRest = solidMesh(
      new BoxGeometry(BODY_HALF_WIDTH * 2 - 0.18, 0.34, 0.1),
      benchMaterial,
    );
    backRest.position.set(0, SEAT_Y + 0.17, facing * 0.78);
    root.add(backRest);

    seats.push(new Vector3(0, SEAT_Y, facing * 0.5));
  }

  // A little lantern on the back corner post.
  // A hexagon turned a twelfth, so a corner rather than a flat faces the
  // cream strip beside it: flat on, its face stood 5 mm off the strip's.
  const lanternPost = solidMesh(new CylinderGeometry(0.04, 0.04, 0.4, 6, 1, false, Math.PI / 6), darkMaterial);
  lanternPost.position.set(
    BODY_HALF_WIDTH - 0.1,
    CAR_FLOOR_Y + sideHeight + 0.2,
    -(CARRIAGE_LENGTH / 2 - 0.14),
  );
  const lanternThing = thing(root, 'lantern', lanternPost);

  const lanternMaterial = toonMaterial(PALETTE.fairyWarm, { glow: GLOW });
  const lantern = new Mesh(new SphereGeometry(0.1, 10, 5), lanternMaterial);
  lantern.position.set(
    BODY_HALF_WIDTH - 0.1,
    CAR_FLOOR_Y + sideHeight + 0.44,
    -(CARRIAGE_LENGTH / 2 - 0.14),
  );
  // Its colour follows the dusk (`ParkTrain`): a handle, so it stays live.
  lantern.userData.glows = true;
  lanternThing.add(lantern);
  lamps.push(lanternMaterial);

  // No hub caps on the carriages: eight more little cylinders nobody looks at.
  addWheels(root, wheels, paint(PALETTE.ink, wheelMaterials), paint(colours.trim, wheelMaterials), [-0.78, 0.78], 0.2, false);

  return { root, wheels, seats, lamps };
}

// ------------------------------------------------------------------ helpers

/**
 * **One thing on a car, as one body** — the meshes that make it, gathered in a
 * group of their own under the car's root. `ParkTrain` gives every child of a
 * car's root one solid, shaped from what that child draws (`trainBodies.ts`):
 * a carriage's tub — its floor, its four sides and the cream strips along
 * their tops — is one thing whose top is its rim, not seven; the boiler and
 * its bands are one. A thing drawn as one mesh needs no group: the mesh is a
 * child of the root already.
 */
function thing(root: Group, name: string, ...meshes: Mesh[]): Group {
  const group = new Group();
  group.name = name;
  for (const mesh of meshes) group.add(mesh);
  root.add(group);
  return group;
}

/**
 * A pair of wheels at each of `positions` along the car, with a bright hub cap
 * so the spin is visible from the isometric camera.
 */
function addWheels(
  root: Group,
  wheels: Object3D[],
  tyreMaterial: Material,
  hubMaterial: Material,
  positions: readonly number[],
  radius: number,
  hubs: boolean,
): void {
  const tyreGeometry = new CylinderGeometry(radius, radius, 0.12, 14);
  // The hub runs from the tyre's middle out to 3 cm past its face. It began
  // a centimetre inside the tyre's inner face, which put its hidden inner cap
  // in a plane with that face (`check:coplanar`); what shows is unchanged.
  const hubGeometry = new CylinderGeometry(radius * 0.42, radius * 0.42, HUB_LENGTH, 10);

  for (const z of positions) {
    for (const side of [-1, 1] as const) {
      const axle = new Group();
      axle.name = 'train-axle';
      axle.position.set(side * WHEEL_OFFSET, RAIL_HEIGHT + radius, z);
      // Spun as the train rolls (`ParkTrain`): a handle, so it stays live.
      axle.userData.spins = true;
      // Wheels roll about the car's X axis; the cylinder's axis is Y, so it is
      // laid on its side once here and spun on X for the rest of its life.
      const tyre = solidMesh(tyreGeometry, tyreMaterial);
      tyre.rotation.z = Math.PI / 2;
      axle.add(tyre);

      if (hubs) {
        const hub = solidMesh(hubGeometry, hubMaterial);
        hub.rotation.z = Math.PI / 2;
        hub.position.x = (side * HUB_LENGTH) / 2;
        axle.add(hub);
      }

      root.add(axle);
      wheels.push(axle);
    }
  }
}

/**
 * A part of the train.
 *
 * `casts` defaults to **false**, and that is the important half of this
 * function. Shadow casting is opt-out, not free: `renderer.info.render.calls`
 * counts the shadow pass, so every caster is drawn twice, and a train made of
 * eighty little cylinders that all cast costs a hundred and sixty draw calls to
 * put one train-shaped shadow on the grass. Only the shapes doing the
 * silhouette's work — the boiler, the cab, the carriage sides — say yes.
 */
function solidMesh(geometry: BufferGeometry, material: Material, casts = false): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = casts;
  mesh.receiveShadow = true;
  return mesh;
}
