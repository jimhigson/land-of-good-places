import {
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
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
import { CAR_COUNT, CAR_IN_PARK, CAR_KINDS, CAR_PIVOT_Y, carKindAt, type CarKind } from './carPlan';
import { createCarSwing, type CarSwing } from './carSwing';
import { childIn, petIn, type Rider } from './carRiders';
import { joined, painted, plate, stood } from './paintedShape';
import { buildCar } from './spaceCars';

/**
 * **The part of the Space Ferris Wheel that goes round**, and the cars on it.
 *
 * One model, drawn twice: on its legs in the park (`wheelProp.ts`), and round
 * her in the ride (`gondola.ts`), where it is `RIDE_SCALE` times as big and one
 * of these cars is the one she is sitting in. So the rims and rays she looks up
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

/** Metres as drawn in the park. Hub to the bars the cars hang from, and hub to each rim along the axle. */
export const WHEEL_RADIUS = 6.2;
export const RIM_HALF_GAP = 1.74;
const RIM_TUBE = 0.12;
/** How far out from the middle the axle reaches, to the legs' tops. */
export const AXLE_HALF = 2.25;
/** The furthest anything on the wheel is from the hub. */
export const WHEEL_REACH = WHEEL_RADIUS + CAR_PIVOT_Y * CAR_IN_PARK + 0.9;

const STARS = CAR_COUNT * 2;

export interface SpaceWheel {
  readonly root: Group;
  readonly swing: CarSwing;
  /** Poses everything for `time`; `angleAt` is how far round the wheel is, and `lit` how far its lights are up. */
  update(time: number, angleAt: (time: number) => number, lit: number): void;
  dispose(): void;
}

export interface SpaceWheelOptions {
  /** The ride looks at it from inside a car; the park from the grass. */
  readonly seenFrom: 'the grass' | 'a car';
  /** The car with nobody in it, for her. */
  readonly hers?: number;
  /** How much bigger than in the park the wheel is drawn, for how its cars swing. */
  readonly scale?: number;
  readonly hubFromPlanetCentre: () => number;
}

export function createSpaceWheel(options: SpaceWheelOptions): SpaceWheel {
  const { seenFrom, hers = -1, scale = 1, hubFromPlanetCentre } = options;
  const close = seenFrom === 'a car';
  const root = new Group();
  root.name = 'space-wheel';

  const swing = createCarSwing({ radius: WHEEL_RADIUS * scale, scale, hubFromPlanetCentre });

  // --- the wheel -----------------------------------------------------------------
  const wheel = new Group();
  wheel.name = 'wheel';
  // A handle on a driven node: a node carrying `userData` is left live by the
  // browser's static passes (`world/staticFreeze.ts`, `world/staticBatch.ts`).
  wheel.userData.turns = true;
  root.add(wheel);

  const structure = solid(new Mesh(wheelShape(close), toonMaterial(0xffffff, { vertexColors: true })));
  structure.name = 'wheel-structure';
  wheel.add(structure);

  const sun = new Mesh(sunShape(), toonMaterial(0xffffff, { vertexColors: true, glow: 0 }));
  sun.name = 'wheel-sun';
  sun.castShadow = true;
  wheel.add(sun);
  const sunGlow = sun.material.emissive;

  const matrix = new Matrix4();
  const place = new Vector3();
  const turn = new Quaternion();
  const size = new Vector3();
  const axle = new Vector3(1, 0, 0);
  const up = new Vector3(0, 1, 0); // flat-ok: the wheel's own up, in its own frame, which leans with the plot

  const stars = new InstancedMesh(starLamp(), toonMaterial(0xffffff, { glow: GLOW }), STARS * 2);
  stars.name = 'wheel-stars';
  for (let i = 0; i < STARS; i += 1) {
    const a = ((i + 0.5) / STARS) * TAU;
    // The big ones halfway between two cars.
    const big = i % 2 === 0 ? 1 : 0.62;
    for (const side of [0, 1]) {
      place.set((side ? 1 : -1) * (RIM_HALF_GAP + RIM_TUBE - 0.03), -Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS);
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
  const taken = Array.from({ length: CAR_COUNT }, (_, car) => car).filter((car) => car !== hers);
  const ofKind = (cars: readonly number[], kind: CarKind): number[] => cars.filter((car) => carKindAt(car) === kind);
  const all = Array.from({ length: CAR_COUNT }, (_, car) => car);
  const seatedAs = (shape: Rider, kinds: readonly CarKind[], label: string): void => {
    const cars = taken.filter((car) => kinds.includes(carKindAt(car)));
    carry(label, shape.body, paint, cars, shape.seat, true);
    for (const face of shape.faces) carry(`${label}-face`, face.shape, face.material, cars, shape.seat, false);
  };
  for (const kind of CAR_KINDS) {
    const shapes = buildCar(kind, close ? 28 : 16);
    const cars = ofKind(all, kind);
    let body = shapes.body;
    if (!close) {
      // From the grass a child is part of its car: no draw of its own but its face.
      const child = childIn(kind, seenFrom);
      body = joined([shapes.body, child.body.clone().translate(child.seat.x, child.seat.y, child.seat.z)]);
    }
    carry(`car-${kind}`, body, paint, cars, null, true);
    carry(`car-${kind}-lamps`, shapes.lamps, light, cars, null, false);
    carry(`car-${kind}-glass`, shapes.glass, pane, cars, null, false);
    if (close) seatedAs(childIn(kind, seenFrom), [kind], `child-${kind}`);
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
  } else {
    // Every child's face is the same picture on the same patch.
    const child = childIn('rocket', seenFrom);
    for (const face of child.faces) carry('child-face', face.shape, face.material, taken, child.seat, false);
  }
  for (const { mesh } of carried) if (mesh.name.endsWith('-glass')) mesh.renderOrder = 1;

  // --------------------------------------------------------------------- each frame
  const carAt = Array.from({ length: CAR_COUNT }, () => new Matrix4());
  const seatAt = new Matrix4();
  const hang = new Matrix4().makeTranslation(0, -CAR_PIVOT_Y, 0);
  const carSize = new Vector3().setScalar(CAR_IN_PARK);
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
      for (let car = 0; car < CAR_COUNT; car += 1) {
        const a = angle + (car / CAR_COUNT) * TAU;
        place.set(0, -Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS);
        turn.setFromAxisAngle(axle, -swing.tilt[car]!);
        carAt[car]!.compose(place, turn, carSize).multiply(hang);
      }
      for (const { mesh, cars, seat } of carried) {
        for (let i = 0; i < cars.length; i += 1) {
          const car = cars[i]!;
          if (!seat) {
            mesh.setMatrixAt(i, carAt[car]!);
            continue;
          }
          // Looking about, each in their own time. From the grass they are part of the car, and still.
          turn.setFromAxisAngle(up, close ? Math.sin(time * 0.31 + car * 1.9 + seat.z) * 0.7 : 0);
          mesh.setMatrixAt(i, seatAt.compose(seat, turn, size.setScalar(1)).premultiply(carAt[car]!));
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
      // Lit after dark: the sun, and a little of the cars' own colours.
      glows[0]!.setScalar(0.12 + 0.7 * lit);
      glows[1]!.setScalar(0.3 * lit);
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
    dispose() {
      disposeTree(root);
      stars.dispose();
      for (const { mesh } of carried) mesh.dispose();
    },
  };
}

/** Is `mesh` part of a car, rather than of the wheel it hangs from? */
export const isCarMesh = (name: string): boolean => /^(car|child|pet)-/.test(name);

/** Rims, rays, bars, orbits and the planets on them: everything of the wheel that is only painted. */
function wheelShape(close: boolean): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const flatOn = Math.PI / 2;
  for (const side of [-1, 1]) {
    const x = side * RIM_HALF_GAP;
    parts.push(painted(new TorusGeometry(WHEEL_RADIUS, RIM_TUBE, close ? 8 : 5, close ? 48 : 32), PALETTE.trampolinePad, stood([x, 0, 0], [0, flatOn, 0])));
    // The planets' orbit, inside where the cars ever come.
    parts.push(painted(new TorusGeometry(2.75, 0.05, 4, close ? 32 : 24), PALETTE.skyDawnTop, stood([x, 0, 0], [0, flatOn, 0])));
    for (const [turn, size, colour, ringed] of [[0.55, 0.36, PALETTE.markerSky, false], [2.7, 0.46, PALETTE.trampolineRim, true], [4.6, 0.3, PALETTE.markerMint, false]] as const) {
      const at = [x, -Math.cos(turn) * 2.75, Math.sin(turn) * 2.75] as const;
      parts.push(painted(sphere(size, close ? { sides: 12, rings: 6 } : { sides: 9, rings: 5 }), colour, stood([...at], [0, 0, 0], [0.6, 1, 1])));
      if (ringed) parts.push(painted(new TorusGeometry(size * 1.45, 0.06, 4, close ? 18 : 14), PALETTE.markerLemon, stood([...at], [0.35, flatOn - 0.5 * side, 0], [1, 1, 0.6])));
    }
    // The sun's rays: broad at the sun, narrow where they carry a car.
    for (let i = 0; i < CAR_COUNT; i += 1) {
      const ray = plate([[-0.34, 1.2], [0.34, 1.2], [0.1, WHEEL_RADIUS], [-0.1, WHEEL_RADIUS]], 0.13);
      parts.push(painted(ray, PALETTE.markerLemon, stood([x, 0, 0], [(i / CAR_COUNT) * TAU, 0, 0])));
    }
  }
  // The bars the cars hang from, each with a cap outside the rim.
  for (let i = 0; i < CAR_COUNT; i += 1) {
    const a = (i / CAR_COUNT) * TAU;
    const [y, z] = [-Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS];
    parts.push(painted(new CylinderGeometry(0.08, 0.08, RIM_HALF_GAP * 2, 6, 1, true), PALETTE.stoneGreyMid, stood([0, y, z], [0, 0, flatOn])));
    for (const side of [-1, 1]) parts.push(painted(new CylinderGeometry(0.24, 0.24, 0.32, 8), PALETTE.slideRail, stood([side * RIM_HALF_GAP, y, z], [0, 0, flatOn])));
  }
  return joined(parts);
}

/** The sun: a pointed face on each side, and a small ball between, so that it hides little of the park under a glass floor. */
function sunShape(): BufferGeometry {
  const parts = [painted(sphere(0.6, { sides: 10, rings: 5 }), PALETTE.slideChute)];
  const points: [number, number][] = [];
  for (let i = 0; i < CAR_COUNT * 4; i += 1) {
    const r = i % 2 === 0 ? 1.95 : 1.45;
    const a = ((i + 0.5) / (CAR_COUNT * 4)) * TAU;
    points.push([Math.sin(a) * r, Math.cos(a) * r]);
  }
  for (const side of [-1, 1]) {
    parts.push(painted(plate(points, 0.24), PALETTE.slideChuteDeep, stood([side * RIM_HALF_GAP, 0, 0])));
    parts.push(painted(sphere(1.12, { sides: 14, rings: 6 }), PALETTE.liftFrame, stood([side * (RIM_HALF_GAP + 0.1), 0, 0], [0, 0, 0], [0.28, 1, 1])));
  }
  return joined(parts);
}

/** A star, flat on the rim it is fixed to: nothing is drawn behind it. */
function starLamp(): BufferGeometry {
  const points: [number, number][] = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? 0.46 : 0.22;
    points.push([Math.sin((i / 10) * TAU) * r, Math.cos((i / 10) * TAU) * r]);
  }
  const star = plate(points, 0.12);
  star.translate(0.06, 0, 0);
  return star;
}
