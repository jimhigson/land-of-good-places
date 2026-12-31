import { BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, Shape, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NPC_RADIUS, PLAYER_RADIUS } from '../../core/constants';
import { PALETTE } from '../../core/palette';
import { toonMaterial } from '../../art/style/materials';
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
  readonly stairs: StairPlan;
}

/** Both staircases of a station, one plan for the two. */
export interface StairPlan {
  /** From rail to rail, middle to middle. */
  readonly width: number;
  /** How far out from the deck's front they stand. */
  readonly out: number;
  /** Between the two staircases' feet, in the middle: she stands between them. */
  readonly feetApart: number;
  /** A handrail on both sides all the way, and the crowd keeping to one side of it, so that others pass. */
  readonly twoWay: boolean;
  /** The handrails: how high, how thick their bars, and how thick their posts (radius). */
  readonly rail: { readonly height: number; readonly bar: number; readonly post: number };
}

/**
 * Its lower bar is over her step up ({@link LOW_BAR}): at 0.95 m, pushed into it
 * on the way down, she stepped onto that bar and went over. Its posts are
 * thinner than its bars, so that she slides along it on the way down: posts
 * that stood out from it were bumps that threw her into the air, and over.
 */
const TWO_WAY_RAIL = { height: 1.18, bar: 0.11, post: 0.045 } as const;
/** To spare between two who pass on the stairs. */
const PASSING_ROOM = 0.2;
/**
 * **Stairs two can pass on, with a rail on both sides, standing out from their
 * platform** (Jim, 31 Dec 2026: *"The roller coaster steps are too narrow,
 * can't pass an NPC on them, and also they're possible to fall off - they need
 * rails on both sides,and also to be wider"*): two of her abreast between the
 * rails, as wide as the widest body there is, and at the foot between the two
 * of them as well.
 */
export const TWO_WAY_STAIRS: StairPlan = {
  width: 4 * PLAYER_RADIUS + PASSING_ROOM + TWO_WAY_RAIL.bar,
  out: 0.5,
  feetApart: 4 * PLAYER_RADIUS + PASSING_ROOM,
  twoWay: true,
  rail: TWO_WAY_RAIL,
};
/** The first stairs, one child wide and against the deck, with a rail on the outside only: the Log Flume's still. */
export const NARROW_STAIRS: StairPlan = { width: 1.9, out: 0, feetApart: 1.6, twoWay: false, rail: { height: 0.95, bar: 0.09, post: 0.06 } };

const TREAD = 0.32;
/** At 0.21 the Rollercoaster's took a sixteenth step, and left 1.4 m of landing between the stairs' head and the rail: a body and 4 cm. */
const RISE = 0.22;
/** Between the deck's end and the lift's shaft, so neither is in the other once both follow the planet. */
const LIFT_GAP = 0.12;
/** A rail's lower bar, as a share of its height. */
const LOW_BAR = 0.55;
const SLAB = 0.3;
/** A flight's thickness, straight down from its treads' noses. */
const FLIGHT_DEPTH = 1.1;
/** From post to post along a two-way stair's rail, metres, and how far each is sunk into what it stands on. */
const POSTS_APART = 1.4;
const POST_SUNK = 0.25;
/** Between the crowd's lane and the rail beside it. */
const LANE_OFF_RAIL = 0.06;
/** A street lamp's middle in from the landing's corner: its foot is flush with the rail, and she passes it. */
const LAMP_IN = 0.22;

/**
 * **A rail along `points`**, one closed mesh with its corners mitred: a square
 * bar `thick` whose middle runs `rise` over them.
 */
function railAlong(points: readonly Vector3[], rise: number, thick: number): BufferGeometry {
  // A point a metre, so that it bends with the planet as the deck under it does.
  const line: { at: Vector3; x: number; z: number }[] = [];
  const across = (a: Vector3, b: Vector3): { x: number; z: number } => {
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: (b.z - a.z) / long, z: (a.x - b.x) / long };
  };
  points.forEach((point, i) => {
    const into = i > 0 ? across(points[i - 1]!, point) : across(point, points[1]!);
    const away = i + 1 < points.length ? across(point, points[i + 1]!) : into;
    const share = 1 + into.x * away.x + into.z * away.z;
    line.push({ at: point, x: (into.x + away.x) / share, z: (into.z + away.z) / share });
    const next = points[i + 1];
    if (!next) return;
    const pieces = Math.ceil(point.distanceTo(next));
    for (let k = 1; k < pieces; k += 1) line.push({ at: new Vector3().lerpVectors(point, next, k / pieces), ...away });
  });
  const half = thick / 2;
  const ring = ({ at, x, z }: (typeof line)[number]): Vector3[] =>
    ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([side, up]) => new Vector3(at.x + side * half * x, at.y + rise + up * half, at.z + side * half * z));
  const position: number[] = [];
  const face = (a: Vector3, b: Vector3, c: Vector3, d: Vector3): void => {
    for (const v of [a, c, b, a, d, c]) position.push(v.x, v.y, v.z);
  };
  const rings = line.map(ring);
  for (let i = 0; i + 1 < rings.length; i += 1) {
    const [a, b] = [rings[i]!, rings[i + 1]!];
    for (let k = 0; k < 4; k += 1) face(a[k]!, b[k]!, b[(k + 1) % 4]!, a[(k + 1) % 4]!);
  }
  const [first, last] = [rings[0]!, rings[rings.length - 1]!];
  face(first[0]!, first[1]!, first[2]!, first[3]!);
  face(last[3]!, last[2]!, last[1]!, last[0]!);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  geometry.computeVertexNormals();
  return geometry;
}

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
  /** Is she, at `z` on the stairs, beside the crowd's lane, so that they pass each other? */
  besideTheLane(z: number): boolean;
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
  /** The stairs' two sides, towards the deck and away from it. */
  const { twoWay, rail } = plan.stairs;
  const inner = front + plan.stairs.out;
  const outer = inner + plan.stairs.width;
  const stairFoot = plan.stairs.feetApart / 2;
  const group = new Group();
  group.name = `${name}:station`;
  place.flat.add(group);
  const wood = toonMaterial(PALETTE.woodLight);
  const stone = toonMaterial(PALETTE.stonePinkLight);
  const trim = toonMaterial(PALETTE.markerPink);

  const add = (parts: BufferGeometry[], material: typeof wood, part: string): Mesh => {
    const geometry = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
    if (!geometry) throw new Error(`${name}: its ${part} would not merge`);
    for (const p of parts) p.dispose();
    const mesh = new Mesh(geometry, material);
    mesh.name = `${name}:${part}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BufferGeometry =>
    new BoxGeometry(x1 - x0, y1 - y0, z1 - z0, sphereGridSegments(x1 - x0), 1, 1).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

  const deck = add([box(-half, half, deckY - SLAB, deckY, edgeZ, front)], wood, 'deck');
  const footZ = (inner + outer) / 2;
  const footY = Math.min(ground(-stairFoot, footZ), ground(stairFoot, footZ));
  const risers = Math.ceil((deckY - footY) / RISE);
  const rise = (deckY - footY) / risers;
  const run = (risers - 1) * TREAD;
  const stairHead = stairFoot + run;
  const legs: BufferGeometry[] = [];
  for (const x of [-half + 0.4, 0, half - 0.4]) {
    for (const z of [edgeZ + 0.5, front - 0.4]) {
      const y = ground(x, z) - 0.4;
      legs.push(new CylinderGeometry(0.17, 0.22, deckY - SLAB - y, 8).translate(x, (deckY - SLAB + y) / 2, z));
    }
  }
  const lift = stationLift(plan);
  const flights: Mesh[] = [];
  const rails: BufferGeometry[] = [];
  const post = (x: number, y: number, z: number, sunk = 0): void => {
    rails.push(new CylinderGeometry(rail.post, rail.post, rail.height + sunk, 6).translate(x, y + (rail.height - sunk) / 2, z));
  };
  /** Two bars along a line, and a post at each of its corners — and between them where two pass. */
  const fence = (line: readonly Vector3[]): void => {
    for (const rise of [rail.height, rail.height * LOW_BAR]) rails.push(railAlong(line, rise, rail.bar));
    line.forEach((p, i) => {
      post(p.x, p.y, p.z);
      const next = line[i + 1];
      if (!next || !twoWay) return;
      const spans = Math.round(p.distanceTo(next) / POSTS_APART);
      for (let k = 1; k < spans; k += 1) post(p.x + ((next.x - p.x) * k) / spans, p.y + ((next.y - p.y) * k) / spans, p.z + ((next.z - p.z) * k) / spans, POST_SUNK);
    });
  };
  const newelIn = stairFoot + 0.2;
  for (const side of [-1, 1] as const) {
    const end = side * half;
    const headX = side * stairHead;
    // One closed body: its treads, and a smooth slope under them.
    const under = (x: number): number => Math.max(footY - 0.4, footY + rise + ((x - stairFoot) / TREAD) * rise - FLIGHT_DEPTH);
    const outline: [number, number][] = [[stairFoot, footY - 0.4]];
    for (let k = 1; k < risers; k += 1) {
      const a = stairFoot + (k - 1) * TREAD;
      outline.push([a, footY + k * rise], [a + TREAD, footY + k * rise]);
    }
    const level = stairFoot + ((FLIGHT_DEPTH - 0.4 - rise) / rise) * TREAD;
    outline.push([stairHead, under(stairHead)], [level, footY - 0.4]);
    const profile = new Shape();
    outline.forEach(([x, y], i) => (i === 0 ? profile.moveTo(side * x, y) : profile.lineTo(side * x, y)));
    const flight = new ExtrudeGeometry(profile, { depth: outer - inner, bevelEnabled: false }).translate(0, 0, inner);
    const landing = box(Math.min(headX, end), Math.max(headX, end), deckY - SLAB, deckY, front, outer);
    flights.push(add([flight, landing], stone, side < 0 ? 'stairs in' : 'stairs out'));
    // Up the stair's outside, round the landing's end, and back to the track.
    fence([
      new Vector3(side * newelIn, footY + rise, outer),
      new Vector3(headX, deckY, outer),
      new Vector3(end, deckY, outer),
      // The way in's end is open where the lift's top door is.
      new Vector3(end, deckY, side < 0 ? lift.z + RIDE_LIFT_HALF_WIDTH + 0.06 + LIFT_GAP : edgeZ + 0.1),
    ]);
    // Between the deck and the open side of the stair.
    if (!twoWay) fence([new Vector3(side * 0.05, deckY, front), new Vector3(headX, deckY, front)]);
    legs.push(new CylinderGeometry(0.17, 0.22, deckY - SLAB - ground(end, outer) + 0.4, 8).translate(end - side * 0.4, (deckY - SLAB + ground(end, outer) - 0.4) / 2, outer - 0.3));
  }
  // One rail up the stairs' inside, along the deck's front, and down the other stairs' inside.
  if (twoWay) {
    fence([
      new Vector3(-newelIn, footY + rise, inner),
      new Vector3(-stairHead, deckY, inner),
      new Vector3(-stairHead, deckY, front),
      new Vector3(stairHead, deckY, front),
      new Vector3(stairHead, deckY, inner),
      new Vector3(newelIn, footY + rise, inner),
    ]);
  }
  const legMesh = add(legs, stone, 'legs');
  const railMesh = add(rails, trim, 'rails');

  physics.solid(deck, 'box', `${name} platform`);
  physics.solid(legMesh, 'mesh', `${name} station legs`);
  physics.solid(railMesh, 'mesh', `${name} station rail`);
  flights.forEach((flight, i) => {
    physics.solid(flight, 'mesh', `${name} stairs`);
    const side = i === 0 ? -1 : 1;
    const x0 = side * stairFoot;
    const at = (x: number, y: number, z: number): Vector3 => place.world({ x, y, z }, new Vector3());
    physics.addStatic(
      stairRampCollider(physics.R, {
        drawn: [at(x0, footY + rise * 0.5, inner), at(x0, footY + rise * 0.5, outer)],
        foot: [at(x0, footY + rise, inner), at(x0, footY + rise, outer)],
        top: [at(x0 + side * run, deckY, inner), at(x0 + side * run, deckY, outer)],
      }),
      `${name} stairs ramp`,
    );
  });

  // Where two pass, the crowd keeps to the stairs' inside, and leaves the outside to whoever comes the other way.
  const lane = rail.bar / 2 + NPC_RADIUS + LANE_OFF_RAIL;
  const laneZ = twoWay ? inner + lane : footZ;
  const landing = twoWay ? stairHead + lane : (stairHead + half) / 2;
  const out = twoWay ? stairFoot - NPC_RADIUS - 0.1 : 0.2;
  const onDeck = (x: number, z: number): boolean => Math.abs(x) <= half && z >= edgeZ && z <= outer && !(Math.abs(x) < stairHead && z > front);
  const spots: StationSpots = {
    // Past the lift's own reach at its top door, so its panel is not up as well.
    enter: new Vector3(-half + 2.4, deckY, edgeZ + depth / 2),
    leave: new Vector3(half - 1.6, deckY, edgeZ + depth / 2),
    foot: new Vector3(0, footY, footZ),
    deckY,
    onDeck,
    onStairs: (x, z) => Math.abs(x) < stairHead && z > inner && z < outer + 0.5,
    besideTheLane: (z) => twoWay && z - laneZ > PLAYER_RADIUS + NPC_RADIUS + 0.05,
    floor: (x, z) => {
      if (onDeck(x, z)) return deckY;
      const along = Math.abs(x) - stairFoot;
      if (along < 0 || along > run || z < inner || z > outer) return ground(x, z);
      return footY + rise + (along / run) * (deckY - footY - rise);
    },
    wayUp: [{ x: -out - 0.1, z: outer + 0.35 }, { x: -out, z: laneZ }, { x: -landing, z: laneZ }, { x: -landing, z: front - 0.8 }],
    wayDown: [{ x: landing, z: front - 0.8 }, { x: landing, z: laneZ }, { x: out, z: laneZ }, { x: out + 0.1, z: outer + 0.35 }],
    queue: [-0.4, -2, -3.6].map((x) => ({ x, z: front - 0.6 })),
    // At the landings' outer corners, past where anybody turns onto the stairs, and between the two staircases' heads.
    lamps: [...[-1, 1].map((side) => ({ x: side * (half - LAMP_IN), z: outer - LAMP_IN })), { x: 1.3, z: front - 0.35 }],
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
