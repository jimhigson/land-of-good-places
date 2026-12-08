/**
 * **What moves indoors is solid as drawn, wherever it has moved to** (#891
 * step 5): the owl, the secret shelf's leaf, the tortoise ride and Noodle's
 * head, each one solid posed by its own drawing at every step; and the
 * reptile keeper, solid where she stands. (The train has `train.mts`.)
 *
 * 1. **On its drawing, at rest.** From eight bearings at three heights, a
 *    ray at the drawing's middle: the solid must be met no further in than
 *    the drawing (`COVER`). And not further out than its shape says: a
 *    `'hull'` or a `'box'` within `COVER` of that shape made afresh here from
 *    the drawing's vertices (three's `ConvexGeometry` of them, or of the
 *    tightest box round them in the first piece's frame) — a hull fills
 *    under a tortoise's shell, a box closes a bookcase's open front; the
 *    owl's capsule within `BULGE` of her drawing. Rays the drawing does not
 *    meet are not counted.
 * 2. **With its drawing, moving.** Each mover is moved the way the game moves
 *    it — the owl flown from her desk to the story chair, the shelf swung
 *    open and shut, the tortoise walked round its lap, Noodle's head lifted
 *    and turned — and the physics stepped after each move as `Game.tick`
 *    steps it. Its solid's pose must be its drawing's.
 * 3. **Walked at.** She is walked at each from eight bearings: her body
 *    (2 cm slimmer) must never be inside one.
 * 4. **Noodle turns into her.** She is stood at every spot round Noodle's
 *    kerb near the head, and the head lifts, hops and turns to watch her for
 *    three seconds: she must not end inside it, and must then walk a metre
 *    away on one of eight bearings — counted only where she could do that
 *    before the head moved.
 * 5. **The lifts' doors**, every alcove in the hotel and the castle: every
 *    sliding leaf is a moving solid. Shut, she is walked from 2.5 m in front
 *    of the doorway at the car's middle and must stop short of the doorway;
 *    open, the same walk must take her into the car; half open, each leaf's
 *    solid must be on its drawing. How many
 *    were shoved aside is reported.
 *
 * Controls, run first. Under a control a line passes when the instrument
 * failed as it must, so a control exits 0 only if every one did:
 * - `--control=sensor`: every solid probed is made a sensor — still there to
 *   be found, no longer solid. Section 1's rays must all miss, section 3's
 *   walks must get inside at least once for each that she reaches, in
 *   section 4 she is stood in the head's middle, where she must stay inside,
 *   and in section 5 she must walk through every lift's shut doors.
 * - `--control=unposed`: sections 2 and 5 step the world without posing what
 *   moves, so every moved pose must be left behind, and no lift's doors,
 *   drawn open, may let her into its car.
 * - `--control=shape`: section 1 measures each hull against the drawing's
 *   tightest box and each box against its hull, so every one must be off
 *   its shape.
 *
 * Seed 5 (the harness's default park).
 */
import '../headless-canvas.mjs';
import { Box3, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Raycaster, Vector3, type Object3D } from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { drawnPieces } from '../../src/physics/solids.ts';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z } from '../../src/world/reptileHouse/layout.ts';
import type { Mover } from '../../src/physics/Physics.ts';
import type { Collider } from '@dimforge/rapier3d-compat';

const CONTROL = process.argv.find((a) => a.startsWith('--control='))?.split('=')[1] as 'sensor' | 'unposed' | 'shape' | undefined;
const DT = 1 / 60;
/** How far inside the drawing the solid may first be met, metres. */
const COVER = 0.03;
/** How far in front of the owl's drawing her capsule may first be met, metres. */
const BULGE = 0.35;

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
const R = physics.R;
physics.flush();

interface Owl {
  readonly handle: { readonly root: Object3D };
  readonly flightProgress: number;
  readonly perched: boolean;
  flyTo(home: boolean): void;
  snapHome(): void;
}
interface Shelf {
  readonly leaf: Object3D;
  openInstantly(): void;
  closeInstantly(): void;
}
const library = (park.world.library as unknown as { room: { owl: Owl; secretShelf: Shelf } | null }).room;
const hall = (park.world.reptileHouse as unknown as { hall: { ride: unknown; exhibits: unknown } | null }).hall;
if (!library || !hall) throw new Error('the library room or the reptile hall was not furnished');
const owl = library.owl;
const shelf = library.secretShelf;
const ride = hall.ride as { tortoise: { root: Object3D }; place(along: number): void; length: number };
const exhibits = hall.exhibits as {
  noodle: { head: Object3D } | null;
  noodleLift: number;
  tailTickle: number;
  update(dt: number, elapsed: number, player: { x: number; z: number } | null): void;
};
const noodle = exhibits.noodle;
if (!noodle) throw new Error('Noodle is not in the hall');

/**
 * Its shape made afresh from what is drawn, as a mesh to cast at: every
 * vertex shrink-wrapped, or the tightest box round them in the first piece's
 * frame (`physics/solids.ts` says that is what each is).
 */
function shapeOf(drawing: Object3D, shape: 'hull' | 'box'): Mesh {
  const pieces = drawnPieces(drawing);
  const vertices: Vector3[] = [];
  for (const piece of pieces) {
    const position = piece.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) vertices.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(piece.matrix));
  }
  if (shape === 'box') {
    const frame = new Matrix4();
    const at = new Vector3();
    const turn = new Quaternion();
    pieces[0]!.matrix.decompose(at, turn, new Vector3());
    frame.compose(at, turn, new Vector3(1, 1, 1));
    const toFrame = frame.clone().invert();
    const tight = new Box3();
    for (const v of vertices) tight.expandByPoint(v.clone().applyMatrix4(toFrame));
    vertices.length = 0;
    // flat-ok: the box's corners in the first piece's own frame, taken back through it — not the world's up
    for (const x of [tight.min.x, tight.max.x]) for (const y of [tight.min.y, tight.max.y]) for (const z of [tight.min.z, tight.max.z]) vertices.push(new Vector3(x, y, z).applyMatrix4(frame));
  }
  const mesh = new Mesh(new ConvexGeometry(vertices), new MeshBasicMaterial());
  mesh.material.side = 2; // both sides: a ray from outside meets its near face either way round
  mesh.updateMatrixWorld(true);
  return mesh;
}

/** Every collider by what it is. */
const byWhat = new Map<string, Collider[]>();
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  if (/^(child|companion): /.test(what)) c.setEnabled(false);
  byWhat.set(what, [...(byWhat.get(what) ?? []), c]);
});
const moverNamed = (what: string): Mover => {
  const collider = byWhat.get(what)?.[0];
  const mover = collider ? physics.moverOf(collider) : undefined;
  if (!mover) throw new Error(`no mover called '${what}'`);
  return mover;
};

interface Probed {
  readonly what: string;
  readonly drawing: Object3D;
  readonly colliders: readonly Collider[];
  readonly mover: Mover | null;
  /** The shape its solid was made as: section 1 rebuilds it from the drawing to measure against. */
  readonly shape: 'hull' | 'box' | 'capsule';
  /** Moves it the way the game does, one named pose at a time. */
  readonly poses: readonly { readonly name: string; readonly set: () => void }[];
}

const flyFor = (seconds: number) => () => {
  const flight = owl as unknown as { updateFlight(dt: number, elapsed: number): void };
  for (let t = 0; t < seconds; t += DT) flight.updateFlight(DT, t);
};
const owlMover = moverNamed('the owl');
const shelfMover = moverNamed('the secret shelf');
const rideMover = moverNamed('the tortoise ride');
const headMover = moverNamed("Noodle's head");
const swing = (angle: number) => () => (shelf as unknown as { setAngle(a: number): void }).setAngle(angle);
const lap = (share: number) => () => (ride as unknown as { place(along: number): void }).place(ride.length * share);
const headFor = (seconds: number, watching: { x: number; z: number }) => () => {
  exhibits.noodleLift = 1.6;
  exhibits.tailTickle = seconds;
  for (let t = 0; t < seconds; t += DT) exhibits.update(DT, t, watching);
};
const keeper = byWhat.get('the keeper') ?? [];
const keeperDrawing = (hall as unknown as { stall: { keeper: { root: Object3D } } }).stall?.keeper?.root;

const probed: Probed[] = [
  {
    what: 'the owl',
    drawing: owl.handle.root,
    colliders: owlMover.colliders,
    mover: owlMover,
    shape: 'capsule',
    poses: [
      { name: 'taking off', set: () => (owl.flyTo(false), flyFor(0.6)()) },
      { name: 'in the air', set: flyFor(1.2) },
      { name: 'coming down', set: flyFor(1.2) },
      { name: 'on the story chair', set: flyFor(6) },
    ],
  },
  {
    what: 'the secret shelf',
    drawing: shelf.leaf,
    colliders: shelfMover.colliders,
    mover: shelfMover,
    shape: 'box',
    poses: [
      { name: 'a third open', set: swing(Math.PI / 6) },
      { name: 'two thirds open', set: swing(Math.PI / 3) },
      // Not shut again: that is where it was built, so a solid never posed would pass there.
      { name: 'open', set: swing(Math.PI / 2) },
    ],
  },
  {
    what: 'the tortoise ride',
    drawing: ride.tortoise.root,
    colliders: rideMover.colliders,
    mover: rideMover,
    shape: 'hull',
    poses: [0.15, 0.4, 0.65, 0.9].map((share) => ({ name: `${Math.round(share * 100)}% round its lap`, set: lap(share) })),
  },
  {
    what: "Noodle's head",
    drawing: noodle.head,
    colliders: headMover.colliders,
    mover: headMover,
    shape: 'hull',
    poses: [
      { name: 'lifted, watching the stand', set: headFor(0.5, { x: 20, z: 20 }) },
      { name: 'hopping, watching the left', set: headFor(0.6, { x: -20, z: 0 }) },
      { name: 'settled', set: headFor(3, { x: 0, z: 0 }) },
    ],
  },
  ...(keeperDrawing ? [{ what: 'the keeper', drawing: keeperDrawing, colliders: keeper, mover: null, shape: 'hull' as const, poses: [] }] : []),
];
if (!keeperDrawing || keeper.length === 0) console.log("NOTE: the keeper has no drawing or no solid to probe");

const liftDoors = [...(byWhat.get('hotel lift door') ?? []), ...(byWhat.get('castle lift door') ?? [])];
const probedColliders = new Set([...probed.flatMap((p) => p.colliders.map((c) => c.handle)), ...liftDoors.map((c) => c.handle)]);
if (CONTROL === 'sensor') for (const c of [...probed.flatMap((p) => p.colliders), ...liftDoors]) c.setSensor(true);
physics.step();

let failures = 0;
const line = (ok: boolean, text: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
};

// ------------------------------------------------------------ 1. on its drawing
console.log('\n1. on its drawing, at rest (rays from 8 bearings at 3 heights)');
const raycaster = new Raycaster();
const box = new Box3();
const middle = new Vector3();
const from = new Vector3();
const along = new Vector3();
for (const p of probed) {
  p.drawing.updateWorldMatrix(true, true);
  box.setFromObject(p.drawing).getCenter(middle);
  const reach = box.getSize(new Vector3()).length() + 2;
  let met = 0;
  let missed = 0;
  let deepest = -Infinity;
  let proudest = -Infinity;
  let offShape = 0;
  const referenceShape = CONTROL === 'shape' ? (p.shape === 'hull' ? 'box' : 'hull') : p.shape;
  const reference = referenceShape === 'capsule' ? null : shapeOf(p.drawing, referenceShape);
  const own = new Set(p.colliders.map((c) => c.handle));
  // What is drawn of it: its meshes, seen (a sprite over the owl, a twinkle, is no part of her).
  const meshes: Mesh[] = [];
  p.drawing.traverseVisible((o) => {
    if ((o as Mesh).isMesh) meshes.push(o as Mesh);
  });
  for (const share of [0.25, 0.5, 0.75]) {
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2;
      along.set(-Math.sin(a), 0, -Math.cos(a));
      // flat-ok: the library and the reptile hall are flat spaces off the sphere, up is +Y
      from.set(middle.x + Math.sin(a) * reach, box.min.y + (box.max.y - box.min.y) * share, middle.z + Math.cos(a) * reach);
      raycaster.set(from, along);
      raycaster.far = reach * 2;
      const drawn = raycaster.intersectObjects(meshes, false)[0];
      if (!drawn) continue;
      const hit = physics.world.castRay(new R.Ray(from, along), reach * 2, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c) => own.has(c.handle));
      if (!hit) {
        missed += 1;
        continue;
      }
      met += 1;
      deepest = Math.max(deepest, hit.timeOfImpact - drawn.distance);
      proudest = Math.max(proudest, drawn.distance - hit.timeOfImpact);
      const shaped = reference ? raycaster.intersectObject(reference, false)[0] : undefined;
      if (shaped) offShape = Math.max(offShape, Math.abs(shaped.distance - hit.timeOfImpact));
      else if (reference) offShape = Infinity;
    }
  }
  const fits = reference ? offShape <= COVER : proudest <= BULGE;
  const ok = met > 0 && missed === 0 && deepest <= COVER && fits;
  const against = reference ? `within ${offShape.toFixed(3)} m of the ${referenceShape} made from the drawing (≤ ${COVER})` : `${proudest.toFixed(3)} m in front of the drawing at most (≤ ${BULGE})`;
  const wanted = CONTROL === 'sensor' ? met === 0 : CONTROL === 'shape' && reference ? !fits : ok;
  line(wanted, `${p.what}: met ${met}, missed ${missed}; never more than ${Math.max(0, deepest).toFixed(3)} m inside the drawing (≤ ${COVER}); ${against}`);
}

// ------------------------------------------------------------ 2. with its drawing
console.log('\n2. with its drawing, moving');
const drawnAt = new Vector3();
const drawnTurn = new Quaternion();
const scale = new Vector3();
for (const p of probed) {
  if (!p.mover) continue;
  const body = p.mover.body;
  for (const pose of p.poses) {
    pose.set();
    if (CONTROL === 'unposed') physics.stepWorld();
    else physics.step();
    p.drawing.updateWorldMatrix(true, false);
    p.drawing.matrixWorld.decompose(drawnAt, drawnTurn, scale);
    const t = body.translation();
    const r = body.rotation();
    // flat-ok: a full 3-D distance between two points, no height in it
    const off = Math.hypot(t.x - drawnAt.x, t.y - drawnAt.y, t.z - drawnAt.z);
    const turned = 2 * Math.acos(Math.min(1, Math.abs(r.x * drawnTurn.x + r.y * drawnTurn.y + r.z * drawnTurn.z + r.w * drawnTurn.w)));
    const ok = off < 0.001 && turned < 0.001;
    line(CONTROL === 'unposed' ? !ok : ok, `${p.what}, ${pose.name}: its solid ${(off * 1000).toFixed(1)} mm and ${((turned * 180) / Math.PI).toFixed(2)}° from its drawing`);
  }
}
// Back at rest for the walks: the owl home, the shelf shut, the tortoise parked, Noodle settled.
owl.snapHome();
shelf.closeInstantly();
ride.place(0);
headFor(3, { x: 0, z: 0 })();
physics.step();

// ------------------------------------------------------------ 3. walked at
console.log('\n3. walked at, from 8 bearings');
const her = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
const herCollider = (her as unknown as { collider: Collider }).collider;
const slim = new R.Capsule((herCollider.shape as unknown as { halfHeight: number }).halfHeight, PLAYER_RADIUS - 0.02);
/** Which probed solid is her body, 2 cm slimmer, inside? Sensors too: the control's are still there to be found. */
function insideOf(): string | null {
  let what: string | null = null;
  physics.world.intersectionsWithShape(herCollider.translation(), herCollider.rotation(), slim, (c) => {
    if (probedColliders.has(c.handle)) what = physics.infoOf(c)?.what ?? '?';
    return what === null;
  });
  return what;
}
for (const p of probed) {
  p.drawing.updateWorldMatrix(true, true);
  box.setFromObject(p.drawing).getCenter(middle);
  const start = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2 + PLAYER_RADIUS + 1.2;
  let tries = 0;
  let inside = 0;
  let near = 0;
  let noStart = 0;
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2;
    // flat-ok: the library and the reptile hall are flat spaces off the sphere, up is +Y
    const spot = her.standingSpot(middle.x + Math.sin(a) * start, box.min.y + 0.5, middle.z + Math.cos(a) * start, 1.5);
    if (!spot) {
      noStart += 1;
      continue;
    }
    her.place(spot.x, spot.y, spot.z);
    tries += 1;
    let went = false;
    let closest = Infinity;
    for (let t = 0; t < 3; t += DT) {
      const dx = middle.x - her.feet.x;
      const dz = middle.z - her.feet.z;
      const d = Math.hypot(dx, dz) || 1;
      her.velocity.set((dx / d) * 4, her.velocity.y, (dz / d) * 4);
      her.move(DT);
      physics.step();
      closest = Math.min(closest, d);
      if (insideOf() === p.what) went = true;
    }
    if (went) inside += 1;
    if (closest < start - 1) near += 1;
  }
  const text = `${p.what}: ${tries} walks (${noStart} with nowhere to start), ${inside} got inside it, ${near} got within a metre of where they started`;
  if (CONTROL === 'sensor') line(near === 0 || inside > 0, text);
  else line(inside === 0, text);
}

// ------------------------------------------------------------ 4. Noodle turns into her
console.log("\n4. Noodle's head lifts, hops and turns to watch her");
noodle.head.updateWorldMatrix(true, true);
box.setFromObject(noodle.head).getCenter(middle);
let stood = 0;
let stuck = 0;
let shoved = 0;
let stayedIn = 0;
let boxedIn = 0;
const stuckNotes: string[] = [];
/** Noodle settled: no lift, no hop, looking ahead. */
const settle = (): void => {
  exhibits.noodleLift = 0;
  exhibits.tailTickle = 0;
  for (let t = 0; t < 3; t += DT) exhibits.update(DT, t, null);
  physics.step();
};
/**
 * Can she get away from where she stands? Walked a second on each of eight
 * bearings from here: the furthest she got, and whether she is inside the
 * head here. Leaves her where she was.
 */
function walkAway(): { away: number; inHead: boolean } {
  const inHead = insideOf() === "Noodle's head";
  const here = her.feet.clone();
  let away = 0;
  for (let k = 0; k < 8 && away < 0.9; k += 1) {
    const a = (k / 8) * Math.PI * 2;
    her.place(here.x, here.y, here.z);
    for (let t = 0; t < 1; t += DT) {
      her.velocity.set(Math.sin(a) * 2, her.velocity.y, Math.cos(a) * 2);
      her.move(DT);
      physics.step();
    }
    away = Math.max(away, Math.hypot(her.feet.x - here.x, her.feet.z - here.z));
  }
  her.place(here.x, here.y, here.z);
  return { away, inHead };
}
for (let k = 0; k < 24; k += 1) {
  const a = (k / 24) * Math.PI * 2;
  for (const out of [0.9, 1.4, 2]) {
    if (CONTROL === 'sensor') {
      if (out !== 0.9) continue;
      // flat-ok: the reptile hall is a flat space off the sphere, up is +Y
      her.place(middle.x, box.min.y, middle.z);
    } else {
      // flat-ok: the reptile hall is a flat space off the sphere, up is +Y
      const spot = her.standingSpot(middle.x + Math.sin(a) * out, box.min.y + 0.5, middle.z + Math.cos(a) * out, 0.3);
      if (!spot) continue;
      // First, with the head still: could she walk away from here at all?
      settle();
      her.place(spot.x, spot.y, spot.z);
      if (walkAway().away < 0.9) {
        boxedIn += 1;
        continue;
      }
      her.place(spot.x, spot.y, spot.z);
    }
    stood += 1;
    const was = her.feet.clone();
    for (let t = 0; t < 3; t += DT) {
      her.velocity.set(0, her.velocity.y, 0);
      her.move(DT);
      exhibits.noodleLift = t < DT ? 1.6 : exhibits.noodleLift;
      exhibits.tailTickle = 3 - t;
      exhibits.update(DT, t, { x: her.feet.x - REPTILE_HOUSE_ORIGIN_X, z: her.feet.z - REPTILE_HOUSE_ORIGIN_Z });
      physics.step();
    }
    if (Math.hypot(her.feet.x - was.x, her.feet.z - was.z) > 0.02) shoved += 1;
    if (CONTROL === 'sensor') {
      if (insideOf() === "Noodle's head") stayedIn += 1;
      continue;
    }
    // Then away, a metre, as she could before it moved.
    const at = her.feet.clone();
    const { away, inHead } = walkAway();
    if (inHead || away < 0.9) {
      stuck += 1;
      if (stuckNotes.length < 6) stuckNotes.push(`(${at.x.toFixed(2)}, ${at.z.toFixed(2)}): ${inHead ? 'inside the head' : `walked only ${away.toFixed(2)} m away`}`);
    }
  }
}
if (CONTROL === 'sensor') line(stood > 0 && stayedIn === stood, `stood in the head's middle ${stood} times; stayed inside it ${stayedIn}`);
else line(stood > 0 && stuck === 0, `stood beside the head ${stood} times where she could walk away before it moved (${boxedIn} more where she could not); shoved aside ${shoved}; stuck after ${stuck}${stuckNotes.length ? ` — ${stuckNotes.join('; ')}` : ''}`);

// And where she is asked to stand to say hi: does the head looking at her move her off it?
const zones = (park.world.reptileHouse as unknown as { inside: boolean; interactZones(): { id: string; standX: number; standZ: number; y: number }[] });
const wasInside = zones.inside;
zones.inside = true;
const hi = zones.interactZones().find((zone) => zone.id === 'reptile:noodle');
zones.inside = wasInside;
if (!hi) line(false, "Noodle's Say hi zone was not found");
else if (CONTROL !== 'sensor') {
  settle();
  const spot = her.standingSpot(hi.standX, REPTILE_HOUSE_FLOOR_Y + 0.3, hi.standZ, 0.5);
  if (!spot) line(false, `nowhere to stand at Noodle's stand spot (${hi.standX.toFixed(2)}, ${hi.standZ.toFixed(2)})`);
  else {
    her.place(spot.x, spot.y, spot.z);
    for (let t = 0; t < 3; t += DT) {
      her.velocity.set(0, her.velocity.y, 0);
      her.move(DT);
      exhibits.noodleLift = t < DT ? 1.6 : exhibits.noodleLift;
      exhibits.tailTickle = 3 - t;
      exhibits.update(DT, t, { x: her.feet.x - REPTILE_HOUSE_ORIGIN_X, z: her.feet.z - REPTILE_HOUSE_ORIGIN_Z });
      physics.step();
    }
    const moved = Math.hypot(her.feet.x - spot.x, her.feet.z - spot.z);
    line(moved < 0.02, `at Noodle's Say hi spot (${hi.standX.toFixed(2)}, ${hi.standZ.toFixed(2)}), ${Math.hypot(spot.x - middle.x, spot.z - middle.z).toFixed(2)} m from her head: moved ${moved.toFixed(3)} m while the head lifted, hopped and turned to her`);
  }
}

// ------------------------------------------------------------ 5. the lifts' doors
console.log("\n5. the lifts' doors");
interface Alcove {
  readonly root: Object3D;
  readonly leaves: readonly Object3D[];
  setOpen(open01: number): void;
}
const hotelAlcoves = (park.world.hotel as unknown as { interior: { alcoves: { room: { floorLabel: string }; alcove: Alcove }[] } | null }).interior?.alcoves ?? [];
const castleAlcoves = (park.world.building as unknown as { liftAlcoves: Alcove[] }).liftAlcoves;
const alcoves = [
  ...hotelAlcoves.map(({ room, alcove }) => ({ name: `the hotel's ${room.floorLabel} lift`, alcove })),
  ...castleAlcoves.map((alcove, index) => ({ name: `the castle's floor ${index} lift`, alcove })),
];
const leafCount = alcoves.reduce((n, { alcove }) => n + alcove.leaves.length, 0);
const moverLeaves = alcoves.reduce((n, { alcove }) => n + alcove.leaves.filter((leaf) => liftDoors.some((c) => physics.moverOf(c)?.object === leaf)).length, 0);
line(alcoves.length > 0 && moverLeaves === leafCount, `${alcoves.length} lift alcoves (${hotelAlcoves.length} in the hotel, ${castleAlcoves.length} in the castle): ${moverLeaves} of ${leafCount} sliding leaves are moving solids`);
const stepLift = (): void => (CONTROL === 'unposed' ? physics.stepWorld() : physics.step());
const centre = new Vector3();
for (const { name, alcove } of alcoves) {
  const floor = alcove.root.getObjectByName('lift-car-floor');
  if (!floor) {
    line(false, `${name}: no car floor`);
    continue;
  }
  alcove.root.updateWorldMatrix(true, true);
  box.setFromObject(floor).getCenter(centre);
  // The doorway: between the two leaves, shut. In: from there to the car's middle, in plan.
  alcove.setOpen(0);
  stepLift();
  const doorway = new Vector3();
  for (const leaf of alcove.leaves) doorway.add(leaf.getWorldPosition(new Vector3()).multiplyScalar(1 / alcove.leaves.length));
  const inX = centre.x - doorway.x;
  const inZ = centre.z - doorway.z;
  const inLength = Math.hypot(inX, inZ) || 1;
  /** Walked from 2.5 m out at the car's middle: how far past the doorway she got (negative: short of it). */
  const walkIn = (): number | null => {
    // flat-ok: the hotel's rooms and the castle's floors are flat spaces off the sphere, up is +Y
    const spot = her.standingSpot(doorway.x - (inX / inLength) * 2.5, box.max.y + 0.3, doorway.z - (inZ / inLength) * 2.5, 0.6);
    if (!spot) return null;
    her.place(spot.x, spot.y, spot.z);
    for (let t = 0; t < 3; t += DT) {
      const dx = centre.x - her.feet.x;
      const dz = centre.z - her.feet.z;
      const d = Math.hypot(dx, dz) || 1;
      her.velocity.set((dx / d) * 2.5, her.velocity.y, (dz / d) * 2.5);
      her.move(DT);
      stepLift();
    }
    return ((her.feet.x - doorway.x) * inX + (her.feet.z - doorway.z) * inZ) / inLength;
  };
  const shut = walkIn();
  alcove.setOpen(1);
  stepLift();
  const open = walkIn();
  alcove.setOpen(0.5);
  stepLift();
  let worst = 0;
  for (const leaf of alcove.leaves) {
    const mover = liftDoors.map((c) => physics.moverOf(c)).find((m) => m?.object === leaf);
    if (!mover) continue;
    leaf.updateWorldMatrix(true, false);
    leaf.matrixWorld.decompose(drawnAt, drawnTurn, scale);
    const t = mover.body.translation();
    // flat-ok: a full 3-D distance between two points, no height in it
    worst = Math.max(worst, Math.hypot(t.x - drawnAt.x, t.y - drawnAt.y, t.z - drawnAt.z));
  }
  alcove.setOpen(0);
  stepLift();
  if (shut === null || open === null) {
    line(false, `${name}: nowhere to stand in front of the doors`);
    continue;
  }
  const shutOk = shut < 0;
  const openOk = open > 0.8;
  const halfOk = worst < 0.001;
  const ok = CONTROL === 'sensor' ? !shutOk : CONTROL === 'unposed' ? !openOk && !halfOk : shutOk && openOk && halfOk;
  line(ok, `${name}: shut, she stopped ${shut < 0 ? `${(-shut).toFixed(2)} m short of` : `${shut.toFixed(2)} m past`} the doorway; open, ${open.toFixed(2)} m past it; half open, the leaves' solids ${(worst * 1000).toFixed(1)} mm from their drawings`);
}

console.log(`\n${CONTROL ? `CONTROL (${CONTROL}): ` : ''}${failures} failing`);
process.exitCode = failures > 0 ? 1 : 0;
