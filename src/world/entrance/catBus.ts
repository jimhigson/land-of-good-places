import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  SphereGeometry,
  Vector3,
  type MeshToonMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, hexToCss } from '../../core/palette';
import { angleDelta, clamp, clamp01, lerp } from '../../core/mathUtils';
import { asFur, decal, furMaterial, solid, toonMaterial } from '../../art/style/materials';
import { applyStaticBakedFace, paintFaceOnFill, type FacePaintOptions } from '../../art/style/faces';
import { expandQuantizedPart, readGlbParts } from '../../art/style/glb';
import { modelBytes } from '../../core/modelFile';
import catBusUrl from '../../art/assets/catBus.glb?url';
import { still } from '../../art/style/raggedEdges';
import { paintHairs, shadeFolds, tuftEdges } from './catFur';
import { seatFaceTexture, seatUvs } from './catSeat';
import { COAT_COLOUR, COAT_PLACE, drapeStripeUvs, tigerStripeTexture } from './tigerStripes';
import { keepRigidOnSphere } from '../geo/warp';
import { inkedAsOne } from '../../core/inkLook';
import { segmentAlongGround } from '../geo/segmentAlongGround';
import {
  BODY_WIDTH,
  CAT_BUS_BODY_COLOUR,
  CAT_BUS_BODY_TOP_Y,
  CAT_BUS_DOOR_DROP,
  CAT_BUS_MAX_HEAVE,
  CAT_BUS_MAX_PITCH,
  CAT_BUS_MAX_ROLL,
  CAT_BUS_PARTS,
  CAT_BUS_RIDE_LIFT,
  CAT_BUS_ROOF_COLOUR,
  CAT_BUS_SEAT_Y,
  DOOR_SWING,
  DOOR_WIDTH,
  DOOR_Z,
  DRIVER_Z,
  SEATS_PER_ROW,
  SEAT_OFFSET_X,
  SEAT_ROWS,
  SPRING_DAMPING,
  SPRING_RATE,
  WHEELBASE,
  WHEEL_RADIUS,
  WHEEL_X,
  WHEEL_Z,
  roadHeightAt,
  rowZ,
} from './catBusSize';

export * from './catBusSize';

/**
 * The cat bus.
 *
 * An original design: one long, soft tiger-striped cat with a cabin inside her
 * and a wheel under each haunch, sculpted in Sculta (Jim, 31 December 2026:
 * *"It should be more expressive and less geometric looking"*).
 *
 * - **The sculpt** is `art/sculta/cat_bus.sculta`, built into
 *   `src/art/assets/catBus.glb` by `pnpm run sculpt:cat-bus`.
 * - **The sizes** are `catBusSize.ts`, which the sculpt and this file both
 *   read, so a seat, a window or the doorway is in one place for both.
 * - **This file** dresses the parts, puts them on their springs and moves them.
 *
 * The coat is one skin from the neck to the rump, haunches and paws included,
 * and the head carries on from it across a shared edge. The face, the whiskers
 * and the destination board are painted into the head's own texture. You step
 * up into her on her own back paw.
 */

type Part = (typeof CAT_BUS_PARTS)[number];

const PARTS: Readonly<Record<Part, BufferGeometry>> = (() => {
  const read = readGlbParts(modelBytes(catBusUrl));
  return Object.fromEntries(
    CAT_BUS_PARTS.map((name) => {
      const part = read.get(name);
      if (!part) throw new Error(`catBus.glb has no part "${name}"; re-run pnpm run sculpt:cat-bus`);
      return [name, expandQuantizedPart(part).geometry];
    }),
  ) as Record<Part, BufferGeometry>;
})();

/** The shade in her folds, worked out for the first bus there is and kept on the parts every bus is made from. */
function shadeFoldsOnce(): void {
  if (PARTS.coat.getAttribute('color')) return;
  shadeFolds([PARTS.coat, PARTS.head]);
  shadeFolds([PARTS.door]);
}

/** Where each ear grows from the head, and how it leans out: the `+x` one; the other mirrors it. */
const EAR = { x: 1.62, y: 3.86, z: 5.75, lean: -0.2 } as const;

/** An ear's own frame on the chassis. */
function earMatrix(side: number): Matrix4 {
  return new Matrix4()
    .makeRotationZ(side * EAR.lean)
    .scale(new Vector3(side, 1, 1))
    .setPosition(side * EAR.x, EAR.y, EAR.z);
}

/** Every drawn point that could be her highest, on the chassis. */
const TOP_POINTS: readonly Vector3[] = (() => {
  const out: Vector3[] = [];
  const add = (geometry: BufferGeometry, matrix: Matrix4 | null): void => {
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      const v = new Vector3().fromBufferAttribute(position, i);
      if (matrix) v.applyMatrix4(matrix);
      if (v.y > CAT_BUS_BODY_TOP_Y) out.push(v);
    }
  };
  add(PARTS.coat, null);
  add(PARTS.head, null);
  for (const side of [-1, 1]) add(PARTS.ear, earMatrix(side));
  return out;
})();

/** How high she stands above the chassis origin, nose up by `pitch` and rolled by `roll`. */
function topUnder(pitch: number, roll: number): number {
  let top = -Infinity;
  for (const { x, y, z } of TOP_POINTS) {
    top = Math.max(top, (x * Math.sin(roll) + y * Math.cos(roll)) * Math.cos(pitch) + z * Math.sin(pitch));
  }
  return top;
}

/**
 * The top of the bus above its own origin: **the drawn top**, ear tips
 * included, read from the model itself (ART_DIRECTION §7's asset contract). A
 * module constant so that something deciding what may lean over the road she
 * drives can ask before there is a bus. `check:swept-bus` holds it to the
 * drawn bounding box.
 */
export const CAT_BUS_TOP = CAT_BUS_RIDE_LIFT + topUnder(0, 0);

/**
 * **The top of the bus as it drives**: her highest drawn point at full heave,
 * over full pitch and roll either way. `check:swept-bus` poses the drawn bus
 * at each and asserts this is the highest of them, and sweeps it against the
 * park for Jim's road rule.
 */
export const CAT_BUS_DRIVEN_TOP =
  CAT_BUS_RIDE_LIFT +
  CAT_BUS_MAX_HEAVE +
  Math.max(
    ...[-1, 0, 1].flatMap((pitch) => [-1, 0, 1].map((roll) => topUnder(pitch * CAT_BUS_MAX_PITCH, roll * CAT_BUS_MAX_ROLL))),
  );

/** One paw print: a palm oval plus three toe dots, proud of whatever it sits on. */
export function buildPawPrint(material: ReturnType<typeof toonMaterial>): Group {
  const group = new Group();
  const palm = decal(new Mesh(new SphereGeometry(0.09, 10, 5), material));
  palm.scale.set(1, 0.85, 0.5);
  group.add(palm);
  for (let i = 0; i < 3; i += 1) {
    const toe = decal(new Mesh(new SphereGeometry(0.045, 8, 5), material));
    const a = (i - 1) * 0.55;
    toe.position.set(Math.sin(a) * 0.11, 0.13 + Math.cos(a) * 0.03, 0);
    toe.scale.setScalar(0.9);
    group.add(toe);
  }
  return group;
}

export interface CatBusHandle {
  readonly root: Group;
  readonly height: number;
  /**
   * **The sprung body** — everything except the wheels and their axles.
   *
   * This is what heaves, pitches and rolls on the suspension, and `cabin` is a
   * child of it, so anything riding inside rides the springs for free.
   *
   * Exposed because **a camera inside the bus has to bob with the bus.** The
   * ride's interior shot places its lens by a fixed point in the vehicle's own
   * space and pushes it through a matrix; through `root`'s matrix it would sit
   * dead still while the cabin around it moved, which reads as the *seats*
   * bouncing rather than the bus — worse than no bob at all, and exactly the
   * "passengers stay rigid" failure the brief warns about, wearing a lens.
   */
  readonly chassis: Group;
  /**
   * Where anyone riding inside is parented — a child of the chassis, so a
   * passenger put in here travels with the bus for free rather than being
   * re-positioned every frame by a formula that has to track it.
   */
  readonly cabin: Group;
  /** Where the driver sits, at the wheel. A child of {@link cabin}. */
  readonly driverSeat: Group;
  /** Where a passenger sits, by the door. One of {@link seats}. */
  readonly passengerSeat: Group;
  /**
   * **Her companion's seat** — the one across the gangway from hers, in her
   * row (Jim, 19 Oct 2026: *"all the pets except one jump into her backpack on
   * getting on any ride, then one rides on the seat alongside the player"*).
   * One of {@link seats}; no child of the crowd takes it.
   */
  readonly companionSeat: Group;
  /**
   * **The twelve seats**, each an anchor at floor level for one child.
   *
   * Exposed so the arrival can fill them and so a check can count what was
   * actually built rather than trust {@link CAT_BUS_SEAT_COUNT}. Jim asked for
   * "about 12 seats total on the bus" with "children on them too".
   */
  readonly seats: readonly Group[];
  /**
   * Where somebody stepping out of the open door lands, **in the bus's own
   * local space** (`x` across, `z` along, `y` is the ground).
   *
   * Exported because the bus is the only thing that knows where its own door
   * is: `doorGroup`, the step and the doorway are all positioned from
   * `BODY_WIDTH`/`cabinLength` in here, and none of those are exported. A
   * sequence that re-derived the drop point from its own copy of those numbers
   * would be a second definition of "where the door is", kept in step by hand —
   * the repo's most common bug by a distance.
   */
  readonly doorDrop: { readonly x: number; readonly z: number };
  /** 0 = fully shut, 1 = fully open. Tweened by the arrival sequence. */
  setDoorOpen(amount01: number): void;
  /**
   * Spins the wheels and drives the suspension bob.
   *
   * Takes no wall-clock time: the only thing that ever wanted it was the
   * tail's idle swish, and the tail is gone (#379). Everything left is driven
   * by *distance travelled* instead, which is why the bus stops bouncing when
   * it stops moving.
   */
  animate(dt: number, speed: number): void;
  dispose(): void;
}

/** One colour on every corner of a part, and no UVs, so parts of many colours merge into one draw. */
function painted(part: BufferGeometry, colour: number | Color, place?: Matrix4): BufferGeometry {
  const geometry = part.clone();
  geometry.deleteAttribute('uv');
  if (place) geometry.applyMatrix4(place);
  const { r, g, b } = new Color(colour);
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colours.set([r, g, b], i * 3);
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  return geometry;
}

/** What each part of a merged mesh is, in the order of its geometry's groups. */
const PIECES = 'catBusPieces';

/** Many parts as one mesh, each still findable by name ({@link catBusPieceAt}). */
function joined(pieces: readonly { readonly name: string; readonly geometry: BufferGeometry }[], material: MeshToonMaterial): Mesh {
  const geometry = mergeGeometries(pieces.map((piece) => piece.geometry), true);
  for (const piece of pieces) piece.geometry.dispose();
  if (!geometry) throw new Error('cat bus: parts that are to be one mesh do not carry the same attributes');
  const mesh = new Mesh(geometry, material);
  mesh.userData[PIECES] = pieces.map((piece) => piece.name);
  return mesh;
}

/** Which part of the bus a triangle of one of her merged meshes belongs to, or null for any other mesh. */
export function catBusPieceAt(mesh: Mesh, faceIndex: number): string | null {
  const names = mesh.userData[PIECES] as readonly string[] | undefined;
  const corner = faceIndex * 3;
  const group = mesh.geometry.groups.find(({ start, count }) => corner >= start && corner < start + count);
  return (group && names?.[group.materialIndex ?? 0]) ?? null;
}

/** The four beans of a paw, in the plane of its own pad, about its middle: `[x, y, across, along]`. */
const PAW_BEANS = [
  [0, -0.06, 0.17, 0.14],
  [-0.17, 0.13, 0.068, 0.085],
  [0, 0.19, 0.072, 0.09],
  [0.17, 0.13, 0.068, 0.085],
] as const;

/** A paw print in one colour, lying on the plane `place` puts it on, `proud` metres thick. */
function pawPrint(colour: number, size: number, proud: number, place: Matrix4): { name: string; geometry: BufferGeometry }[] {
  return PAW_BEANS.map(([x, y, across, along]) => ({
    name: 'paw-print',
    geometry: painted(
      PARTS.bean,
      colour,
      place.clone().multiply(new Matrix4().makeTranslation(x * size, y * size, 0)).multiply(new Matrix4().makeScale(across * size, along * size, proud * 2.5)),
    ),
  }));
}

/** Where the back of her rounds over, for the stripes. */
const RUMP = { from: -5.4, to: -7.1 } as const;

/** Where the livery's paw prints walk along each flank: `[z, y]`. */
const FLANK_PRINTS = [
  [-1.0, 1.32],
  [0.05, 1.62],
  [1.1, 1.32],
] as const;

export function createCatBus(): CatBusHandle {
  const root = new Group();
  root.name = 'cat-bus';

  // White under its map: the map already carries the coat's own cream.
  const coatMaterial = furMaterial({ map: tigerStripeTexture() });
  /** What ruffles her fur: moved on by the road she covers, so it lies still when she does. */
  const ruffle = { value: 0 };
  tuftEdges(coatMaterial, COAT_PLACE, ruffle);
  const trimMaterial = toonMaterial(0xffffff, { vertexColors: true });
  const seatMaterial = toonMaterial(0xffffff, { map: seatFaceTexture() });
  const glassMaterial = toonMaterial(PALETTE.buildingWindow, {
    emissive: PALETTE.buildingWindow,
    emissiveIntensity: 0.08,
    transparent: true,
    opacity: 0.34,
    side: DoubleSide,
  });

  // **The sprung body.** Everything a passenger can see or sit on hangs off
  // this, so when it bobs the children in it bob with it.
  const chassis = new Group();
  chassis.name = 'chassis';
  // At rest before anything animates it, so a bus nobody has called `animate`
  // on still stands at its proper ride height.
  chassis.position.y = CAT_BUS_RIDE_LIFT;
  root.add(chassis);

  // **The unsprung half**: the wheels, which stay on the road while the body
  // moves over them. A sibling of the chassis, because that is the mechanism.
  const axles = new Group();
  axles.name = 'axles';
  root.add(axles);

  /** A striped part, unwrapped from where it sits on the bus so the stripes run on across parts. */
  const striped = (part: BufferGeometry, name: string): Mesh => {
    const geometry = part.clone();
    drapeStripeUvs(geometry, CAT_BUS_BODY_TOP_Y, RUMP);
    const mesh = solid(new Mesh(geometry, coatMaterial));
    mesh.name = name;
    return mesh;
  };

  shadeFoldsOnce();
  const coat = striped(PARTS.coat, 'cat-bus-coat');
  chassis.add(coat);

  // --- the head ----------------------------------------------------------------
  const headGeometry = PARTS.head.clone();
  headGeometry.setAttribute('uv', faceUvs(headGeometry));
  const head = solid(new Mesh(headGeometry, coatMaterial));
  head.name = 'cat-bus-face';
  const layers = { under: paintFaceFur, over: paintOverFace };
  const faceMaterial = applyStaticBakedFace(head, { fill: COAT_COLOUR, ...CAT_BUS_FACE_PAINT }, layers, { uvsAuthored: true });
  asFur(faceMaterial);
  tuftEdges(faceMaterial, FACE_PLACE, ruffle, { name: 'face', share: FACE_IS_FUR });
  const eyesOpen = faceMaterial.map;
  const eyesShut = paintFaceOnFill(COAT_COLOUR, { ...CAT_BUS_FACE_PAINT, ...CAT_BUS_HAPPY_EYES }, paintFaceFur, paintOverFace);
  chassis.add(head);
  // One skin, in two pieces only for its paint.
  inkedAsOne([coat, head]);

  const ears: { group: Group; side: number }[] = [];
  for (const side of [-1, 1] as const) {
    const group = new Group();
    group.name = 'cat-bus-ear';
    const frame = earMatrix(side);
    const at = new Vector3().setFromMatrixPosition(frame);
    group.position.copy(at);
    frame.setPosition(0, 0, 0);
    const ear = joined(
      [
        { name: 'ear', geometry: painted(PARTS.ear, CAT_BUS_ROOF_COLOUR, frame) },
        { name: 'ear', geometry: painted(PARTS.ear_inside, PALETTE.stonePinkLight, frame) },
      ],
      trimMaterial,
    );
    if (side < 0) turnInsideOut(ear.geometry);
    group.add(solid(ear));
    chassis.add(group);
    ears.push({ group, side });
  }

  // --- everything else that rides on the chassis, in one draw -------------------
  // Cream walls and a timber floor, so a child looked at through a window stands out.
  const trim = [
    { name: 'lining', geometry: painted(PARTS.lining, CAT_BUS_BODY_COLOUR) },
    { name: 'floor', geometry: painted(PARTS.floor, new Color(PALETTE.woodLight).multiplyScalar(0.8)) },
  ];
  const seats: Group[] = [];
  const seating: { name: string; geometry: BufferGeometry }[] = [];
  const seatAt = (x: number, z: number): (typeof seating)[number] => ({
    name: 'seat',
    geometry: seatUvs(PARTS.seat.clone()).translate(x, CAT_BUS_SEAT_Y, z),
  });
  for (let row = 0; row < SEAT_ROWS; row += 1) {
    for (let column = 0; column < SEATS_PER_ROW; column += 1) {
      const side = column === 0 ? -1 : 1;
      const x = side * SEAT_OFFSET_X;
      seating.push(seatAt(x, rowZ(row, side)));
      // Where a child goes: **on the cushion**, facing the front of the bus.
      const seat = new Group();
      seat.name = `cat-bus-seat-${seats.length}`;
      seat.position.set(x, CAT_BUS_SEAT_Y, rowZ(row, side));
      chassis.add(seat);
      seats.push(seat);
    }
  }
  // At the wheel, on the far side from the door.
  seating.push(seatAt(SEAT_OFFSET_X, DRIVER_Z));
  const seatMesh = decal(joined(seating, seatMaterial));
  seatMesh.name = 'cat-bus-seats';
  seatMesh.receiveShadow = true;
  chassis.add(seatMesh);
  const flankRay = flankAt(PARTS.coat);
  for (const side of [-1, 1] as const) {
    for (const [z, y] of FLANK_PRINTS) {
      const place = new Matrix4()
        .makeRotationY((side * Math.PI) / 2)
        .premultiply(new Matrix4().makeTranslation(side * flankRay(y, z), y, z))
        .multiply(new Matrix4().makeRotationZ((y > 1.5 ? -0.25 : 0.25) * side));
      trim.push(...pawPrint(PALETTE.stonePinkDark, 1.5, 0.04, place));
    }
  }
  // The pads on the soles of her front paws, held up in front of her.
  for (const side of [-1, 1] as const) {
    trim.push(...pawPrint(PALETTE.stonePinkDark, 1.55, 0.06, new Matrix4().makeRotationX(0.12).setPosition(side * PAW_PAD.x, PAW_PAD.y, PAW_PAD.z)));
  }
  const trimMesh = decal(joined(trim, trimMaterial));
  trimMesh.name = 'cat-bus-trim';
  trimMesh.receiveShadow = true;
  chassis.add(trimMesh);

  const glass = decal(new Mesh(PARTS.glass.clone(), glassMaterial));
  glass.name = 'cat-bus-window';
  chassis.add(glass);

  // --- the door ------------------------------------------------------------------
  // The piece of flank cut out for the doorway, hung on its front edge so that it
  // folds back along her side clear of the haunch behind it.
  const doorGroup = new Group();
  doorGroup.name = 'door-hinge';
  doorGroup.position.set(-BODY_WIDTH / 2, 0, DOOR_Z + DOOR_WIDTH);
  const doorPanel = striped(PARTS.door, 'cat-bus-door-panel');
  const doorGlass = decal(new Mesh(PARTS.door_glass.clone(), glassMaterial));
  doorGlass.name = 'cat-bus-window';
  const doorLining = decal(new Mesh(painted(PARTS.door_lining, CAT_BUS_BODY_COLOUR), trimMaterial));
  doorLining.name = 'cat-bus-door-lining';
  doorLining.receiveShadow = true;
  for (const mesh of [doorPanel, doorLining, doorGlass]) {
    mesh.geometry.translate(-doorGroup.position.x, 0, -doorGroup.position.z);
    doorGroup.add(mesh);
  }
  chassis.add(doorGroup);

  // --- the wheels ------------------------------------------------------------------
  const wheelShape = joined([
    { name: 'tyre', geometry: painted(PARTS.wheel, PALETTE.ink) },
    { name: 'hub', geometry: painted(PARTS.hub, PALETTE.markerLemon) },
    ...pawPrint(PALETTE.stonePinkDark, 1.35, 0.03, new Matrix4().makeRotationY(Math.PI / 2).setPosition(HUB_FACE_X, 0, 0)),
  ], trimMaterial);
  const wheels: Mesh[] = [];
  for (const side of [-1, 1] as const) {
    for (const z of WHEEL_Z) {
      const wheel = solid(wheelShape.clone());
      wheel.name = 'cat-bus-wheel';
      wheel.position.set(side * WHEEL_X, WHEEL_RADIUS, z);
      // The hub's paw faces out on both sides; `rotation.x` still rolls it.
      wheel.rotation.y = side > 0 ? 0 : Math.PI;
      axles.add(wheel);
      wheels.push(wheel);
    }
  }

  // --- who is riding inside ---------------------------------------------------
  const cabin = new Group();
  cabin.name = 'cabin';
  chassis.add(cabin);
  const driverSeat = new Group();
  driverSeat.name = 'driver-seat';
  driverSeat.position.set(SEAT_OFFSET_X, CAT_BUS_SEAT_Y, DRIVER_Z);
  cabin.add(driverSeat);

  // **The player's seat is one of the twelve, not a thirteenth.** Picked as the
  // real seat nearest the door on the door's own side, by measuring the seats
  // that were built — so she is sitting somewhere a child could sit, and
  // "twelve seats, all occupied" stays true with her in one of them.
  const doorSideX = -SEAT_OFFSET_X;
  let passengerSeat = seats[0] as Group;
  let bestGap = Infinity;
  for (const seat of seats) {
    if (Math.sign(seat.position.x) !== Math.sign(doorSideX)) continue;
    const gap = Math.abs(seat.position.z - DOOR_Z);
    if (gap < bestGap) {
      bestGap = gap;
      passengerSeat = seat;
    }
  }
  // Across the gangway from hers, in her row — never hers: with no seat
  // beside hers the bus is built wrong, and saying so beats seating her
  // companion in her lap.
  const companionSeat = seats.find((seat) => seat !== passengerSeat && Math.abs(seat.position.z - passengerSeat.position.z) < 1e-6);
  if (!companionSeat) throw new Error('createCatBus: no seat across the gangway from hers for her companion');

  // The bus is big enough for Jim's 13 cm rule (`world/geo/warp.ts`): its long
  // panels are cut so the warp has vertices to bend, and what turns on its own
  // stands whole on the warped body. The warp itself is the arrival's to apply,
  // where the bus comes onto the planet (`ArrivalSequence`).
  for (const wheel of wheels) keepRigidOnSphere(wheel);
  for (const { group } of ears) keepRigidOnSphere(group);
  keepRigidOnSphere(doorGroup);
  segmentAlongGround(root);

  let doorOpenAmount = 0;
  let blinkClock = 0;
  let wheelSpin = 0;

  // --- suspension state -------------------------------------------------------
  /** How far the bus has driven, in metres. The clock the road is sampled on. */
  let distanceTravelled = 0;
  /** Body height above rest at each axle, and how fast it is moving. */
  let frontOffset = 0;
  let frontVelocity = 0;
  let rearOffset = 0;
  let rearVelocity = 0;
  /** Smoothed longitudinal and lateral accelerations, m/s^2. */
  let smoothedAlong = 0;
  let smoothedAcross = 0;
  let lastSpeed = 0;
  let lastYaw = root.rotation.y;

  const showEyes = (shut: boolean): void => {
    faceMaterial.map = shut ? eyesShut : eyesOpen;
  };

  return {
    root,
    height: CAT_BUS_TOP,
    chassis,
    cabin,
    driverSeat,
    passengerSeat,
    companionSeat,
    seats,
    doorDrop: CAT_BUS_DOOR_DROP,

    setDoorOpen(amount01: number): void {
      doorOpenAmount = clamp01(amount01);
      doorGroup.rotation.y = DOOR_SWING * doorOpenAmount;
      showEyes(doorOpenAmount > 0.5);
    },

    animate(dt: number, speed: number): void {
      // **Rolling, not spinning at a rate somebody liked the look of.** The
      // wheel covers `speed * dt` metres of road, so it turns through exactly
      // that over its own radius. The old `* 3.1` was a factor tuned by eye
      // against a 0.53 m wheel; left alone, a 1.07 m wheel would have gone
      // round twice as fast as the road beneath it and the bus would have read
      // as permanently skidding.
      wheelSpin += (speed * dt) / WHEEL_RADIUS;
      for (const wheel of wheels) wheel.rotation.x = wheelSpin;

      // --- the suspension -----------------------------------------------------
      //
      // Two corner springs — one per axle — driven by the road under that axle,
      // plus the load that gets thrown forward, back and sideways as the bus
      // drives. Heave and pitch fall out of the two of them; roll is its own
      // term because there is no third spring to derive it from.
      const step = Math.max(dt, 1e-4);
      distanceTravelled += Math.abs(speed) * dt;
      if (!still) ruffle.value = (ruffle.value + Math.min(Math.abs(speed), RUFFLES_AT_MOST) * RUFFLE * dt) % 3600;

      // How hard the bus is accelerating or braking, smoothed hard. The callers
      // hand over a *measured* speed (`ArrivalSequence` divides a distance by a
      // timeline, `BusJourney` passes a constant), so the raw difference is
      // spiky and a spike straight into a spring is a visible twitch.
      const rawAlong = (speed - lastSpeed) / step;
      lastSpeed = speed;
      const smoothing = clamp01(step * 6);
      smoothedAlong = lerp(smoothedAlong, rawAlong, smoothing);

      // Cornering, read off the bus's own heading rather than asked for. Yaw
      // rate times speed is the lateral acceleration a passenger feels, which
      // is the thing that leans a body — a bus leans hard round a tight corner
      // at 5 m/s and not at all doing the same corner stationary, and this gets
      // that right without anybody passing a steering angle in.
      // `angleDelta` rather than a subtraction, because both callers can step
      // the heading across the +/-PI seam — `BusJourney` sets it with `lookAt`,
      // which writes a quaternion and lets the Euler come out wherever it comes
      // out — and a 2*PI jump straight into a spring is a lurch.
      const yawDelta = angleDelta(lastYaw, root.rotation.y);
      lastYaw = root.rotation.y;
      const rawAcross = (yawDelta / step) * speed;
      smoothedAcross = lerp(smoothedAcross, rawAcross, smoothing);

      // Where each axle's spring is being pushed to: the road under it, plus
      // load transfer. Accelerating squats the tail and lifts the nose; braking
      // does the opposite. `LOAD_TRANSFER` is in metres per m/s^2.
      const LOAD_TRANSFER = 0.02;
      const frontTarget =
        roadHeightAt(distanceTravelled) - smoothedAlong * LOAD_TRANSFER;
      const rearTarget =
        roadHeightAt(distanceTravelled - WHEELBASE) + smoothedAlong * LOAD_TRANSFER;

      frontVelocity += (SPRING_RATE * (frontTarget - frontOffset) - SPRING_DAMPING * frontVelocity) * dt;
      rearVelocity += (SPRING_RATE * (rearTarget - rearOffset) - SPRING_DAMPING * rearVelocity) * dt;
      frontOffset += frontVelocity * dt;
      rearOffset += rearVelocity * dt;

      // **Clamped, and the clamp is load-bearing.** `CAT_BUS_ARCH_GAP` is
      // derived from these three limits, so a body that could exceed them would
      // drive a mudguard down onto a tyre. A spring integrated frame by frame
      // can overshoot — a long frame, a step change in speed — and "it usually
      // does not" is not a mechanism.
      const heave = clamp((frontOffset + rearOffset) / 2, -CAT_BUS_MAX_HEAVE, CAT_BUS_MAX_HEAVE);
      // Nose-up is positive, so it is front minus rear.
      const pitch = clamp(
        (frontOffset - rearOffset) / WHEELBASE,
        -CAT_BUS_MAX_PITCH,
        CAT_BUS_MAX_PITCH,
      );
      const roll = clamp(-smoothedAcross * 0.012, -CAT_BUS_MAX_ROLL, CAT_BUS_MAX_ROLL);

      chassis.position.y = CAT_BUS_RIDE_LIFT + heave;
      // Rotation about x lifts the nose when `pitch` is positive: a point at
      // +z moves down by `z * sin(pitch)`, so the sign is flipped here to make
      // "positive pitch = nose up" true, which is what the two targets above
      // assume.
      chassis.rotation.x = -pitch;
      chassis.rotation.z = roll;

      // Her ears ride a beat behind the rest of her: pressed back as she
      // surges, up as she dips. Driven by the springs, so they stop when she does.
      for (const { group, side } of ears) {
        group.rotation.x = clamp((frontVelocity + rearVelocity) * 0.16 - pitch * 2.2, -0.2, 0.2);
        group.rotation.z = side * clamp(frontVelocity * 0.1, -0.1, 0.1);
      }

      // A slow blink now and then, and her eyes happily shut while her door is open.
      blinkClock = (blinkClock + dt) % BLINK_EVERY;
      showEyes(doorOpenAmount > 0.5 || blinkClock > BLINK_EVERY - BLINK_FOR);
    },

    dispose(): void {
      root.traverse((object) => {
        const mesh = object as Partial<Mesh>;
        mesh.geometry?.dispose();
      });
      coatMaterial.dispose();
      trimMaterial.dispose();
      seatMaterial.dispose();
      glassMaterial.dispose();
      eyesOpen?.dispose();
      eyesShut.dispose();
      faceMaterial.dispose();
    },
  };
}

/** The soles of her front paws: the middle of each pad. */
const PAW_PAD = (() => {
  // The furthest-forward skin of the paw, whatever the sculpt makes it.
  const position = PARTS.head.getAttribute('position');
  const tip = new Vector3(0, 0, -Infinity);
  for (let i = 0; i < position.count; i += 1) {
    if (position.getX(i) > WHEEL_X - 0.2 && position.getZ(i) > tip.z) tip.fromBufferAttribute(position, i);
  }
  return { x: WHEEL_X - 0.02, y: tip.y, z: tip.z - 0.02 };
})();

/** Seconds between blinks, and how long one lasts. */
const BLINK_EVERY = 4.3;
const BLINK_FOR = 0.22;

/** Mirrored geometry has its faces backwards; this turns each the right way round. */
function turnInsideOut(geometry: BufferGeometry): void {
  const index = geometry.getIndex();
  if (!index) return;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, a);
  }
}

/** The hub's outer face, out from the wheel's middle. */
const HUB_FACE_X = (() => {
  PARTS.hub.computeBoundingBox();
  return (PARTS.hub.boundingBox?.max.x ?? 0) - 0.012;
})();

/** How far out her flank is at a height and a place along her: the furthest-out skin there. */
function flankAt(coat: BufferGeometry): (y: number, z: number) => number {
  const position = coat.getAttribute('position');
  const index = coat.getIndex();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  return (y, z) => {
    let out = 0;
    for (let i = 0; i < (index?.count ?? 0); i += 3) {
      a.fromBufferAttribute(position, index!.getX(i));
      b.fromBufferAttribute(position, index!.getX(i + 1));
      c.fromBufferAttribute(position, index!.getX(i + 2));
      const area = (b.z - a.z) * (c.y - a.y) - (c.z - a.z) * (b.y - a.y); // flat-ok: a triangle's area, in the bus's own frame
      if (Math.abs(area) < 1e-9) continue;
      const v = ((z - a.z) * (c.y - a.y) - (c.z - a.z) * (y - a.y)) / area; // flat-ok: as above
      const w = ((b.z - a.z) * (y - a.y) - (z - a.z) * (b.y - a.y)) / area; // flat-ok: as above
      if (v < 0 || w < 0 || v + w > 1) continue;
      out = Math.max(out, a.x + v * (b.x - a.x) + w * (c.x - a.x));
    }
    return out;
  };
}

/** What of her front the face's canvas covers, in the chassis's own metres. */
const FACE_WINDOW = { halfWidth: 2.75, bottom: 0.2, top: 4.6 } as const;

/** The face looked at from straight ahead: the canvas is laid on her front, and its plain edge runs round her sides. */
function faceUvs(head: BufferGeometry): BufferAttribute {
  const position = head.getAttribute('position');
  const uv = new BufferAttribute(new Float32Array(position.count * 2), 2);
  for (let i = 0; i < position.count; i += 1) {
    uv.setXY(
      i,
      0.5 + position.getX(i) / (2 * FACE_WINDOW.halfWidth),
      (position.getY(i) - FACE_WINDOW.bottom) / (FACE_WINDOW.top - FACE_WINDOW.bottom),
    );
  }
  return uv;
}

/** Canvas places on her face, from metres on the chassis. */
const faceX = (x: number, size: number): number => size * (0.5 + x / (2 * FACE_WINDOW.halfWidth));
const faceY = (y: number, size: number): number => (size * (FACE_WINDOW.top - y)) / (FACE_WINDOW.top - FACE_WINDOW.bottom);

/**
 * The cat's face, as paint options for the shared painter, so a change to how
 * an eye is drawn reaches the bus too. The whiskers, her tabby marks and the
 * destination board are hers alone and go into the same canvas over it.
 */
const CAT_BUS_FACE_PAINT = {
  size: 512,
  eyeY: 0.45,
  eyeGap: 0.46,
  eyeW: 0.122,
  eyeH: 0.158,
  eyeStyle: 'open',
  iris: PALETTE.markerSky,
  mouth: 'cat',
  mouthW: 0.11,
  mouthDrop: 0.24,
  blush: PALETTE.cheek,
  blushStyle: 'soft',
  blushR: 0.085,
  nose: PALETTE.cheek,
} as const satisfies FacePaintOptions;

/** How fast her fur ruffles, a second of breeze for each metre of road, and the speed past which it goes no faster. */
const RUFFLE = 0.5;
const RUFFLES_AT_MOST = 6;

/** Where a point is on her head, metres, for its fur: round her nose, and out from it over her brow and back along her cheeks. */
const FACE_PLACE = 'vec2(atan(edgeAt.x, edgeAt.y - 1.9) * 1.7, length(edgeAt.xy - vec2(0.0, 1.9)) + 7.7 - edgeAt.z)';
/** GLSL: 1 on the fur of her face, 0 on her eyes, her nose and mouth, and the destination board, whose edges stay plain. */
const FACE_IS_FUR = (() => {
  const { eyeY, eyeGap, eyeW, eyeH, mouthW } = CAT_BUS_FACE_PAINT;
  const round = (x: string, y: number, w: number, h: number): string => `length((vec2(${x}, 1.0 - vMapUv.y) - vec2(0.0, ${y.toFixed(3)})) / vec2(${w.toFixed(3)}, ${h.toFixed(3)}))`;
  const across = 'abs(vMapUv.x - 0.5)';
  return `step(1.0, min(${round(`${across} - ${(eyeGap / 2).toFixed(3)}`, eyeY, eyeW * 0.75, eyeH * 0.75)}, min(${round(across, eyeY + 0.19, mouthW * 0.9, 0.11)}, max(${across} / 0.3, (1.0 - vMapUv.y) / 0.3))))`;
})();

/** Eyes shut for a blink, and for as long as somebody is getting off: a pleased cat's. */
const CAT_BUS_HAPPY_EYES = { eyeStyle: 'closedHappy' } as const satisfies Partial<FacePaintOptions>;

/** The hair on her face, lying outwards from her nose, under everything else painted there. It stops short of the canvas's edge, which is drawn out round her sides. */
function paintFaceFur(ctx: CanvasRenderingContext2D, size: number): void {
  paintHairs(ctx, size, { count: 1500, length: 0.032, width: 0.006, tiles: false }, (x, y) => {
    if (Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) > 0.45) return null;
    return Math.atan2(y - 0.6, x - 0.5);
  });
}

function paintOverFace(ctx: CanvasRenderingContext2D, size: number): void {
  paintTabbyMarks(ctx, size);
  paintWhiskers(ctx, size);
  paintDestinationBoard(ctx, size);
}

/**
 * **The park's name and the route number, on the front of the bus.**
 *
 * Jim, 7 August 2026: *"write 'Land of Good Places' on the front of the bus"*,
 * and then *"also make the bus number 67"*.
 *
 * ## Painted into the bus's own UV map, like the face
 *
 * This goes into the **same canvas as the cat's face**, in the band above its
 * eyes — the cat's forehead, which is where a bus carries its destination board
 * anyway. It is not a second mesh and not a plane hung in front of the
 * bodywork: CLAUDE.md's rule about a worn face applies to any flat appliqué,
 * and a destination board hovering a centimetre off the front is the identical
 * bug wearing a different hat. That bug is fixed on the cat's face in this same
 * change; reintroducing it one band higher would be absurd.
 *
 * One surface, one texture. It cannot come adrift from the face because it *is*
 * the face's canvas, and it cannot crowd it because the band is measured
 * against {@link CAT_BUS_FACE_PAINT}'s own `eyeY` rather than guessed.
 *
 * ## The lettering
 *
 * `"Trebuchet MS"` bold in `PALETTE.ink`, which is what `nameLabelTexture`
 * paints every character's name pill in — the park's existing treatment for
 * canvas lettering rather than a new one invented here. The board is a
 * flat-filled rounded panel with an inked edge and a filled roundel for the
 * number: flat fills and bold outlines per ART_DIRECTION §7, no gradient and no
 * shading anywhere. Set a degree and a half off level, because nothing in this
 * park is plumb and a perfectly square board on a hand-painted toy reads as a
 * decal.
 *
 * Two lines for the destination rather than one: nineteen characters across
 * two-thirds of a cat's forehead sets a line so small that measuring it is
 * embarrassing, and broken in two it is nearly twice the height on the same
 * board.
 *
 * ## On GAME_DESIGN.md's TEXT RULE
 *
 * The rule's floor is a *screen* size, and the mechanism for honouring it on
 * canvas text is `NameLabel`'s — size the billboard in world units so its font
 * lands on `minTextPx()`. That mechanism is not available here, because this is
 * painted on **a bus**: it is as big as the front of a bus, at whatever
 * distance the ride shows it, and scaling it to a screen size would be a
 * destination board that grows and shrinks against its own vehicle.
 *
 * That is not a licence to paint it small. It is drawn as large as the band
 * allows and auto-fitted to the width ({@link fitText}) rather than set at a
 * chosen point size, and `check:cat-bus` reports what it actually says. Worth
 * noting too that the park's name is already carried in DOM text at the minimum
 * size by `Hud`'s park pill — the rule-compliant channel for it ever since
 * every in-world sign was taken out on 28 July 2026 — so this is decoration on
 * top of something that already complies, not a replacement for it.
 */
export const CAT_BUS_DESTINATION = 'Land of Good Places';
export const CAT_BUS_ROUTE_NUMBER = '67';

function paintDestinationBoard(ctx: CanvasRenderingContext2D, size: number): void {
  // The band above the eyes: from metres on her forehead, and never down over them.
  const top = faceY(4.2, size);
  const bottom = Math.min(faceY(3.36, size), size * (CAT_BUS_FACE_PAINT.eyeY - CAT_BUS_FACE_PAINT.eyeH * 0.62));
  const height = bottom - top;
  const left = faceX(-1.55, size);
  const right = faceX(1.55, size);
  ctx.save();
  ctx.translate(size / 2, (top + bottom) / 2);
  ctx.rotate(-0.026);
  ctx.translate(-size / 2, -(top + bottom) / 2);

  const radius = height * 0.28;
  ctx.beginPath();
  ctx.roundRect(left, top, right - left, height, radius);
  ctx.fillStyle = hexToCss(PALETTE.stonePinkLight);
  ctx.fill();
  ctx.strokeStyle = hexToCss(PALETTE.ink);
  ctx.lineWidth = size * 0.008;
  ctx.stroke();

  // The route number, in a roundel at the near end, as a bus carries it.
  const roundelR = height * 0.36;
  const roundelX = left + roundelR + height * 0.12;
  const roundelY = top + height / 2;
  ctx.beginPath();
  ctx.arc(roundelX, roundelY, roundelR, 0, Math.PI * 2);
  ctx.fillStyle = hexToCss(PALETTE.markerLemon);
  ctx.fill();
  ctx.strokeStyle = hexToCss(PALETTE.ink);
  ctx.lineWidth = size * 0.007;
  ctx.stroke();

  ctx.fillStyle = hexToCss(PALETTE.ink);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitText(ctx, CAT_BUS_ROUTE_NUMBER, roundelR * 1.5, roundelR * 1.25);
  ctx.fillText(CAT_BUS_ROUTE_NUMBER, roundelX, roundelY + roundelR * 0.04);

  const textLeft = roundelX + roundelR + height * 0.14;
  const textRight = right - height * 0.12;
  const lines = CAT_BUS_DESTINATION_LINES;
  fitText(ctx, lines[1] ?? '', textRight - textLeft, height * 0.42);
  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillText(lines[i] ?? '', (textLeft + textRight) / 2, top + height * (0.3 + i * 0.42));
  }
  ctx.restore();
}

/** How the destination is broken across the board. Exported so a check can ask. */
export const CAT_BUS_DESTINATION_LINES = ['Land of', 'Good Places'] as const;

/**
 * Sets the largest of the house font that fits `width` and `height`.
 *
 * Auto-fitted rather than set at a chosen point size, so the lettering is as
 * large as the board allows — which is what GAME_DESIGN.md's TEXT RULE asks for
 * on a surface that cannot be scaled to a screen size.
 */
function fitText(ctx: CanvasRenderingContext2D, text: string, width: number, height: number): void {
  const font = (px: number): string => `bold ${px}px "Trebuchet MS", "Segoe UI", sans-serif`;
  let px = height;
  ctx.font = font(px);
  const measured = ctx.measureText(text).width;
  if (measured > width && measured > 0) {
    px = Math.max(1, px * (width / measured));
    ctx.font = font(px);
  }
}

/** Three soft dabs on each cheek, wide where they start and running out to a point. */
function paintTabbyMarks(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.fillStyle = hexToCss(PALETTE.woodDark);
  for (const side of [-1, 1] as const) {
    for (const [x0, y0, x1, y1, wide] of [
      [2.42, 2.95, 1.98, 2.8, 0.1],
      [2.5, 2.6, 2.05, 2.52, 0.1],
    ] as const) {
      const ax = faceX(side * x0, size);
      const ay = faceY(y0, size);
      const bx = faceX(side * x1, size);
      const by = faceY(y1, size);
      const w = wide * size * 0.2;
      ctx.beginPath();
      ctx.moveTo(ax, ay - w);
      ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 - w, bx, by);
      ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + w, ax, ay + w);
      ctx.quadraticCurveTo(ax + side * w, ay, ax, ay - w);
      ctx.fill();
    }
  }
}

function paintWhiskers(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.strokeStyle = hexToCss(PALETTE.ink);
  ctx.lineCap = 'round';
  ctx.lineWidth = size * 0.009;
  ctx.globalAlpha = 0.78;
  for (const side of [-1, 1] as const) {
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(faceX(side * 0.98, size), faceY(1.68 - i * 0.1, size));
      ctx.quadraticCurveTo(
        faceX(side * 1.6, size),
        faceY(1.76 - i * 0.2, size),
        faceX(side * 2.3, size),
        faceY(1.68 - i * 0.34, size),
      );
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
