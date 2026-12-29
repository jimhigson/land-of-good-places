import {
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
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
import { sphere } from '../../core/detail';
import { GLOW, disposeTree, solid, toonMaterial } from '../../art/style/materials';
import { CAR_COUNT, CAR_KINDS, CAR_PIVOT_Y, carKindAt, type CarKind } from './carPlan';
import { createCarSwing, type CarSwing } from './carSwing';
import { childIn, petIn, type Rider } from './carRiders';
import { joined, painted, plate, stood } from './paintedShape';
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
const WHEEL_REACH = WHEEL_RADIUS + CAR_PIVOT_Y + 0.9;

/** How far each half of her car's bar swings up, radians: just past upright. */
const ARMS_WIDE = 1.7;

/** Three between every two cars, the middle one big. */
const STARS = CAR_COUNT * 3;

export interface SpaceWheel {
  readonly root: Group;
  readonly swing: CarSwing;
  /** Poses everything for `time`; `angleAt` is how far round the wheel is, and `lit` how far its lights are up. */
  update(time: number, angleAt: (time: number) => number, lit: number): void;
  /** Puts it away, its light by name: a light under a hidden wheel is found all the same (`ShaderWarmup.drawEverything`). */
  setVisible(visible: boolean): void;
  /** Swings the arms that hold her car up and out of its way: 0 to 1. */
  openArms(open: number): void;
  dispose(): void;
}

export interface SpaceWheelOptions {
  /** The ride looks at it from inside a car; the park from the grass. */
  readonly seenFrom: 'the grass' | 'a car';
  /** The car that is not on it: she is in it, and `gondola.ts` draws it. The arms that held it are here. */
  readonly hers?: number;
  readonly hubFromPlanetCentre: number;
}

export function createSpaceWheel(options: SpaceWheelOptions): SpaceWheel {
  const { seenFrom, hers = -1, hubFromPlanetCentre } = options;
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

  const structure = solid(new Mesh(wheelShape(close, hers), toonMaterial(0xffffff, { vertexColors: true })));
  structure.name = 'wheel-structure';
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

  // Her car's bar, in two halves, each hinged at its rim: open, there is nothing over her.
  const arms: Mesh[] = [];
  if (hers >= 0) {
    const a = (hers / CAR_COUNT) * TAU;
    const slot = new Group();
    slot.position.set(0, -Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS);
    // Its `Y` is outward, which is up when she is at the top.
    slot.rotation.x = Math.PI - a;
    wheel.add(slot);
    for (const side of [-1, 1]) {
      const arm = solid(new Mesh(painted(new CylinderGeometry(BAR_RADIUS, BAR_RADIUS, RIM_HALF_GAP, 8), PALETTE.stoneGreyMid, stood([(-side * RIM_HALF_GAP) / 2, 0, 0], [0, 0, Math.PI / 2])), structure.material));
      arm.name = 'wheel-arm';
      arm.position.x = side * RIM_HALF_GAP;
      slot.add(arm);
      arms.push(arm);
    }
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
  const reach = new Sphere(new Vector3(), WHEEL_REACH);
  const paint = toonMaterial(0xffffff, { vertexColors: true, side: 2, glow: 0 });
  const pane = toonMaterial(0xffffff, { vertexColors: true, transparent: true, side: 2 });
  pane.forceSinglePass = true;
  const light = toonMaterial(0xffffff, { vertexColors: true, glow: GLOW });
  const glows = [sunGlow, paint.emissive];

  interface Carried {
    readonly mesh: InstancedMesh;
    readonly cars: readonly number[];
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
    // The cars are posed every frame; none is ever further out than this.
    mesh.boundingSphere = reach.clone();
    carried.push({ mesh, cars, seat });
    root.add(mesh);
  };
  const ofKind = (cars: readonly number[], kind: CarKind): number[] => cars.filter((car) => carKindAt(car) === kind);
  // From her own car she sees into the two beside it; the rest are drawn as they are from the grass.
  const beside = close ? taken.filter((car) => [1, CAR_COUNT - 1].includes((car - hers + CAR_COUNT) % CAR_COUNT)) : [];
  const plain = taken.filter((car) => !beside.includes(car));
  const seatedAs = (shape: Rider, kinds: readonly CarKind[], label: string): void => {
    const cars = beside.filter((car) => kinds.includes(carKindAt(car)));
    carry(label, shape.body, paint, cars, shape.seat, true);
    for (const face of shape.faces) carry(`${label}-face`, face.shape, face.material, cars, shape.seat, false);
  };
  for (const kind of CAR_KINDS) {
    for (const near of [true, false]) {
      const cars = ofKind(near ? beside : plain, kind);
      if (cars.length === 0) continue;
      const shapes = buildCar(kind, near ? 24 : 14);
      let body = shapes.body;
      if (!near) {
        // A child is part of its car: no draw of its own but its face.
        const child = childIn(kind, 'the grass');
        body = joined([shapes.body, child.body.clone().translate(child.seat.x, child.seat.y, child.seat.z)]);
      }
      const name = near ? `near-car-${kind}` : `car-${kind}`;
      carry(name, body, paint, cars, null, true);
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

  return {
    root,
    swing,
    update(time, angleAt, lit) {
      swing.advanceTo(time, angleAt);
      const angle = angleAt(time);
      wheel.rotation.x = -angle;
      for (const car of taken) {
        const a = angle + (car / CAR_COUNT) * TAU;
        place.set(0, -Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS);
        turn.setFromAxisAngle(axle, -swing.tilt[car]!);
        carAt[car]!.compose(place, turn, whole).multiply(hang);
      }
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
    openArms(open) {
      arms.forEach((arm, i) => { arm.rotation.z = (i ? -1 : 1) * open * ARMS_WIDE; });
    },
    dispose() {
      disposeTree(root);
      stars.dispose();
      for (const { mesh } of carried) mesh.dispose();
    },
  };
}

/** Hub to the small planets, inside where the cars ever come. */
const ORBIT = 3.5;

/** Rims, rays, bars, orbits and the planets on them: everything of the wheel that is only painted. */
function wheelShape(close: boolean, hers: number): BufferGeometry {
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
      const ray = plate([[-0.8, 1.5], [0.8, 1.5], [0.36, WHEEL_RADIUS], [-0.36, WHEEL_RADIUS]], 0.38);
      parts.push(painted(ray, PALETTE.markerLemon, stood([x, 0, 0], [(i / CAR_COUNT) * TAU, 0, 0])));
    }
  }
  // The bars the cars hang from, each with a cap outside the rim.
  for (let i = 0; i < CAR_COUNT; i += 1) {
    const a = (i / CAR_COUNT) * TAU;
    const [y, z] = [-Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS];
    if (i !== hers) parts.push(painted(new CylinderGeometry(BAR_RADIUS, BAR_RADIUS, RIM_HALF_GAP * 2, 8, 1, true), PALETTE.stoneGreyMid, stood([0, y, z], [0, 0, flatOn])));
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
