import { BoxGeometry, CylinderGeometry, Group, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { toonMaterial } from '../../art/style/materials';
import { boarded, BOARDS_X, BOARDS_Z, type BoardWay, planked } from '../../art/style/planks';
import { sphereGridSegments } from '../geo/warp';
import { RIDE_LIFT_HALF_DEPTH, RIDE_LIFT_HALF_WIDTH } from '../lift/rideLiftDimensions';
import type { RideLiftSite } from '../lift/RideLift';
import type { RidePlace } from './frame';
import type { Physics } from '../../physics/Physics';
import { stairRampCollider } from '../../physics/stairRamp';

/**
 * **A big ride's platform and its two staircases**, in the ride's own frame:
 * a deck beside the track on its +z side, the way in climbing one way along
 * its front and the way out coming down the other, so both start and end in
 * the middle where the path does. The way in's end of the deck has the lift's
 * top door in it ({@link stationLift}).
 */
export interface StationPlan {
  /** The deck's top, its track-side edge, how deep it is, and half its length along the track. */
  readonly deckY: number;
  readonly edgeZ: number;
  readonly depth: number;
  readonly half: number;
}

export const STAIR_WIDTH = 1.9;
const TREAD = 0.32;
/** At 0.21 the Rollercoaster's took a sixteenth step, and left 1.4 m of landing between the stairs' head and the rail: a body and 4 cm. */
const RISE = 0.22;
/** Between the two staircases' feet, in the middle: she stands between them. */
const FEET_APART = 1.6;
/** Between the deck's end and the lift's shaft, so neither is in the other once both follow the planet. */
const LIFT_GAP = 0.12;
const RAIL = 0.95;
const SLAB = 0.3;
/** A street lamp's middle in from the landing's corner: its foot is flush with the rail, and she passes it. */
const LAMP_IN = 0.22;

/**
 * **Where a station's lift stands** (`lift/RideLift.ts`), as designed: off the
 * way in's end of the deck, half way across it, so its top door opens where
 * she waits for the train and its bottom door on the open lawn beyond. One
 * lift serves the way in and the way out, since both are the one deck.
 */
export function stationLift(plan: StationPlan): { readonly x: number; readonly z: number } {
  return { x: -plan.half - RIDE_LIFT_HALF_DEPTH - LIFT_GAP, z: plan.edgeZ + plan.depth / 2 };
}

/** A place on a station's way up or down, as designed. */
export interface StationWay {
  readonly x: number;
  readonly z: number;
}

/** Where the walking bits of a station are, as designed. */
export interface StationSpots {
  /** Stood at the head of the entry stairs, and where a rider is put down. */
  readonly enter: Vector3;
  readonly leave: Vector3;
  /** The foot of the entry stairs. */
  readonly foot: Vector3;
  readonly deckY: number;
  onDeck(x: number, z: number): boolean;
  /** On either staircase, or at its foot. */
  onStairs(x: number, z: number): boolean;
  /** The height underfoot: deck, stairs or lawn. */
  floor(x: number, z: number): number;
  /** The crowd's way, from the lawn up onto the deck and from the deck down to the lawn, and where they wait. */
  readonly wayUp: readonly StationWay[];
  readonly wayDown: readonly StationWay[];
  readonly queue: readonly StationWay[];
  /** Where the platform's street lamps stand. */
  readonly lamps: readonly StationWay[];
  /** How far across the deck a rider hops out to, from the near side of a car and from the far one. */
  readonly landNear: number;
  readonly landFar: number;
}

export interface BuiltStation {
  readonly group: Group;
  readonly spots: StationSpots;
  readonly lift: RideLiftSite;
}

export function buildStation(physics: Physics, place: RidePlace, plan: StationPlan, name: string, title: string): BuiltStation {
  const { deckY, edgeZ, depth, half } = plan;
  const ground = (x: number, z: number): number => place.ground(x, z);
  const front = edgeZ + depth;
  const group = new Group();
  group.name = `${name}:station`;
  place.flat.add(group);
  const wood = planked(toonMaterial(PALETTE.woodLight));
  const paint = planked(toonMaterial(PALETTE.stonePinkLight));
  const stone = toonMaterial(PALETTE.stonePinkLight);
  const trim = toonMaterial(PALETTE.markerPink);

  const add = (parts: BufferGeometry[], material: typeof wood, part: string, way?: BoardWay): Mesh => {
    const geometry = mergeGeometries(parts);
    if (!geometry) throw new Error(`${name}: its ${part} would not merge`);
    for (const p of parts) p.dispose();
    if (way) boarded(geometry, way);
    const mesh = new Mesh(geometry, material);
    mesh.name = `${name}:${part}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BufferGeometry =>
    new BoxGeometry(x1 - x0, y1 - y0, z1 - z0, sphereGridSegments(x1 - x0), 1, 1).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

  const deck = add([box(-half, half, deckY - SLAB, deckY, edgeZ, front)], wood, 'deck', BOARDS_X);
  const footZ = front + STAIR_WIDTH / 2;
  const footY = Math.min(ground(-FEET_APART / 2, footZ), ground(FEET_APART / 2, footZ));
  const risers = Math.ceil((deckY - footY) / RISE);
  const rise = (deckY - footY) / risers;
  const run = (risers - 1) * TREAD;
  const legs: BufferGeometry[] = [];
  for (const x of [-half + 0.4, 0, half - 0.4]) {
    for (const z of [edgeZ + 0.5, front - 0.4]) {
      const y = ground(x, z) - 0.4;
      legs.push(new CylinderGeometry(0.17, 0.22, deckY - SLAB - y, 8).translate(x, (deckY - SLAB + y) / 2, z));
    }
  }
  const lift = stationLift(plan);
  const flights: Mesh[] = [];
  const m = new Matrix4();
  const rails: BufferGeometry[] = [];
  const post = (x: number, y: number, z: number): void => {
    rails.push(new CylinderGeometry(0.06, 0.06, RAIL, 6).translate(x, y + RAIL / 2, z));
  };
  const beam = (a: Vector3, b: Vector3): void => {
    const span = new Vector3().subVectors(b, a);
    const length = span.length();
    for (const lift of [RAIL, RAIL * 0.55]) {
      const g = new BoxGeometry(0.09, 0.09, length);
      const at = new Vector3().lerpVectors(a, b, 0.5);
      at.y += lift;
      g.applyMatrix4(m.compose(at, new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), span.clone().normalize()), new Vector3(1, 1, 1)));
      rails.push(g);
    }
  };
  for (const side of [-1, 1] as const) {
    const x0 = (side * FEET_APART) / 2;
    const steps: BufferGeometry[] = [];
    for (let k = 1; k < risers; k += 1) {
      const a = x0 + side * (k - 1) * TREAD;
      const b = a + side * TREAD;
      const top = footY + k * rise;
      const bottom = Math.max(footY - 0.4, top - 1.1);
      steps.push(box(Math.min(a, b), Math.max(a, b), bottom, top, front, front + STAIR_WIDTH));
    }
    const headX = x0 + side * run;
    const end = side * half;
    steps.push(box(Math.min(headX, end), Math.max(headX, end), deckY - SLAB, deckY, front, front + STAIR_WIDTH));
    flights.push(add(steps, paint, side < 0 ? 'stairs in' : 'stairs out', BOARDS_Z));
    const outer = front + STAIR_WIDTH;
    // Up the stair's outside, round the landing's end, and back to the track.
    const line = [
      new Vector3(x0 + side * 0.2, footY + rise, outer),
      new Vector3(headX, deckY, outer),
      new Vector3(end, deckY, outer),
      // The way in's end is open where the lift's top door is.
      new Vector3(end, deckY, side < 0 ? lift.z + RIDE_LIFT_HALF_WIDTH + 0.06 + LIFT_GAP : edgeZ + 0.1),
    ];
    for (let i = 0; i + 1 < line.length; i += 1) beam(line[i]!, line[i + 1]!);
    for (const p of line) post(p.x, p.y, p.z);
    // Between the deck and the open side of the stair.
    const a = new Vector3(side * 0.05, deckY, front);
    const b = new Vector3(headX, deckY, front);
    beam(a, b);
    post(b.x, b.y, b.z);
    legs.push(new CylinderGeometry(0.17, 0.22, deckY - SLAB - ground(end, outer) + 0.4, 8).translate(end - side * 0.4, (deckY - SLAB + ground(end, outer) - 0.4) / 2, outer - 0.3));
  }
  const legMesh = add(legs, stone, 'legs');
  const railMesh = add(rails, trim, 'rails');

  physics.solid(deck, 'box', `${name} platform`);
  physics.solid(legMesh, 'mesh', `${name} station legs`);
  physics.solid(railMesh, 'mesh', `${name} station rail`);
  flights.forEach((flight, i) => {
    physics.solid(flight, 'mesh', `${name} stairs`);
    const side = i === 0 ? -1 : 1;
    const x0 = (side * FEET_APART) / 2;
    const at = (x: number, y: number, z: number): Vector3 => place.world({ x, y, z }, new Vector3());
    const outer = front + STAIR_WIDTH;
    physics.addStatic(
      stairRampCollider(physics.R, {
        drawn: [at(x0, footY + rise * 0.5, front), at(x0, footY + rise * 0.5, outer)],
        foot: [at(x0, footY + rise, front), at(x0, footY + rise, outer)],
        top: [at(x0 + side * run, deckY, front), at(x0 + side * run, deckY, outer)],
      }),
      `${name} stairs ramp`,
    );
  });

  const stairFoot = FEET_APART / 2;
  const stairHead = stairFoot + run;
  const landing = (stairHead + half) / 2;
  const onDeck = (x: number, z: number): boolean => Math.abs(x) <= half && z >= edgeZ && z <= front + STAIR_WIDTH && !(Math.abs(x) < stairHead && z > front);
  const spots: StationSpots = {
    // Past the lift's own reach at its top door, so its panel is not up as well.
    enter: new Vector3(-half + 2.4, deckY, edgeZ + depth / 2),
    leave: new Vector3(half - 1.6, deckY, edgeZ + depth / 2),
    foot: new Vector3(0, footY, footZ),
    deckY,
    onDeck,
    onStairs: (x, z) => Math.abs(x) < stairHead && z > front && z < front + STAIR_WIDTH + 0.5,
    floor: (x, z) => {
      if (onDeck(x, z)) return deckY;
      const along = Math.abs(x) - stairFoot;
      if (along < 0 || along > run || z < front || z > front + STAIR_WIDTH) return ground(x, z);
      return footY + rise + (along / run) * (deckY - footY - rise);
    },
    wayUp: [{ x: -0.3, z: footZ + 1.3 }, { x: -0.2, z: footZ }, { x: -landing, z: footZ }, { x: -landing, z: front - 0.8 }],
    wayDown: [{ x: landing, z: front - 0.8 }, { x: landing, z: footZ }, { x: 0.2, z: footZ }, { x: 0.3, z: footZ + 1.3 }],
    queue: [-0.4, -2, -3.6].map((x) => ({ x, z: front - 0.6 })),
    // At the landings' outer corners, past where anybody turns onto the stairs, and between the two staircases' heads.
    lamps: [...[-1, 1].map((side) => ({ x: side * (half - LAMP_IN), z: front + STAIR_WIDTH - LAMP_IN })), { x: 1.3, z: front - 0.35 }],
    landNear: edgeZ + 0.7,
    landFar: edgeZ + 1.7,
  };
  const at = (x: number, y: number): Vector3 => place.world({ x, y, z: lift.z }, new Vector3());
  const local = new Vector3();
  const site: RideLiftSite = {
    what: `the ${title}'s lift`,
    middle: at(lift.x, 0),
    towards: at(-half, 0),
    topSill: at(-half, deckY),
    bottomName: 'Ground',
    topName: title,
    isUp: (x, y, z) => {
      place.design({ x, y, z }, local);
      return local.y > deckY - 0.5 && spots.onDeck(local.x, local.z);
    },
    onStairs: (x, y, z) => {
      place.design({ x, y, z }, local);
      return local.y > footY + RISE / 2 && local.y <= deckY - 0.5 && spots.onStairs(local.x, local.z);
    },
  };
  return { group, spots, lift: site };
}
