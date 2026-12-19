import { Group, Vector3, type Mesh } from 'three';
import { CAMERA_FACING_YAW } from '../../core/constants';
import type { Physics } from '../../physics/Physics';
import { stairRampCollider, type StairPoint } from '../../physics/stairRamp';
import { isBentOntoSphere, keepRigidOnSphere, unwarpFromSphere, warpToSphere } from '../geo/warp';
import { standOnSphere } from '../terrain';
import { CRUISER_STATION_MODEL } from './cruiserStationModel';
import {
  FLIGHT_RISERS,
  FLIGHTS_Z0,
  FLIGHTS_Z1,
  LANDING_Y,
  LANDING_Z1,
  LOWER_FLIGHT_RAMP,
  LOWER_FLIGHT_X1,
  SIDE_SIGN,
  STATION_GATE_HINGES,
  STATION_SIDES,
  STATION_SIGN_ARCH,
  UPPER_FLIGHT_X0,
  stationFloorAt,
  stationSoffitAt,
  type CruiserStationPose,
  type StationSide,
} from './cruiserStation';
import {
  STATION_GATE_OPEN_DEGREES,
  STATION_HEIGHT,
  STATION_PLATFORM_OUTER_X,
  STATION_STAIR_TREAD,
} from './cruiserStationDimensions';
import type { CoasterRoute } from './route';

/** The station as it stands: what `Coaster` moves and fades after it is built. */
export interface BuiltCruiserStation {
  readonly root: Group;
  /** Each platform's roof alone — faded while she is on that platform (`Coaster`). */
  readonly roofs: Readonly<Record<StationSide, Mesh>>;
  /** The exit's one-way gate. */
  readonly gate: CruiserGate;
}

/**
 * **The exit's one-way gate**: two leaves across the head of the exit's
 * stairs, each a solid that turns with its drawing (`Physics.movingSolid`,
 * as the hotel's lift doors), swung by {@link CruiserGate.swing}. What opens
 * it is `Coaster`'s to decide: only someone leaving the ride.
 */
export class CruiserGate {
  /** 0 shut, 1 wide open. */
  private open = 0;
  private readonly leaves: readonly { readonly pivot: Group; readonly shut: number; readonly turn: number }[];

  constructor(leaves: readonly { readonly pivot: Group; readonly shut: number; readonly turn: number }[]) {
    this.leaves = leaves;
  }

  /** How far open it is, 0 to 1. */
  get openness(): number {
    return this.open;
  }

  /**
   * One frame of the swing, towards open if `wanted`, shut if not: a third of
   * a second either way, eased at both ends so it reads as a gate pushed and
   * a gate swinging back on its spring.
   */
  swing(wanted: boolean, dt: number): void {
    const target = wanted ? 1 : 0;
    if (this.open === target) return;
    const step = dt / GATE_SWING_SECONDS;
    this.open = wanted ? Math.min(1, this.open + step) : Math.max(0, this.open - step);
    const eased = this.open * this.open * (3 - 2 * this.open);
    for (const leaf of this.leaves) leaf.pivot.rotation.y = leaf.shut + leaf.turn * eased;
  }
}

/** Seconds from shut to open, or back. */
const GATE_SWING_SECONDS = 0.35;

/**
 * **The Sky Cruiser's station, standing where its pose says** — the Blender
 * model (`art/models/cruiserStation.ts`) turned and, for a station on the
 * other hand, mirrored; stood on the planet; and solid as drawn.
 *
 * Its platforms are the track's own height at the stop: the model's origin
 * goes {@link STATION_HEIGHT} under the rail where the cart stops, so the
 * platform she steps off and the cart's floor are one number
 * (`cruiserStationDimensions.ts`) whatever the ground does between the track
 * and the station.
 *
 * Everything she can touch but the stairs is solid from its own drawn
 * triangles — both platforms, posts, every rail and newel, the roofs she would
 * bump her head on jumping, the sign's board (CLAUDE.md, "anything that looks
 * solid must be solid"), and the ENTRANCE and EXIT arches over the stairs'
 * feet with the boards on them. The words, on the roof's sign and the arches'
 * boards, are drawn only: they stand on their boards. The stairs are drawn as treads and climbed as ramps
 * (Jim, 17 Dec 2026: *"walking up stairs is slow and awkward, maybe we need to model them for
 * physics as slopes instead, and just render stairs"*). The gate's leaves are
 * solids that swing.
 */
export function buildCruiserStation(physics: Physics, route: CoasterRoute, pose: CruiserStationPose): BuiltCruiserStation {
  const art = CRUISER_STATION_MODEL.loaded;
  if (!art) {
    throw new Error(
      `buildCruiserStation: ${CRUISER_STATION_MODEL.name} has not loaded — main.ts's loadGame() fetches it with the game, ` +
        'and a headless build provides it (scripts/lib/eagerInteriors.mts)',
    );
  }
  const { createCruiserArchSign, createCruiserGateLeaf, createCruiserStation } = art;
  const model = createCruiserStation(pose.mirrored);
  const rail = route.pointAt(pose.at, new Vector3());
  model.root.position.set(pose.x, rail.y - STATION_HEIGHT, pose.z);
  model.root.rotation.y = pose.yaw;
  const flip = pose.mirrored ? -1 : 1;
  const hung = STATION_GATE_HINGES.map((hinge) => {
    // The leaf runs along +X from its pivot; shut, it reaches along the
    // hinge's `reach` (mirrored with the station); open, it has turned to lie
    // along +Z, out over the stairs. A turn by θ about +Y takes +X to
    // (cos θ, 0, −sin θ), so +X → +Z is −90° and −X → +Z is +90°.
    const reach = hinge.reach * flip;
    const shut = reach > 0 ? 0 : Math.PI;
    const turn = -reach * ((STATION_GATE_OPEN_DEGREES * Math.PI) / 180);
    const pivot = keepRigidOnSphere(new Group());
    pivot.name = 'skyCruiser:gate-leaf';
    pivot.position.set(hinge.x * flip, STATION_HEIGHT, hinge.z);
    pivot.rotation.y = shut;
    const leaf = createCruiserGateLeaf();
    pivot.add(leaf);
    model.root.add(pivot);
    return { pivot, leaf, shut, turn };
  });
  // ENTRANCE and EXIT, each board on its arch's beam, turned — as every sign
  // in the park is — to face the one camera, whichever way the station stands
  // (`CAMERA_FACING_YAW`): fixed across the flight, it would be read edge-on,
  // or from behind, on half the parks. It may turn any way over the flight
  // (`art/models/cruiserStation.ts` asserts she walks under it however it does).
  const turned = CAMERA_FACING_YAW - pose.yaw;
  const boards = STATION_SIDES.map((side) => {
    const sign = createCruiserArchSign(side);
    const upright = keepRigidOnSphere(new Group());
    upright.name = `skyCruiser:${side}-sign`;
    upright.position.set(flip * SIDE_SIGN[side] * STATION_SIGN_ARCH.middleX, 0, STATION_SIGN_ARCH.z);
    upright.rotation.y = turned;
    upright.add(sign.board, sign.word);
    model.root.add(upright);
    return sign.board;
  });
  standOnSphere(model.root);
  const stairs = new Set<Mesh>(STATION_SIDES.map((side) => model.stairs[side]));
  physics.ownedBy('sky cruiser', () => {
    physics.solid(
      [...model.solidParts.filter((part) => !stairs.has(part)), ...boards],
      'mesh',
      'sky cruiser station',
    );
    const nose = deckNose(model.decks.entry);
    for (const side of STATION_SIDES) stairRamps(physics, model.root, model.stairs[side], nose, flip * SIDE_SIGN[side]);
    for (const { pivot, leaf } of hung) physics.movingSolid(pivot, 'box', 'sky cruiser gate', leaf);
  });
  return {
    root: model.root,
    roofs: model.roofs,
    gate: new CruiserGate(hung.map(({ pivot, shut, turn }) => ({ pivot, shut, turn }))),
  };
}

/**
 * **One ramp per flight, and the landing between them as a block**, for her
 * body: each flight the convex hull of its treads (`physics/stairRamp.ts`),
 * its foot one tread out on what it climbs from and its top at the edge of
 * what it climbs to, so its top face is one slope over every tread's nose.
 *
 * The treads are the station frame's own (`stationFloorAt`, the one owner of
 * the staircase's shape; the Blender build lays the same treads), taken down
 * to the flight's smooth underside (`stationSoffitAt`): a ramp is the flight's
 * slab, solid from its treads to its soffit and open beneath, as the drawn
 * flight is. The landing stands on the ground, a block to it. Each
 * point goes where the drawing's own vertices went — mirrored with the model,
 * bent onto the planet with it (`warpToSphere`, as `bendOntoSphere` bends the
 * mesh), and stood with its root.
 */
/**
 * **How far along the track the deck's drawn edge reaches over the upper
 * flight**, in the station's own frame: the deck runs a few centimetres over
 * the top step (`art/blend/cruiser_station_build.py`), so the ramp's top is
 * there and not at the flights' start — ended short of it, the deck's edge
 * stood 3 cm proud of the ramp (seed 5, probed). Read off the drawing, unbent.
 */
function deckNose(deck: Mesh): number {
  const position = deck.geometry.getAttribute('position');
  const bent = isBentOntoSphere(deck.geometry);
  const point = new Vector3();
  let nose = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i);
    if (bent) unwarpFromSphere(point, point);
    nose = Math.max(nose, point.z);
  }
  return nose;
}

/** `sign` is +1 for a staircase drawn as authored, −1 for one drawn mirrored across the track. */
function stairRamps(physics: Physics, root: Group, stairs: Mesh, deckNoseZ: number, sign: number): void {
  root.updateMatrixWorld(true);
  const bent = isBentOntoSphere(stairs.geometry);
  stairs.geometry.computeBoundingBox();
  // flat-ok: the stairs' own object-local geometry box, only a fallback floor for the collider's open underside
  const bottom = stairs.geometry.boundingBox!.min.y;
  const at = (x: number, y: number, z: number): StairPoint => {
    const local = new Vector3(sign * x, y, z);
    if (bent) warpToSphere(local, local);
    return root.localToWorld(local);
  };
  const options = bent ? ({ warped: true } as const) : {};

  // Both flights over the same run along the track: the lower climbs +Z from
  // the ground to the landing, the upper −Z from the landing to the deck.
  const treads: number[] = [];
  for (let i = 0; i < FLIGHT_RISERS; i += 1) treads.push(FLIGHTS_Z0 + i * STATION_STAIR_TREAD);
  const flights = [
    { x0: STATION_PLATFORM_OUTER_X, x1: LOWER_FLIGHT_X1, ...LOWER_FLIGHT_RAMP },
    { x0: UPPER_FLIGHT_X0, x1: STATION_PLATFORM_OUTER_X, footZ: FLIGHTS_Z1 + STATION_STAIR_TREAD, footY: LANDING_Y, topZ: deckNoseZ, topY: STATION_HEIGHT },
  ];
  for (const { x0, x1, footZ, footY, topZ, topY } of flights) {
    const drawn: StairPoint[] = [];
    for (let i = 0; i + 1 < treads.length; i += 1) {
      const z0 = treads[i]!;
      const z1 = treads[i + 1]!;
      const top = stationFloorAt((x0 + x1) / 2, (z0 + z1) / 2);
      for (const x of [x0, x1]) {
        for (const z of [z0, z1]) {
          // Down to the flight's smooth underside, as drawn — open under it.
          const under = stationSoffitAt((x0 + x1) / 2, z) ?? bottom;
          for (const y of [under, top]) drawn.push(at(x, y, z));
        }
      }
    }
    physics.addStatic(
      stairRampCollider(physics.R, {
        drawn,
        foot: [at(x0, footY, footZ), at(x1, footY, footZ)],
        top: [at(x0, topY, topZ), at(x1, topY, topZ)],
      }),
      'sky cruiser stairs',
      { ...options, drawn: [{ object: stairs }] },
    );
  }
  // The landing, flat, the width of both flights.
  const corners: number[] = [];
  for (const x of [UPPER_FLIGHT_X0, LOWER_FLIGHT_X1]) {
    for (const z of [FLIGHTS_Z1, LANDING_Z1]) {
      for (const y of [bottom, LANDING_Y]) {
        const p = at(x, y, z);
        corners.push(p.x, p.y, p.z);
      }
    }
  }
  const landing = physics.R.ColliderDesc.convexHull(new Float32Array(corners));
  if (!landing) throw new Error('cruiserStation: the landing has no volume');
  physics.addStatic(landing, 'sky cruiser landing', { ...options, drawn: [{ object: stairs }] });
}
