import {
  Box3,
  Color,
  CylinderGeometry,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Object3D,
  PointLight,
  Quaternion,
  Sphere,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { PALETTE } from '../../core/palette';
import { TAU } from '../../core/mathUtils';
import { castingFrom, LUMP, sphere } from '../../core/detail';
import { GLOW, disposeTree, holdSnow, solid, toonMaterial } from '../../art/style/materials';
import { CAR_COUNT, CAR_KINDS, CAR_PIVOT_Y, carKindAt, type CarKind } from './carPlan';
import type { Sparks } from '../../art/effects/flyingSparks';
import { awayAt, barOpen, type Flyer } from './convoy';
import { FIRE_LEFT_BEHIND, armsOpen, manner, type Manner } from './flight';
import { createCarSwing, type CarSwing } from './carSwing';
import { childIn, petIn, type Rider } from './carRiders';
import { joined, painted, plate, snowed, stood } from './paintedShape';
import { buildCar } from './spaceCars';

/**
 * **The part of the Space Ferris Wheel that goes round**, and the cars on it.
 *
 * One model, drawn twice: on its legs in the park (`wheelProp.ts`), and round
 * her in the ride (`gondola.ts`), where one of these cars is the one she is
 * sitting in. So the rims and rays she looks up
 * at are the ones she saw from the grass.
 *
 * A sun for a hub, its rays for spokes, two orbits for rims with stars on them,
 * and small planets going round the sun.
 *
 * Its frame: the hub in the middle, the axle along `X`, `Y` up, and a car at
 * bearing `a` (0 at the bottom) at `(0, -cos a, sin a)` of the way out.
 *
 * **The cars hang between the two rims, never through one**: the rims stand
 * wider apart than the widest car, and `check:ferris-cars` measures the drawn
 * meshes all the way round at the furthest a car can swing.
 */

/** Metres. Hub to the bars the cars hang from, and hub to each rim along the axle. */
export const WHEEL_RADIUS = 7.75;
export const RIM_HALF_GAP = 2.52;
const RIM_TUBE = 0.42;
/** The bars the cars hang from. */
export const BAR_RADIUS = 0.19;
/** How far out from the middle the axle reaches, to the legs' tops. */
export const AXLE_HALF = 3.85;
/** The furthest anything on the wheel is from the hub. */

/** How far each half of a car's bar swings up to let it go, radians: just past upright. */
const ARMS_WIDE = 1.7;
/** How much of her own car's fire each of the others has. */
const OTHERS_FIRE = 0.4;

/** Three between every two cars, the middle one big. */
const STARS = CAR_COUNT * 3;

export interface SpaceWheel {
  readonly root: Group;
  readonly swing: CarSwing;
  /** Which side of her car she sees the others fly from: 1 or -1. */
  side: number;
  /** Poses everything for `time`; `angleAt` is how far round the wheel is, and `lit` how far its lights are up. `clock`: the ride's own, for the cars that fly and the arms that let them go. */
  update(time: number, angleAt: (time: number) => number, lit: number, clock?: number): void;
  /** Puts it away, its light by name: a light under a hidden wheel is found all the same (`ShaderWarmup.drawEverything`). */
  setVisible(visible: boolean): void;
  /** **What of it a camera cannot see past**, as it is turned now: a ball round each piece, in the world. */
  hides(): { readonly at: Vector3; readonly radius: number }[];
  /** What of it is solid to somebody who has flown up to it: the wheel that turns, as drawn, and each car's body with the frame that carries it. */
  solidParts(): { readonly wheel: Object3D; readonly drawn: readonly Mesh[]; readonly cars: readonly { readonly frame: Object3D; readonly body: BufferGeometry }[] };
  dispose(): void;
}

export interface SpaceWheelOptions {
  /** The ride looks at it from inside a car; the park from the grass. */
  readonly seenFrom: 'the grass' | 'a car';
  /** The car that is not on it: she is in it, and `gondola.ts` draws it. The arms that held it are here. */
  readonly hers?: number;
  /** The other cars fly too (`convoy.ts`): how far up, metres, and on what fire. */
  readonly flight?: { readonly climb: number; readonly fireOf: (kind: CarKind, share: number) => Sparks };
  readonly hubFromPlanetCentre: number;
}

export function createSpaceWheel(options: SpaceWheelOptions): SpaceWheel {
  const { seenFrom, hers = -1, hubFromPlanetCentre, flight } = options;
  const close = seenFrom === 'a car';
  const root = new Group();
  root.name = 'space-wheel';

  const all = Array.from({ length: CAR_COUNT }, (_, car) => car);
  const taken = all.filter((car) => car !== hers);
  const swing = createCarSwing({ radius: WHEEL_RADIUS, hubFromPlanetCentre, cars: taken });

  // --- the wheel -----------------------------------------------------------------
  const wheel = new Group();
  wheel.name = 'wheel';
  // A handle on a driven node: a node carrying `userData` is left live by the
  // browser's static passes (`world/staticFreeze.ts`, `world/staticBatch.ts`).
  wheel.userData.turns = true;
  root.add(wheel);

  const structure = solid(new Mesh(wheelShape(close), toonMaterial(0xffffff, { vertexColors: true })));
  structure.name = 'wheel-structure';
  // It turns, so none stays on it.
  holdSnow(structure.material, 0);
  wheel.add(structure);

  const sun = new Mesh(sunShape(), toonMaterial(0xffffff, { vertexColors: true, glow: 0 }));
  sun.name = 'wheel-sun';
  sun.castShadow = true;
  wheel.add(sun);
  const sunGlow = sun.material.emissive;
  // One real light, at the sun: it has to read as light on what is near it. In the ride too, so
  // that the park has as many lamps there as it has on foot, and wants no shaders of its own.
  const sunLight = new PointLight(PALETTE.fairyWarm, 0, 32, 2);
  root.add(sunLight);

  // In the ride every car's bar is in two halves, each hinged at its rim: open, there is nothing over it.
  const arms = close ? solid(new InstancedMesh(painted(new CylinderGeometry(BAR_RADIUS, BAR_RADIUS, RIM_HALF_GAP, 8), PALETTE.stoneGreyMid, stood([-RIM_HALF_GAP / 2, 0, 0], [0, 0, Math.PI / 2])), structure.material, CAR_COUNT * 2)) : null;
  if (arms) {
    arms.name = 'wheel-arms';
    wheel.add(arms);
  }

  const matrix = new Matrix4();
  const place = new Vector3();
  const turn = new Quaternion();
  const size = new Vector3();
  const axle = new Vector3(1, 0, 0);
  const up = new Vector3(0, 1, 0); // flat-ok: the wheel's own up, in its own frame, which leans with the plot

  const stars = new InstancedMesh(starLamp(), toonMaterial(0xffffff, { glow: GLOW }), STARS * 2);
  stars.name = 'wheel-stars';
  for (let i = 0; i < STARS; i += 1) {
    const a = ((Math.floor(i / 3) + ((i % 3) + 1) / 4) / CAR_COUNT) * TAU;
    const big = i % 3 === 1 ? 1 : 0.62;
    for (const side of [0, 1]) {
      place.set((side ? 1 : -1) * (RIM_HALF_GAP + RIM_TUBE - 0.06), -Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS);
      turn.setFromAxisAngle(up, side ? 0 : Math.PI);
      const lean = new Quaternion().setFromAxisAngle(axle, Math.PI - a);
      stars.setMatrixAt(i * 2 + side, matrix.compose(place, lean.multiply(turn), size.setScalar(big)));
    }
  }
  wheel.add(stars);

  // --- the cars ---------------------------------------------------------------------
  const pivot = new Vector3(0, CAR_PIVOT_Y, 0);
  const paint = toonMaterial(0xffffff, { vertexColors: true, side: 2, glow: 0 });
  holdSnow(paint, 0.8, true);
  const pane = toonMaterial(0xffffff, { vertexColors: true, transparent: true, side: 2 });
  pane.forceSinglePass = true;
  const light = toonMaterial(0xffffff, { vertexColors: true, glow: GLOW });
  const glows = [sunGlow, paint.emissive];

  interface Carried {
    readonly mesh: InstancedMesh;
    readonly cars: readonly number[];
    /** How far it ever reaches from the bar it hangs from, metres. */
    readonly own: number;
    /** Set for somebody who looks about: where they sit. */
    readonly seat: Vector3 | null;
  }
  const carried: Carried[] = [];
  const carry = (name: string, shape: BufferGeometry, material: Material, cars: readonly number[], seat: Vector3 | null, casts: boolean): void => {
    if (cars.length === 0) return;
    const mesh = new InstancedMesh(shape, material, cars.length);
    mesh.name = name;
    mesh.castShadow = casts;
    mesh.receiveShadow = casts;
    shape.computeBoundingSphere();
    const { center, radius } = shape.boundingSphere!;
    const own = radius + (seat ? center.length() + seat.distanceTo(pivot) : center.distanceTo(pivot));
    // Round the whole wheel, wherever it has turned to; `ballsRound` draws it in for the ride.
    mesh.boundingSphere = new Sphere(new Vector3(), WHEEL_RADIUS + own);
    carried.push({ mesh, cars, own, seat });
    root.add(mesh);
  };
  /** Each kind's body as balls, in the car's own frame. */
  const bodyOf = new Map<CarKind, readonly Sphere[]>();
  const drawnBody = new Map<CarKind, BufferGeometry>();
  const ofKind = (cars: readonly number[], kind: CarKind): number[] => cars.filter((car) => carKindAt(car) === kind);
  // From her own car she sees into the two beside it; the rest are drawn as they are from the grass.
  const beside = close ? taken.filter((car) => [1, CAR_COUNT - 1].includes((car - hers + CAR_COUNT) % CAR_COUNT)) : [];
  const plain = taken.filter((car) => !beside.includes(car));
  const seatedAs = (shape: Rider, kinds: readonly CarKind[], label: string): void => {
    const cars = beside.filter((car) => kinds.includes(carKindAt(car)));
    carry(label, snowed(shape.body, 0), paint, cars, shape.seat, true);
    for (const face of shape.faces) carry(`${label}-face`, face.shape, face.material, cars, shape.seat, false);
  };
  for (const kind of CAR_KINDS) {
    for (const near of [true, false]) {
      const cars = ofKind(near ? beside : plain, kind);
      if (cars.length === 0) continue;
      const shapes = buildCar(kind, near ? 24 : 14);
      let body = snowed(shapes.body, 1);
      if (!near) {
        // A child is part of its car: no draw of its own but its face.
        const child = childIn(kind, 'the grass');
        const seated = (shape: BufferGeometry): BufferGeometry => shape.clone().translate(child.seat.x, child.seat.y, child.seat.z);
        body = castingFrom(joined([body, snowed(seated(child.body), 0)]), joined([buildCar(kind, 8, 'the sun').body, seated(roughly(child.body))]));
      }
      const name = near ? `near-car-${kind}` : `car-${kind}`;
      carry(name, body, paint, cars, null, true);
      bodyOf.set(kind, carBalls(body));
      drawnBody.set(kind, body);
      carry(`${name}-lamps`, shapes.lamps, light, cars, null, false);
      carry(`${name}-glass`, shapes.glass, pane, cars, null, false);
      if (near) seatedAs(childIn(kind, 'a car'), [kind], `child-${kind}`);
    }
  }
  if (close) {
    const pets = new Map<string, { rider: Rider; kinds: CarKind[] }>();
    for (const kind of CAR_KINDS) {
      const { kind: name, rider } = petIn(kind);
      const known = pets.get(name);
      if (known) known.kinds.push(kind);
      else pets.set(name, { rider, kinds: [kind] });
    }
    for (const [name, { rider, kinds }] of pets) seatedAs(rider, kinds, `pet-${name}`);
  }
  // Every child's face is the same picture on the same patch.
  const child = childIn('rocket', 'the grass');
  for (const face of child.faces) carry('child-face', face.shape, face.material, plain, child.seat, false);
  for (const { mesh } of carried) if (mesh.name.endsWith('-glass')) mesh.renderOrder = 1;

  // --------------------------------------------------------------------- each frame
  const carAt = Array.from({ length: CAR_COUNT }, () => new Matrix4());
  const seatAt = new Matrix4();
  const hang = new Matrix4().makeTranslation(0, -CAR_PIVOT_Y, 0);
  const whole = new Vector3(1, 1, 1);
  const bulbColour = new Color();
  const warm = new Color(PALETTE.fairyWarm);
  const pink = new Color(PALETTE.fairyPink);
  const off = new Color(PALETTE.markerLemon);

  // --- the cars that fly ---------------------------------------------------------------
  const flyer: Flyer = { x: 0, y: 0, z: 0, hangs: 0, much: 0, burn: 0 };
  const later: Flyer = { ...flyer };
  const moving: Manner = { bob: 0, nod: 0, roll: 0 };
  const tilted = new Euler();
  const wind = new Vector3();
  const aheadOf = (car: number): number => (car - hers + CAR_COUNT) % CAR_COUNT;
  /** One fire for each kind: no two cars of a kind are ever off the wheel at once. */
  const fires = new Map<CarKind, Sparks>();
  for (const kind of flight ? CAR_KINDS : []) {
    const fire = flight!.fireOf(kind, OTHERS_FIRE);
    fire.mesh.matrixAutoUpdate = false;
    fire.mesh.visible = false;
    fires.set(kind, fire);
    root.add(fire.mesh);
  }
  /** Puts `place` and `turn` where that car is flying, and its fire under it. */
  const fly = (car: number, clock: number): void => {
    const kind = carKindAt(car);
    manner(kind, clock, flyer.much, moving);
    place.set(flyer.x, flyer.y + moving.bob, flyer.z);
    turn.setFromEuler(tilted.set(moving.nod - swing.tilt[car]! * flyer.hangs, 0, moving.roll));
    const fire = fires.get(kind);
    if (!fire) return;
    fire.mesh.visible = true;
    fire.mesh.matrix.compose(place, turn, whole).multiply(hang);
    fire.mesh.matrixWorldNeedsUpdate = true;
    fire.setTime(clock);
    // flat-ok: both in the wheel's own frame, up its own middle
    const climbs = awayAt(aheadOf(car), clock + 0.05, wheelPart.side, flight!.climb, WHEEL_RADIUS, later) ? (later.y - flyer.y) / 0.05 : 0;
    fire.burn(flyer.burn, wind.set(0, -Math.max(0, climbs) * FIRE_LEFT_BEHIND, 0));
  };
  /** Draws in the ball round each part to where its cars are now, so that those behind her are not drawn. */
  const ballsRound = (): void => {
    for (const { mesh, cars, own } of carried) {
      const { center } = mesh.boundingSphere!;
      center.setScalar(0);
      for (const car of cars) center.add(place.copy(pivot).applyMatrix4(carAt[car]!));
      center.divideScalar(cars.length);
      let far = 0;
      for (const car of cars) far = Math.max(far, center.distanceTo(place.copy(pivot).applyMatrix4(carAt[car]!)));
      mesh.boundingSphere!.radius = far + own;
    }
  };
  const armsAt = new Float64Array(CAR_COUNT).fill(-1);
  const hinge = new Matrix4();
  /** The two halves of every bar, open for the car that goes or comes. */
  const swingArms = (clock: number): void => {
    if (!arms) return;
    let moved = false;
    for (let car = 0; car < CAR_COUNT; car += 1) {
      const open = car === hers ? armsOpen(clock) : flight ? barOpen(aheadOf(car), clock) : 0;
      if (open === armsAt[car]) continue;
      armsAt[car] = open;
      moved = true;
      const a = (car / CAR_COUNT) * TAU;
      for (const side of [0, 1]) {
        // The place's own `Y` is outward, which is up at the top.
        place.set(side ? RIM_HALF_GAP : -RIM_HALF_GAP, -Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS);
        matrix.compose(place, turn.setFromAxisAngle(axle, Math.PI - a), whole);
        hinge.makeRotationZ((side ? -1 : 1) * open * ARMS_WIDE + (side ? 0 : Math.PI));
        arms.setMatrixAt(car * 2 + side, matrix.multiply(hinge));
      }
    }
    if (moved) arms.instanceMatrix.needsUpdate = true;
  };

  const wheelPart: SpaceWheel = {
    root,
    swing,
    side: 1,
    update(time, angleAt, lit, clock) {
      swing.advanceTo(time, angleAt);
      const angle = angleAt(time);
      for (const fire of fires.values()) fire.mesh.visible = false;
      wheel.rotation.x = -angle;
      for (const car of taken) {
        const a = angle + (car / CAR_COUNT) * TAU;
        place.set(0, -Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS);
        turn.setFromAxisAngle(axle, -swing.tilt[car]!);
        if (flight && clock !== undefined && awayAt(aheadOf(car), clock, wheelPart.side, flight.climb, WHEEL_RADIUS, flyer)) fly(car, clock);
        carAt[car]!.compose(place, turn, whole).multiply(hang);
      }
      if (clock !== undefined) swingArms(clock);
      if (close) ballsRound();
      for (const { mesh, cars, seat } of carried) {
        for (let i = 0; i < cars.length; i += 1) {
          const car = cars[i]!;
          if (!seat) {
            mesh.setMatrixAt(i, carAt[car]!);
            continue;
          }
          // Looking about, each in their own time. From the grass they are part of the car, and still.
          turn.setFromAxisAngle(up, beside.includes(car) ? Math.sin(time * 0.31 + car * 1.9 + seat.z) * 0.35 : 0);
          mesh.setMatrixAt(i, seatAt.compose(seat, turn, whole).premultiply(carAt[car]!));
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
      // Lit after dark: the sun, and a little of the cars' own colours.
      glows[0]!.setScalar(0.12 + 0.7 * lit);
      glows[1]!.setScalar(0.3 * lit);
      sunLight.intensity = lit * 22;
      const chase = time * 2.2;
      for (let i = 0; i < STARS; i += 1) {
        // A wave of brightness round the rim: what makes a ring of lamps a fairground.
        const wave = 0.55 + 0.45 * Math.sin(chase - (i / STARS) * TAU * 3);
        bulbColour.copy(i % 3 === 0 ? pink : warm).multiplyScalar(0.55 + wave * 0.7).lerp(off, 1 - lit);
        stars.setColorAt(i * 2, bulbColour);
        stars.setColorAt(i * 2 + 1, bulbColour);
      }
      if (stars.instanceColor) stars.instanceColor.needsUpdate = true;
    },
    setVisible(visible) {
      root.visible = visible;
      sunLight.visible = visible;
    },
    hides() {
      if (!root.visible) return [];
      root.updateWorldMatrix(true, true);
      const cars = taken.flatMap((car) => bodyOf.get(carKindAt(car))!.map(({ center, radius }) => ({ at: center.clone().applyMatrix4(carAt[car]!).applyMatrix4(root.matrixWorld), radius })));
      return [...cars, ...wheelBalls().map(({ at, radius }) => ({ at: at.applyMatrix4(wheel.matrixWorld), radius }))];
    },
    solidParts() {
      const cars = taken.map((car) => {
        const frame = new Object3D();
        frame.name = `wheel-car-${car}`;
        // The very matrix the car is drawn by.
        frame.matrix = carAt[car]!;
        frame.matrixAutoUpdate = false;
        frame.userData.turns = true;
        root.add(frame);
        return { frame, body: drawnBody.get(carKindAt(car))! };
      });
      return { wheel, drawn: [structure, sun], cars };
    },
    dispose() {
      disposeTree(root);
      stars.dispose();
      for (const { mesh } of carried) mesh.dispose();
      for (const fire of fires.values()) fire.dispose();
      arms?.dispose();
    },
  };
  return wheelPart;
}

/** Hub to the small planets, inside where the cars ever come. */
const ORBIT = 3.5;
/** A ray's half-width at the sun, where it starts, and at the rim. */
const RAY = { from: 1.5, wide: 0.8, narrow: 0.36 } as const;

/** A car as drawn, as balls: three one over another, as wide as it is, and a ring round its foot, which is as wide as its middle. */
function carBalls(body: BufferGeometry): Sphere[] {
  body.computeBoundingBox();
  const { min, max } = body.boundingBox!;
  const wide = Math.max(max.x - min.x, max.z - min.z) / 2;
  const middle = new Vector3((min.x + max.x) / 2, 0, (min.z + max.z) / 2);
  const [low, high] = [min.y + wide * 0.8, max.y - wide * 0.8];
  const foot = Array.from({ length: 8 }, (_, i) => new Vector3(Math.sin((i / 8) * TAU) * wide * 0.55, min.y + wide * 0.3, Math.cos((i / 8) * TAU) * wide * 0.55));
  return [
    ...[low, (low + high) / 2, high].map((y) => new Sphere(new Vector3(0, y, 0).add(middle), wide)),
    ...foot.map((at) => new Sphere(at.add(middle), wide * 0.55)),
  ];
}

/** {@link wheelShape} and the sun as balls in the wheel's own frame, for {@link SpaceWheel.hides}: near enough together that nothing is seen between two. */
function wheelBalls(): { readonly at: Vector3; readonly radius: number }[] {
  const balls: { at: Vector3; radius: number }[] = [];
  const add = (x: number, out: number, a: number, radius: number): void => void balls.push({ at: new Vector3(x, -Math.cos(a) * out, Math.sin(a) * out), radius });
  const ring = (x: number, out: number, tube: number): void => {
    const count = Math.ceil((TAU * out) / (tube * 2));
    for (let i = 0; i < count; i += 1) add(x, out, (i / count) * TAU, tube * 1.4);
  };
  for (const x of [-RIM_HALF_GAP, RIM_HALF_GAP]) {
    ring(x, WHEEL_RADIUS, RIM_TUBE);
    ring(x, ORBIT, 0.3);
    add(x, 0, 0, 2.4);
    for (let i = 0; i < CAR_COUNT; i += 1) {
      for (let out = RAY.from; out < WHEEL_RADIUS; out += RAY.narrow * 2) {
        add(x, out, (i / CAR_COUNT) * TAU, RAY.wide + ((RAY.narrow - RAY.wide) * (out - RAY.from)) / (WHEEL_RADIUS - RAY.from));
      }
    }
  }
  return balls;
}

/** Rims, rays, bars, orbits and the planets on them: everything of the wheel that is only painted. */
function wheelShape(close: boolean): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const flatOn = Math.PI / 2;
  for (const side of [-1, 1]) {
    const x = side * RIM_HALF_GAP;
    parts.push(painted(new TorusGeometry(WHEEL_RADIUS, RIM_TUBE, close ? 9 : 7, close ? 44 : 32), PALETTE.trampolinePad, stood([x, 0, 0], [0, flatOn, 0])));
    // The planets' orbit.
    parts.push(painted(new TorusGeometry(ORBIT, 0.17, close ? 6 : 5, close ? 28 : 20), PALETTE.skyDawnTop, stood([x, 0, 0], [0, flatOn, 0])));
    for (const [turn, size, colour, ringed] of [[0.55, 0.68, PALETTE.markerSky, false], [2.7, 0.82, PALETTE.trampolineRim, true], [4.6, 0.58, PALETTE.markerMint, false]] as const) {
      const at = [x + side * 0.22, -Math.cos(turn) * ORBIT, Math.sin(turn) * ORBIT] as const;
      parts.push(painted(sphere(size, close ? { sides: 12, rings: 6 } : { sides: 8, rings: 4 }), colour, stood([...at], [0, 0, 0], [0.55, 1, 1])));
      if (ringed) parts.push(painted(new TorusGeometry(size * 1.45, 0.17, 5, close ? 18 : 14), PALETTE.markerLemon, stood([...at], [0.35, flatOn - 0.5 * side, 0], [1, 1, 0.6])));
    }
    // The sun's rays: broad at the sun, narrow where they carry a car.
    for (let i = 0; i < CAR_COUNT; i += 1) {
      const ray = plate([[-RAY.wide, RAY.from], [RAY.wide, RAY.from], [RAY.narrow, WHEEL_RADIUS], [-RAY.narrow, WHEEL_RADIUS]], 0.38);
      parts.push(painted(ray, PALETTE.markerLemon, stood([x, 0, 0], [(i / CAR_COUNT) * TAU, 0, 0])));
    }
  }
  // The bars the cars hang from, each with a cap outside the rim.
  for (let i = 0; i < CAR_COUNT; i += 1) {
    const a = (i / CAR_COUNT) * TAU;
    const [y, z] = [-Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS];
    if (!close) parts.push(painted(new CylinderGeometry(BAR_RADIUS, BAR_RADIUS, RIM_HALF_GAP * 2, 8, 1, true), PALETTE.stoneGreyMid, stood([0, y, z], [0, 0, flatOn])));
    for (const side of [-1, 1]) parts.push(painted(new CylinderGeometry(0.6, 0.6, 0.9, 10), PALETTE.slideRail, stood([side * RIM_HALF_GAP, y, z], [0, 0, flatOn])));
  }
  return joined(parts);
}

/** The sun: a pointed face on each side, and a small ball between, so that it hides little of the park under a glass floor. */
function sunShape(): BufferGeometry {
  const parts = [painted(sphere(1, { sides: 10, rings: 5 }), PALETTE.slideChute)];
  const points: [number, number][] = [];
  for (let i = 0; i < CAR_COUNT * 4; i += 1) {
    const r = i % 2 === 0 ? 2.7 : 2;
    const a = ((i + 0.5) / (CAR_COUNT * 4)) * TAU;
    points.push([Math.sin(a) * r, Math.cos(a) * r]);
  }
  for (const side of [-1, 1]) {
    parts.push(painted(plate(points, 0.5), PALETTE.slideChuteDeep, stood([side * RIM_HALF_GAP, 0, 0])));
    parts.push(painted(sphere(1.48, { sides: 14, rings: 6 }), PALETTE.liftFrame, stood([side * (RIM_HALF_GAP + 0.2), 0, 0], [0, 0, 0], [0.32, 1, 1])));
  }
  return joined(parts);
}

/** A star, flat on the rim it is fixed to: nothing is drawn behind it. */
function starLamp(): BufferGeometry {
  const points: [number, number][] = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? 0.95 : 0.5;
    points.push([Math.sin((i / 10) * TAU) * r, Math.cos((i / 10) * TAU) * r]);
  }
  const star = plate(points, 0.3);
  star.translate(0.15, 0, 0);
  return star;
}

/** A child on a bench as her shadow has her: a head and a body, each a little inside hers so she is not in her own shade. */
function roughly(child: BufferGeometry): BufferGeometry {
  const at = child.getAttribute('position');
  const points = Array.from({ length: at.count }, (_, i) => new Vector3().fromBufferAttribute(at, i));
  const whole = new Box3().setFromPoints(points);
  const neck = whole.min.y + (whole.max.y - whole.min.y) * 0.5; // flat-ok: the child's own model, in its own frame
  return joined([true, false].map((head) => {
    const part = new Box3().setFromPoints(points.filter(({ y }) => y >= neck === head));
    const middle = part.getCenter(new Vector3());
    const size = part.getSize(new Vector3()).multiplyScalar(0.42);
    return painted(sphere(1, LUMP), PALETTE.ink, new Matrix4().compose(middle, new Quaternion(), size));
  }));
}
