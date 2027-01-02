import { NOT_IN_SHADOW_MAP } from '../core/detail';
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Mesh } from 'three';
import {
  PATH_KERB_LIFT,
  PATH_KERB_OVERHANG,
  PATH_SURFACE_LIFT,
  WIDEST_SPUR_WIDTH,
} from '../core/constants';
import {
  addRibbonStrip,
  GeometryBuilder,
  KERB_SHOWS,
  facesSky,
  pathKerbMaterial,
  pathCrossSection,
  pathSurfaceMaterial,
  ribbonEdges,
  ribbonStations,
  ribbonTurns,
  standsOnEdge,
} from './pathSurface';
import { kerbRuns, madeRoom, type KerbRun } from './kerbLine';
import { PavedShape, discStrip, stripsOf, tapered, type Strip } from './pavedShape';
import { kerbStrip, kerbUnderfoot } from './kerbStones';
import { smoothstep } from '../core/mathUtils';
import { dustsKerb, snowDriftsOn } from './lyingSnow';
import { terrainHeight, upAt } from './terrain';
import { DOOR_PAVING_OVERLAP } from '../core/constants';
import {
  curvePoints,
  BUILT_SOLID_MARGIN,
  distanceToBuiltSolids,
  GATE_CORRIDOR_START_Z,
  JUNCTION_SNAP,
  pathDivisions,
  PLAZA,
  pointStandsOnABridgeRamp,
  routeCurve,
  type PathEdge,
  type PathGraph,
  type PathNode,
  type RouteDefinition,
} from './paths';
import { PARK_LAYOUT, doorApronOf } from './parkLayout';
import { ferrisApproach } from '../minigames/ferrisWheel/approach';
import { boothBoxFor } from '../minigames/boothFootprint';
import { STALL_PLACEMENTS, STALL_STANDS } from '../minigames/stallPlacement';
import { FENCE_OFFSET } from './train/clearance';
import { TRAIN_PLAN } from './train/plan';

/**
 * **The one Catmull-Rom every consumer of a route's drawn shape builds.**
 * Re-exported from `paths.ts`, which owns it: see that module's note on why
 * it moved (issue #414 — this file imports `paths.ts`, so while the curve
 * lived here `paths.ts` could not ask what its own routes look like, and
 * answered every geometric question against the control polyline instead).
 */
export { routeCurve };
import { lazyArrayView, lazyView } from '../boot/lazyView';
import { registerPlanCache } from '../boot/planCaches';
import { planPart } from './parkPlan';
import { publishDrawnPath, publishPaving } from './paving';
import { camberOf, type Camber, type FlatPlace, type PavedDisc } from './pathCamber';
import { TRACK_CLEARANCE } from './train/route';
import { savedAnswer } from './prebuilt/answers';
import { parkSolver } from './prebuilt/solverPort';

/**
 * **The solved walk network and everything drawn from it.**
 *
 * Split out of `paths.ts` so the *machinery* (the street lattice, the
 * routers, the screens) can be imported without solving anything: this
 * module's own evaluation is what runs the solve, either by taking the graph
 * `boot/parkGeneration.ts` already drove a slice at a time behind the cat
 * bus (`pathsPrewarm.ts` — the crossingPrewarm pattern), or by draining the
 * same generator straight through, which is the path `check:park`,
 * `test:procgen` and every other Node consumer takes. Two cadences, one
 * generator, one order — the sliced boot cannot build a different park.
 */

/**
 * **The streets the desire paving laid** (`procgen/world/desirePaths.ts`):
 * laid once the fixed structures stand and the walks between destinations can
 * be measured, so after the plan — a built decision (`built.desirePaths`), not
 * part of the plan's graph. A park file therefore carries the plan's graph as
 * the plan left it and these beside it, and a hydrated park adds them at the
 * same moment of its build as the solved park did: everything built before
 * them saw the same paving in both. `lattice` is the street lattice with them
 * on it.
 */
export interface DesireStreets {
  readonly edges: readonly PathEdge[];
  /** Scraps of lawn paved over once the streets were down. A park solved before they were has none. */
  readonly fills?: readonly PavedScrap[];
}

/** A disc of paving over a patch of grass too small for a child to stand on (`procgen/world/lawnScraps.ts`). */
export interface PavedScrap {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** The desire streets, and the plan graph they were laid on — a re-decided graph has none. */
let desire: { readonly on: PathGraph; readonly edges: readonly PathEdge[]; readonly fills: readonly PavedScrap[] } | null = null;
/**
 * **The Sky Cruiser's paved approaches** (`coaster/stationWalks.ts`): the
 * path on from the end of the ride's spur to the foot of each of its
 * staircases, and the two feet as the places they go to. Laid once the
 * station stands (`World`), from the walks decided with it — after the plan,
 * like the desire streets, and from a built decision, so a hydrated park lays
 * the same paving at the same moment of its build.
 */
let approaches: { readonly on: PathGraph; readonly nodes: readonly PathNode[]; readonly edges: readonly PathEdge[] } | null = null;
/** The network as {@link graphNow} last made it, and the plan graph it was made from. */
let graphMemo: { readonly from: PathGraph; readonly graph: PathGraph } | null = null;

function graphNow(): PathGraph {
  const plan = planPart('pathGraph');
  if (graphMemo?.from !== plan) {
    const streets = desire?.on === plan ? desire.edges : [];
    const approach = approaches?.on === plan ? approaches : null;
    graphMemo = {
      from: plan,
      graph:
        streets.length > 0 || approach
          ? { ...plan, nodes: [...plan.nodes, ...(approach?.nodes ?? [])], edges: [...plan.edges, ...(approach?.edges ?? []), ...streets] }
          : plan,
    };
  }
  return graphMemo.graph;
}

/** The solved graph — nodes, edges, backbone, and the desire streets once laid. One per build, like the park. */
/** A view: the park's driver decides the graph, and may re-decide it. */
export const PATH_GRAPH: PathGraph = lazyView(graphNow);

/** **Add the Sky Cruiser's approaches to the network** ({@link approaches}); laying it again is the caller's ({@link layPaths}). */
export function layStationApproaches(nodes: readonly PathNode[], edges: readonly PathEdge[]): void {
  approaches = { on: planPart('pathGraph'), nodes: [...nodes], edges: [...edges] };
  graphMemo = null;
  routesMemo = null;
  cachedBorderSegments = null;
}

/**
 * **Add the desire streets to the network** — every street laid so far (the
 * list replaces the last). Everything this module derived from the network is
 * forgotten, so the next {@link layPaths} publishes the network
 * with them; laying it again is the caller's ({@link layPaths}).
 */
export function layDesireStreets(edges: readonly PathEdge[], fills: readonly PavedScrap[] = []): void {
  desire = { on: planPart('pathGraph'), edges: [...edges], fills: [...fills] };
  graphMemo = null;
  routesMemo = null;
  cachedBorderSegments = null;
}

/**
 * The ribbons actually drawn — the graph's paved edges. Exported so anything
 * that wants to *draw* the network — the park map — can rebuild the same
 * centreline from the same generated control points.
 */
let routesMemo: readonly RouteDefinition[] | null = null;
export const ROUTES: readonly RouteDefinition[] = lazyArrayView(
  () =>
    (routesMemo ??= graphNow()
      .edges.filter((edge) => edge.paved)
      .map((edge) => edge.route)),
);
registerPlanCache(() => {
  routesMemo = null;
  graphMemo = null;
});

/**
 * One straight, grid-axis-aligned stretch of a paved route, long enough to
 * stand a garden wall beside. See {@link pathBorderSegments}.
 */
export interface PathBorderSegment {
  readonly a: readonly [number, number];
  readonly b: readonly [number, number];
  /** Half the paved width here — how far the surface itself reaches from the centreline. */
  readonly halfWidth: number;
  /** 0 if this stretch runs along the X axis, PI/2 if along Z. */
  readonly axisYaw: number;
}

/** Shorter than this and a straight stretch is too small to anchor a wall against. */
const MIN_BORDER_SEGMENT_LENGTH = 4;

/**
 * Off a grid axis by more than this fraction of its own length, a control
 * segment does not count as "on axis" — matches the tolerance
 * {@link pathsRunOnGridAxes} (`test/procgen/invariants.ts`) checks the drawn
 * curve against, so a stretch this function calls on-axis is never one that
 * invariant would call diagonal, and vice versa.
 */
const BORDER_OFF_AXIS_FRACTION = 0.05;

let cachedBorderSegments: readonly PathBorderSegment[] | null = null;

/**
 * **Straight, grid-axis-aligned stretches of the paved network** — the same
 * axes the path network itself is built on (issue #269) and the same ones
 * `pathsRunOnGridAxes` polices, read straight off each route's own control
 * points rather than re-derived from the drawn curve.
 *
 * This is the *one* definition of "on the grid" that wall/scenery placement
 * gets to use (CLAUDE.md: "two definitions of one thing, kept in step by
 * hand") — reusing the fact that `paths.ts` already axis-aligns its control
 * points (see `pathsRunOnGridAxes`'s own comment) rather than a second
 * generator inventing its own idea of what counts as on-axis.
 *
 * The closed backbone ring is excluded outright: it is deliberately a true
 * circle round the statue (`ringIsATrueCircleRoundTheStatue`), never
 * axis-aligned, so no stretch of it belongs here — a wall "bordering" the
 * ring would border a curve, not a grid edge.
 *
 * Memoised like `wallPlan` in `Scenery.ts`: the route network is a pure
 * function of the seeded layout, solved once at module load.
 */
export function pathBorderSegments(): readonly PathBorderSegment[] {
  if (cachedBorderSegments) return cachedBorderSegments;
  const segments: PathBorderSegment[] = [];
  for (const route of ROUTES) {
    if (route.closed) continue; // the ring: a true circle, not a grid edge
    const halfWidth = route.width / 2;
    for (let i = 1; i < route.points.length; i += 1) {
      const [x1, z1] = route.points[i - 1]!;
      const [x2, z2] = route.points[i]!;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const length = Math.hypot(dx, dz);
      if (length < MIN_BORDER_SEGMENT_LENGTH) continue;
      const offAxisX = Math.abs(dz) / length; // deviation if this is meant to run along X
      const offAxisZ = Math.abs(dx) / length; // deviation if this is meant to run along Z
      let axisYaw: number;
      if (offAxisX <= BORDER_OFF_AXIS_FRACTION) axisYaw = 0;
      else if (offAxisZ <= BORDER_OFF_AXIS_FRACTION) axisYaw = Math.PI / 2;
      else continue; // a diagonal control segment (a booth's own doorway approach) — not a grid edge
      segments.push({ a: [x1, z1], b: [x2, z2], halfWidth, axisYaw });
    }
  }
  cachedBorderSegments = segments;
  return segments;
}

/** Sampled path centreline, used for scenery placement queries. */
export interface PathSample {
  readonly x: number;
  readonly z: number;
  readonly halfWidth: number;
  /**
   * Which drawn route this sample belongs to — a fresh id per
   * {@link recordSamples} call, i.e. per route curve. Two routes meeting at
   * a shared graph node are spatially contiguous, so a consumer walking
   * this array in order (the railway crossings' spine extraction,
   * `train/crossings.ts`) cannot tell the seam apart by stride alone; a
   * walk that silently continued across one wandered onto a *different*
   * path heading a different way (found live, seed 2: a bridge's spine
   * hair-pinned onto an adjacent route and the bridge's parapets ended up
   * crisscrossing its own roadway).
   */
  readonly run: number;
}

const samples: PathSample[] = [];
let nextRun = 0;

/**
 * The drawn network's centreline samples — the ground truth the crossings
 * computation walks (Decision 4: crossings are computed from the solved
 * curves at boot, so they can never drift off either the track or the path).
 * Populated by {@link buildPaths}, which Garden runs before the train exists.
 */
export function pathCentreline(): readonly PathSample[] {
  return samples;
}

/**
 * Distance from (x, z) to the nearest path *edge*.
 * Negative means the point is on the paving.
 */
export function distanceToPath(x: number, z: number): number {
  let best = Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.radius;
  for (const block of sampleBlocks()) {
    if (beyond(block, x, z, best + block.halfWidth)) continue;
    best = nearerPaving(samples, block.from, block.to, x, z, best);
  }
  // The corners between paths are filled out to a curve, and the stalls stand on paving of their own.
  return best > -0.5 && best < FILLED_WITHIN ? Math.min(best, -pavedShape().within(x, z)) : best;
}
/** Further from every path than this, metres, no corner between them is filled. */
const FILLED_WITHIN = 3.5;

/** Neighbours in {@link samples}, and a circle round them and the sample before them, so the strip to the first is inside it too. */
interface SampleBlock {
  readonly from: number;
  readonly to: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** The widest of them. */
  readonly halfWidth: number;
}

const SAMPLES_TO_A_BLOCK = 24;
let blocks: readonly SampleBlock[] | null = null;
/** All the paving as one shape, from {@link samples}; forgotten as {@link blocks} are. */
let shape: PavedShape | null = null;

/**
 * {@link samples} in stretches, so that a question asked tens of thousands of
 * times as the park is built (`fireworks/site.ts`, `entrance/Entrance.ts`)
 * looks only at the paving that could answer it. Forgotten whenever a sample
 * is laid or the network is drawn again.
 */
function sampleBlocks(): readonly SampleBlock[] {
  if (blocks) return blocks;
  const made: SampleBlock[] = [];
  for (let from = 0; from < samples.length; from += SAMPLES_TO_A_BLOCK) {
    const to = Math.min(samples.length, from + SAMPLES_TO_A_BLOCK);
    const held = samples.slice(Math.max(0, from - 1), to);
    const x = held.reduce((sum, sample) => sum + sample.x, 0) / held.length;
    const z = held.reduce((sum, sample) => sum + sample.z, 0) / held.length;
    made.push({
      from,
      to,
      x,
      z,
      radius: Math.max(...held.map((sample) => Math.hypot(sample.x - x, sample.z - z))),
      halfWidth: Math.max(...held.map((sample) => sample.halfWidth)),
    });
  }
  return (blocks = made);
}

/** Is everything within `reach` of (x, z) outside this block's circle, whatever the rounding? */
function beyond(block: SampleBlock, x: number, z: number, reach: number): boolean {
  const apart = reach + block.radius + 1e-6;
  const dx = x - block.x;
  const dz = z - block.z;
  return apart < 0 || dx * dx + dz * dz > apart * apart;
}

/**
 * {@link distanceToPath}, of paving not yet drawn: the plaza and these samples
 * (`drawnSamplesFor` over a graph about to be chosen). The one formula, so a
 * plan screen asking it before the paths exist measures exactly what the
 * built park will.
 */
export function distanceToDrawnPaving(drawn: readonly PathSample[], x: number, z: number): number {
  const plazaDistance = Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.radius;
  return nearerPaving(drawn, 0, drawn.length, x, z, plazaDistance);
}

/** The nearest edge of `drawn` from `from` up to `to`, or `best` if none is nearer than that. */
function nearerPaving(drawn: readonly PathSample[], from: number, to: number, x: number, z: number, best: number): number {
  for (let i = from; i < to; i += 1) {
    const sample = drawn[i]!;
    const dx = x - sample.x;
    const dz = z - sample.z;
    // Too far off to be nearer, whatever the rounding: no root is taken of it.
    // Asked tens of thousands of times as a park is built, over every sample.
    const reach = best + sample.halfWidth + 1e-9;
    if (reach < 0 || dx * dx + dz * dz > reach * reach) continue;
    const d = Math.hypot(dx, dz) - sample.halfWidth;
    if (d < best) best = d;
  }
  return best;
}

/** True if the point is paved (or within `margin` of paving). */
export function isOnPath(x: number, z: number, margin = 0): boolean {
  return distanceToPath(x, z) < margin;
}

/**
 * The two drawn layers, kept so {@link drapePathsOverBridges} can lift the
 * stretches a bridge carries once the bridges exist. Each remembers the lift
 * each vertex was drawn at, because that is what a re-drape has to reapply
 * over the new ground.
 */
interface DrawnLayer {
  readonly mesh: Mesh;
  readonly lifts: Float32Array;
}

function drawnLayer(mesh: Mesh): DrawnLayer {
  const at = mesh.geometry.getAttribute('position');
  return { mesh, lifts: Float32Array.from({ length: at.count }, (_, i) => at.getY(i) - terrainHeight(at.getX(i), at.getZ(i))) };
}
let drawnLayers: DrawnLayer[] = [];
/** The paths as drawn, until {@link settlePaths} has left out the kerb they bury. */
let laid: LaidPaths | null = null;

/**
 * **Where the paths run, without drawing them** — what every question about
 * paving is answered from. `World` adds streets to the network up to twice as
 * it builds the park, and draws it once, when it has them all.
 */
export function layPaths(): void {
  layRoutes();
  layDoorAprons();
  layScraps();
  publishPaths();
}

function layRoutes(): void {
  samples.length = 0;
  blocks = null;
  shape = null;
  nextRun = 0;
  for (const route of ROUTES) laySamples(route, route.width);
  taperWidths();
}

/** A wide path comes in little by little to the narrower ones it runs on into: not at a door, whose paving is as wide, nor beside a bridge. */
function taperWidths(): void {
  const runs = runsOf(samples);
  const atADoor = new Set(doorAprons().map(({ name }) => name.replace(/^(door|apron)-/, '')));
  const doors = PATH_GRAPH.nodes.filter(({ id, kind }) => kind === 'gate' || kind === 'station' || atADoor.has(id));
  const widths = tapered(runs, (x, z) =>
    Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.radius || doors.some((node) => Math.hypot(x - node.x, z - node.z) < 0.5) || pointStandsOnABridgeRamp(x, z, NO_TAPER_BY_A_BRIDGE));
  const all = widths.flat();
  samples.forEach((sample, i) => { samples[i] = { ...sample, halfWidth: all[i]! }; });
}
/** Metres. */
const NO_TAPER_BY_A_BRIDGE = 12;

const runsOf = (of: readonly PathSample[]): PathSample[][] => {
  const runs: PathSample[][] = [];
  of.forEach((sample, i) => { if (of[i - 1]?.run === sample.run) runs.at(-1)!.push(sample); else runs.push([sample]); });
  return runs;
};

/** The paving a stall stands on, beyond it at the sides and the back, metres. */
const ROUND_A_STALL = 0.45;
/** A stall wider than this either side of its middle is a house, with its own door and ground. */
const WIDEST_STALL = 2.6;

/** The paving under every stall, out to where she stands at it (Jim, 2 Jan 2027: *"should be standing at the end of a path, with the path actually under it"*). */
function stallStands(): Strip[] {
  return STALL_STANDS.flatMap(({ id, x, z }, k): Strip[] => {
    const box = boothBoxFor(id);
    const { position: [px, pz], facing } = (STALL_PLACEMENTS as Readonly<Record<string, { readonly position: readonly [number, number]; readonly facing: number }>>)[id]!;
    if (box.halfWidth > WIDEST_STALL) return [];
    const [dx, dz] = [Math.sin(facing), Math.cos(facing)];
    const to = Math.max(box.front + ROUND_A_STALL, (x - px) * dx + (z - pz) * dz);
    const from = box.back - ROUND_A_STALL;
    const half = box.halfWidth + ROUND_A_STALL;
    return [{ ax: px + dx * from, az: pz + dz * from, bx: px + dx * to, bz: pz + dz * to, half, halfB: half, squareA: true, squareB: true, owner: STALL_STAND_OWNER_BASE - k }];
  });
}
const STALL_STAND_OWNER_BASE = -200_000;

/** May a corner between paths be filled here: off the bridges, the gateway, the railway and anything built. */
function mayFill(x: number, z: number): boolean {
  if (!discMayBeLaid(x, z, 0.1) || distanceToBuiltSolids(x, z, false) < PATH_KERB_OVERHANG) return false;
  const route = TRAIN_PLAN.route;
  const rail = route.flatPointAt(route.distanceNear(x, z), { x: 0, z: 0 });
  return Math.hypot(x - rail.x, z - rail.z) > FENCE_OFFSET + PATH_KERB_OVERHANG;
}

/** Every path, door, stall and the plaza, as one ({@link PavedShape}). */
function pavedShape(): PavedShape {
  if (shape) return shape;
  const runs = runsOf(samples);
  const aprons = doorAprons();
  const unwalked = aprons.flatMap((apron, k) => (apron.walkable ? [] : [{ k, line: drawnSamplesFor([apron]) }]));
  const walkable = aprons.flatMap((apron, k) => (apron.walkable ? [k] : []));
  const square = PATH_GRAPH.nodes.filter(({ kind }) => kind === 'gate' || kind === 'station');
  const lines = [...runs, ...unwalked.map(({ line }) => line)];
  /** A path's end is square, unless another goes on from it. */
  const ends = (line: readonly PathSample[], p: PathSample): boolean =>
    square.some((node) => Math.hypot(node.x - p.x, node.z - p.z) < 0.5) ||
    !lines.some((other) => other !== line && other.some((q, i) => i > 0 && distanceToSegment(p.x, p.z, other[i - 1]!.x, other[i - 1]!.z, q.x, q.z) < 0.35));
  const strips: Strip[] = [discStrip(PLAZA, PLAZA_OWNER), ...stallStands()];
  runs.forEach((line, r) => {
    const apron = walkable[r - ROUTES.length];
    const owner = r < ROUTES.length ? r : apron !== undefined ? DOOR_APRON_OWNER_BASE - apron : JUNCTION_OWNER_BASE - r;
    if (line.length === 1) strips.push(discStrip({ x: line[0]!.x, z: line[0]!.z, radius: line[0]!.halfWidth }, owner));
    else strips.push(...stripsOf(line, owner, r >= ROUTES.length ? false : ends(line, line[0]!), r >= ROUTES.length ? true : ends(line, line.at(-1)!)));
  });
  for (const { k, line } of unwalked) strips.push(...stripsOf(line, DOOR_APRON_OWNER_BASE - k, false, true));
  return (shape = new PavedShape(strips, mayFill));
}

const pavedScraps = (): readonly PavedScrap[] => (desire?.on === planPart('pathGraph') ? desire.fills : []);

function layScraps(): void {
  for (const { x, z, radius } of pavedScraps()) samples.push({ x, z, halfWidth: radius, run: nextRun++ });
  blocks = null;
  shape = null;
}

function layDoorAprons(): void {
  for (const apron of doorAprons()) if (apron.walkable) laySamples(apron, apron.width);
}

function laySamples(points: Parameters<typeof routeCurve>[0], width: number): void {
  const curve = routeCurve(points);
  recordSamples(curve, pathDivisions(curve), width / 2);
}

/** What the paths go over that they were not laid with: the railway's crossings, and its bridges. */
export interface PathGround {
  /** The height a bridge carries the paving at, or null off every bridge. */
  readonly bridgeAt: (x: number, z: number) => number | null;
  readonly crossings: readonly { readonly x: number; readonly z: number; readonly pathHalfWidth: number }[];
}
const OPEN_GROUND: PathGround = { bridgeAt: () => null, crossings: [] };

export interface DrawnPaths {
  readonly kerb: Mesh;
  readonly surface: Mesh;
  /** The stones along the paving's edges (`kerbStones.ts`), as one bar, and the lines they are laid on. */
  readonly stones: Mesh;
  readonly runs: readonly KerbRun[];
  /** What feet meet: the paving as drawn, up over the stones along it, and a slope up to it where there are none. None on a bridge, which has its own deck. */
  readonly underfoot: BufferGeometry;
}

/** The two layers of the paths as they were laid, for the solver to say which kerb the paving buries (`procgen/world/kerbCover.ts`). */
export interface LaidPaths {
  readonly surface: GeometryBuilder;
  readonly kerb: GeometryBuilder;
  /** The route that laid each triangle. */
  readonly surfaceOwners: readonly number[];
  readonly kerbOwners: readonly number[];
  readonly surfaceMesh: Mesh;
  readonly kerbMesh: Mesh;
  /** How high the path's round stands at a point (`pathCamber.ts`). */
  readonly rise: (x: number, z: number) => number;
}

/** Room round a doorway, and round a crossing's rails, that the paving lies flat in, metres. */
const FLAT_AT_A_DOOR = 1;

/** Where the paving lies as flat as the ground: doors and stands, the plaza, the railway, the gate. */
function flatPlaces({ bridgeAt, crossings }: PathGround): FlatPlace[] {
  const flats: FlatPlace[] = [
    { ...pointOf(PLAZA), radius: PLAZA.radius, sill: false },
    { x: 0, z: GATE_CORRIDOR_START_Z, radius: FLAT_AT_A_DOOR, sill: true },
    ...PATH_GRAPH.nodes.map((node) => ({ ...pointOf(node), radius: FLAT_AT_A_DOOR, sill: node.kind !== 'stall' && node.kind !== 'plaza' })),
    ...doorAprons().flatMap(({ points, front }) => [...points, front].map(([x, z]) => ({ x, z, radius: FLAT_AT_A_DOOR, sill: true }))),
    ...crossings.map((crossing) => ({ ...pointOf(crossing), radius: crossing.pathHalfWidth + TRACK_CLEARANCE, sill: true })),
  ];
  for (const { x, z, halfWidth } of samples) if (bridgeAt(x, z) !== null) flats.push({ x, z, radius: halfWidth + PATH_KERB_OVERHANG, sill: true });
  return flats;
}

const pointOf = ({ x, z }: { readonly x: number; readonly z: number }): { x: number; z: number } => ({ x, z });

/** Room beside a doorway's paving, past the width of the paving itself, that its kerb stops short of, metres. */
const KERB_STOPS_SHORT = 0.35;

/** Where the kerb has an opening: doors, the gate, wherever she stops at a stall or a station, the railway, and all along a bridge, which has parapets. */
function kerbOpenings({ bridgeAt, crossings }: PathGround): PavedDisc[] {
  const reach = WIDEST_SPUR_WIDTH / 2 + KERB_STOPS_SHORT;
  const openings: PavedDisc[] = [
    { x: 0, z: GATE_CORRIDOR_START_Z, radius: reach },
    ...PATH_GRAPH.nodes.filter(({ kind }) => kind === 'gate' || kind === 'station').map((node) => ({ ...pointOf(node), radius: reach })),
    // A path's end, where she stands at a stall: open, with the kerb up both its sides.
    ...samples.filter(({ run }, i) => samples[i - 1]?.run !== run || samples[i + 1]?.run !== run).map(({ x, z, halfWidth }) => ({ x, z, radius: halfWidth - 0.02 })),
    ...doorAprons().flatMap(({ points, front, width }) => [front, points[points.length - 1]!].map(([x, z]) => ({ x: x!, z: z!, radius: width / 2 + KERB_STOPS_SHORT }))),
    ...crossings.map((crossing) => ({ ...pointOf(crossing), radius: crossing.pathHalfWidth + TRACK_CLEARANCE + KERB_STOPS_SHORT })),
  ];
  for (const { x, z, halfWidth } of samples) if (bridgeAt(x, z) !== null) openings.push({ x, z, radius: halfWidth + PATH_KERB_OVERHANG + KERB_STOPS_SHORT });
  return openings;
}

/** The two drawn layers' triangles as feet meet them ({@link DrawnPaths.underfoot}). */
function underfootOf(surface: BufferGeometry, kerb: BufferGeometry, camber: Camber, runs: readonly KerbRun[]): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [layer, on] of [[surface, 'paving'], [kerb, 'kerb']] as const) {
    const first = positions.length / 3;
    const at = layer.getAttribute('position');
    const over = Array.from({ length: at.count }, (_, i) => camber.underfoot(at.getX(i), at.getZ(i), on));
    over.forEach((up, i) => positions.push(at.getX(i), terrainHeight(at.getX(i), at.getZ(i)) + up, at.getZ(i)));
    const index = layer.index!.array;
    for (let t = 0; t < index.length; t += 3) {
      const corners = [index[t]!, index[t + 1]!, index[t + 2]!];
      if (corners.some((i) => over[i]! > 1e-3)) indices.push(...corners.map((i) => first + i));
    }
  }
  const stones = kerbUnderfoot(runs);
  const kerbFrom = positions.length / 3;
  for (const value of stones.getAttribute('position').array) positions.push(value);
  for (const i of stones.index!.array) indices.push(kerbFrom + i);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.userData['kerbFrom'] = kerbFrom;
  return geometry;
}

/**
 * Builds the whole path network as two meshes: a cream kerb and the sandy
 * surface sitting a few centimetres proud of it. Lays it too ({@link layPaths}).
 */
export function buildPaths(ground: PathGround = OPEN_GROUND): DrawnPaths {
  // The junctions are read off the routes alone, so the doors' come after.
  layRoutes();

  const surface = new GeometryBuilder();
  const kerb = new GeometryBuilder();

  // Every triangle of paving is filed by the route that laid it, so the kerb
  // can later leave out what another route's paving buries — see `settlePaths`.
  const surfaceOwners: number[] = [];
  const kerbOwners: number[] = [];
  // …and every vertex too, so a measure can ask which route laid a stretch of
  // the drawn paving off the mesh itself (`test/procgen`'s bridge-side
  // invariant): a vertex keeps its number through every re-index `settlePaths`
  // does, where a triangle's position in the index does not.
  const surfaceVertexOwners: number[] = [];
  const kerbVertexOwners: number[] = [];
  const own = (list: number[], builder: GeometryBuilder, owner: number): void => {
    while (list.length < builder.triangleCount) list.push(owner);
    const vertices = builder === surface ? surfaceVertexOwners : kerbVertexOwners;
    while (vertices.length < builder.vertexCount) vertices.push(owner);
  };
  ROUTES.forEach((route, owner) => {
    const curve = routeCurve(route);
    const divisions = pathDivisions(curve);
    addRibbonKerb(kerb, curve, route.width, PATH_KERB_OVERHANG, divisions, PATH_KERB_LIFT);
    own(kerbOwners, kerb, owner);
  });

  // Where route ends meet, the paving they leave between their square-cut
  // ends — see `junctionAprons`.
  const aprons = junctionAprons(ROUTES)
    .map((apron) => clearOfBooths(apron))
    .filter((apron): apron is JunctionApron => apron !== null && discMayBeLaid(apron.x, apron.z, apron.radius));
  // Where a door stands at the back of a recess past its doormat, the paving
  // on to it — see `doorAprons`.
  // Owners of paving that is drawn but never walked on — see `doorAprons`.
  const decorativeOwners: number[] = [];
  // The stretches of door apron a measure must let lie under a building, by
  // name: every door's overlap ({@link DOOR_PAVING_OVERLAP} in under it), and
  // the hotel's recess behind its trigger. Each a rectangle — from, to, and the
  // apron's paved reach either side.
  const doorAllowances: { what: string; from: readonly [number, number]; to: readonly [number, number]; halfReach: number }[] = [];
  doorAprons().forEach((apron, k) => {
    if (!apron.walkable) decorativeOwners.push(DOOR_APRON_OWNER_BASE - k);
    const halfReach = apron.width / 2 + PATH_KERB_OVERHANG;
    doorAllowances.push({ what: `${apron.name} overlap under the door`, from: apron.front, to: apron.points[apron.points.length - 1] as readonly [number, number], halfReach });
    if (!apron.walkable) {
      doorAllowances.push({ what: `${apron.name} recess behind the trigger`, from: apron.points[0] as readonly [number, number], to: apron.front, halfReach });
    }
    const curve = routeCurve(apron);
    const divisions = pathDivisions(curve);
    addRibbonKerb(kerb, curve, apron.width, PATH_KERB_OVERHANG, divisions, PATH_KERB_LIFT);
    own(kerbOwners, kerb, DOOR_APRON_OWNER_BASE - k);
  });

  layDoorAprons();
  layScraps();
  publishPaths();

  const whole = pavedShape();
  whole.cut(
    (x, z) => {
      const vertex = surface.vertexCount;
      surface.vertex(x, terrainHeight(x, z) + PATH_SURFACE_LIFT, z, x / 6, z / 6);
      surfaceVertexOwners.push(whole.ownerAt(x, z));
      return vertex;
    },
    (a, b, c) => surface.triangle(a, b, c),
  );
  for (let t = 0; t < surface.triangleCount; t += 1) surfaceOwners.push(surfaceVertexOwners[surface.triangleAt(t)[0]]!);
  decorativeOwners.push(...STALL_STANDS.map((_, k) => STALL_STAND_OWNER_BASE - k));

  // The stones go round the outside of all of it; the flat border is only at the openings in them.
  const openings = kerbOpenings(ground);
  const runs = madeRoom(kerbRuns(planOf(surface), openings));
  const plain = kerb.keep((t) => {
    const at = kerb.triangleAt(t).map((i) => kerb.planAt(i));
    const [x, z] = [(at[0]![0] + at[1]![0] + at[2]![0]) / 3, (at[0]![1] + at[1]![1] + at[2]![1]) / 3];
    return openings.some((open) => Math.hypot(x - open.x, z - open.z) < open.radius) && whole.within(x, z) < 0.01;
  }).map((t) => kerbOwners[t] as number);
  kerbOwners.splice(0, Infinity, ...plain);

  const flats = flatPlaces(ground);
  const camber = camberOf(samples, [{ ...pointOf(PLAZA), radius: PLAZA.radius }, ...aprons], flats);
  // Paving and kerb alike, so neither comes up through the other or the grass.
  for (const [builder, owners, vertexOwners, shows, rise] of [
    [surface, surfaceOwners, surfaceVertexOwners, undefined, camber.rise],
    [kerb, kerbOwners, kerbVertexOwners, KERB_SHOWS, undefined],
  ] as const) {
    const { madeFrom, cutFrom } = builder.layOnFolds(shows, rise);
    for (const vertex of madeFrom) vertexOwners.push(vertexOwners[vertex] as number);
    const before = owners.slice();
    owners.length = 0;
    for (const triangle of cutFrom) owners.push(before[triangle] as number);
  }
  const surfaceMesh = new Mesh(surface.build(), pathSurfaceMaterial());
  surfaceMesh.name = 'path-surface';
  surfaceMesh.receiveShadow = true;

  const kerbMesh = new Mesh(kerb.build(), pathKerbMaterial(true));
  kerbMesh.name = 'path-kerb';
  kerbMesh.receiveShadow = true;
  // The lawn a hand's breadth under them is in the shadow map, and does for both.
  for (const mesh of [surfaceMesh, kerbMesh]) mesh.userData[NOT_IN_SHADOW_MAP] = true;
  dustsKerb(kerbMesh);
  const stones = kerbStrip(runs);
  // Feet keep it clear at doors, stalls, stations, the gate and bridges; the plaza has only its middle kept so.
  const [, ...busy] = flats;
  snowDriftsOn(surfaceMesh, (x, z) => {
    let off = Infinity;
    for (const flat of busy) off = Math.min(off, Math.sqrt((x - flat.x) ** 2 + (z - flat.z) ** 2) - flat.radius);
    return [Math.max(0, whole.within(x, z)), smoothstep(1, 4, off) + 0.5 * smoothstep(12, 30, off)];
  });

  // Owners: an index into `ownerNames` (a route), or negative — the plaza
  // ({@link PLAZA_OWNER}) or a junction apron ({@link JUNCTION_OWNER_BASE}).
  const ownerNames = ROUTES.map((route) => route.name);
  surfaceMesh.userData['vertexOwners'] = Int32Array.from(surfaceVertexOwners);
  surfaceMesh.userData['ownerNames'] = ownerNames;
  // The scraps of lawn paved over: paint that is there only for the paths round it.
  surfaceMesh.userData['scrapOwners'] = pavedScraps().map((_, k) => JUNCTION_OWNER_BASE - aprons.length - k);
  kerbMesh.userData['vertexOwners'] = Int32Array.from(kerbVertexOwners);
  kerbMesh.userData['ownerNames'] = ownerNames;
  surfaceMesh.userData['decorativeOwners'] = Int32Array.from(decorativeOwners);
  kerbMesh.userData['decorativeOwners'] = Int32Array.from(decorativeOwners);
  surfaceMesh.userData['doorAllowances'] = doorAllowances;

  drawnLayers = [drawnLayer(kerbMesh), drawnLayer(surfaceMesh)];
  laid = { surface, surfaceOwners, kerb, kerbOwners, kerbMesh, surfaceMesh, rise: camber.rise };

  return { kerb: kerbMesh, surface: surfaceMesh, stones, runs, underfoot: underfootOf(surfaceMesh.geometry, kerbMesh.geometry, camber, runs) };
}

/** A layer's triangles in plan. */
const planOf = (layer: GeometryBuilder): [[number, number], [number, number], [number, number]][] =>
  Array.from({ length: layer.triangleCount }, (_, t) => layer.triangleAt(t).map((i) => layer.planAt(i)) as [[number, number], [number, number], [number, number]]);

/** Says where the paths lie, to whoever asks `world/paving.ts`. */
function publishPaths(): void {
  // Tell the router where the paving went (issue #416, `world/paving.ts`).
  // The same `samples` and the same `PLAZA` disc `distanceToPath` answers
  // from — read live rather than copied, so a re-drape over a bridge, or a
  // rebuild of the network, cannot leave the router describing paving that
  // has moved. The kerb is deliberately not included: a child walks the
  // surface, and the kerb is the surface's frame.
  publishPaving((sink) => {
    for (const sample of samples) sink(sample.x, sample.z, sample.halfWidth);
    sink(PLAZA.x, PLAZA.z, PLAZA.radius);
  });

  // **And where those two surfaces were actually drawn** (`world/paving.ts`),
  // which is a different question from the one above and has to be answered
  // from the strip *between* samples rather than from discs *at* them.
  //
  // The discs published to the router pinch in between consecutive samples,
  // while the ribbon drawn from those same samples runs straight across — so a
  // surface laid up against the disc union laps over the drawn ribbon in the
  // scallops. Measured, that is 67% of the gateway path's seam against
  // `path-surface`. The kerb is worse: it is deliberately absent from the disc
  // list, so a caller could only approximate it by adding a margin to the
  // surface, and both of the gateway path's kerb seams were **entirely** on
  // ground the discs called clear.
  //
  // Segment-wise, so the answer is the swept strip itself. Consecutive samples
  // in one `run` are adjacent cross-sections of one ribbon; samples either side
  // of a `run` boundary belong to different routes and are not joined. A
  // capsule can only ever *overstate* the trapezoid drawn between two
  // cross-sections (it rounds the ends the strip cuts square), and overstating
  // is the safe direction here: a caller stops a hair early and leaves nothing
  // behind, where understating puts two surfaces in one plane.
  // A door's own paving is drawn as well, where she is let in before she walks on it and no sample of it is kept.
  publishDrawnPath((x, z, layer) => {
    return pavedShape().within(x, z) > (layer === 'kerb' ? -PATH_KERB_OVERHANG : 0);
  });
}

/** Distance from a point to a line segment, in the ground plane. */
function distanceToSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSquared = dx * dx + dz * dz;
  // A zero-length segment — two samples on top of one another, which a curve
  // with a stationary point can produce — degenerates to its own endpoint
  // rather than dividing by zero and answering `NaN`. `NaN < r` is false, so
  // the surface would silently read as clear: this repo's own worked example
  // of a check that cannot fail.
  if (lengthSquared === 0) return Math.hypot(x - ax, z - az);
  let t = ((x - ax) * dx + (z - az) * dz) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (ax + t * dx), z - (az + t * dz));
}

/** Half-stride used to read the slope of a bridge's surface for the lifted
 * vertices' normals — small enough to be local, big enough that the smooth
 * hump profile actually changes across it. */
const DRAPE_NORMAL_STEP = 0.35;

/**
 * **Lifts the stretch of the drawn path a bridge carries onto that bridge.**
 *
 * Jim, 2026-08-24: *"the 'floor' on the bridge should be the normal path
 * texture — it should read as a continuous path that goes over a bridge."*
 * It is the normal path texture because it is the normal path: this moves
 * the vertices of the ribbon and kerb {@link buildPaths} already drew, so
 * the material, the tiling, the kerb and the mesh over a bridge are the
 * same ones a metre before its ramp foot, with no second surface to keep in
 * step (CLAUDE.md, "one surface, one texture"). It also stops the ribbon
 * draping *through* the arch, which is the same bug seen from the other
 * side — paths are drawn before the train has solved its loop, so the
 * paving used to lie on the terrain under a bridge that was built over it
 * afterwards.
 *
 * `surfaceAt` is `bridges.ts`'s `bridgePavingHeightAt` bound to the built
 * bridges — `null` on ordinary ground, the hump's own surface where a
 * bridge carries the paving. Called by `World.ts` the moment `ParkTrain`
 * has built its bridges, which is the earliest anything can answer.
 *
 * Normals are re-derived from the surface's own slope rather than left at
 * the terrain's: a hump climbs at up to ~0.56, and a lit ribbon still
 * shaded as though it were flat lawn reads as a decal rather than a road.
 */
export function drapePathsOverBridges(
  surfaceAt: (x: number, z: number) => number | null,
): void {
  for (const { mesh, lifts } of drawnLayers) {
    const position = mesh.geometry.getAttribute('position') as BufferAttribute;
    const normal = mesh.geometry.getAttribute('normal') as BufferAttribute;
    let lifted = 0;
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const surface = surfaceAt(x, z);
      if (surface === null) continue;
      position.setY(i, surface + (lifts[i] as number));
      lifted += 1;
      // Slope of the hump here, by central difference through the same
      // sampler. Off the bridge's own edge the sampler answers `null`, so
      // fall back to the one-sided difference rather than to flat.
      const east = surfaceAt(x + DRAPE_NORMAL_STEP, z) ?? surface;
      const west = surfaceAt(x - DRAPE_NORMAL_STEP, z) ?? surface;
      const north = surfaceAt(x, z + DRAPE_NORMAL_STEP) ?? surface;
      const south = surfaceAt(x, z - DRAPE_NORMAL_STEP) ?? surface;
      const dydx = (east - west) / (2 * DRAPE_NORMAL_STEP);
      const dydz = (north - south) / (2 * DRAPE_NORMAL_STEP);
      const length = Math.hypot(dydx, 1, dydz);
      normal.setXYZ(i, -dydx / length, 1 / length, -dydz / length);
    }
    if (lifted === 0) continue;
    position.needsUpdate = true;
    normal.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  }
  // The drape moves paving and kerb apart in height, so what is buried has to
  // be asked again of the heights as they now stand.
}

/**
 * **The paths are drawn as they will stay**: decide which kerb the paving hides.
 */
export function settlePaths(): void {
  if (!laid) return;
  const { kerb, kerbMesh } = laid;
  const triangles = kerb.triangleCount;
  // Its first number says how much kerb it was asked of. In the game as delivered it is always saved; without it all the kerb is drawn.
  const [, ...buried] = savedAnswer('buriedKerb', () => [triangles, ...(parkSolver()?.buriedKerb(laid!) ?? [])], (saved) => saved[0] === triangles);
  laid = null;
  const dropped = new Set(buried);
  const at = kerbMesh.geometry.getAttribute('position').array;
  const all = kerbMesh.geometry.index!.array;
  const index: number[] = [];
  for (let t = 0; t < all.length; t += 3) {
    const corners = [all[t]!, all[t + 1]!, all[t + 2]!] as const;
    if (!dropped.has(t / 3) && !standsOnEdge(at, ...corners)) index.push(...corners);
  }
  kerbMesh.geometry.setIndex(index);
}

// ---------------------------------------------------------------- internals

function recordSamples(curve: CatmullRomCurve3, divisions: number, halfWidth: number): void {
  const run = nextRun;
  nextRun += 1;
  for (const sample of sampleCurve(curve, divisions, halfWidth, run)) samples.push(sample);
  blocks = null;
  shape = null;
}

/**
 * **How finely a route's curve is drawn — the one owner.**
 *
 * `buildPaths` uses it to divide the ribbon, the kerb and the samples, and the
 * generator's commit-time crossing screen uses it to reproduce exactly the
 * samples the drawing will lay down. A second `max(24, len / 0.8)` written
 * beside either would be two definitions of "how smooth is a path", and it
 * would drift the first time anybody tuned smoothness — with the screen then
 * measuring a slightly different curve from the one drawn, which is the whole
 * disease this work exists to remove, one level down.
 */
// `pathDivisions` and `curvePoints` live in `paths.ts`, beside `routeCurve`.
// They moved there so the ROUTER can reproduce the drawn geometry before it
// commits a decision — `crossings.ts` imports this file, so anything the router
// needs cannot live here without a cycle. That import direction is exactly why
// the crossing check could only ever run after the graph was published.

/**
 * The samples a curve lays down when it is drawn — **post fillet and
 * Catmull-Rom**, which is the geometry a child actually walks and the only
 * geometry worth asking the railway about. The control polyline is not this.
 */
function sampleCurve(
  curve: CatmullRomCurve3,
  divisions: number,
  halfWidth: number,
  run: number,
): PathSample[] {
  return curvePoints(curve, divisions).map((p) => ({ x: p.x, z: p.z, halfWidth, run }));
}

/**
 * **The drawn samples a candidate set of routes would produce, without drawing
 * anything.**
 *
 * The generator's `pathGraph` task needs the drawn geometry *before* it commits
 * a graph, and a reviewer's first question is reasonably "how can you have
 * drawn samples before anything is drawn". The answer is that **the drawing is
 * a pure function of the graph**: `buildPaths` derives `ROUTES` from
 * `PATH_GRAPH.edges`, turns each into a curve with {@link routeCurve}, and
 * samples it at {@link pathDivisions}. Given the candidate edges, the same
 * three steps give the same samples — so this shares those steps rather than
 * restating them.
 */
export function drawnSamplesFor(routes: readonly RouteDefinition[]): PathSample[] {
  const out: PathSample[] = [];
  let run = 0;
  for (const route of routes) {
    const curve = routeCurve(route);
    for (const sample of sampleCurve(curve, pathDivisions(curve), route.width / 2, run)) {
      out.push(sample);
    }
    run += 1;
  }
  return out;
}

/**
 * **Where a screen looks at the drawn paving**: each drawn sample's centre and
 * out to half its width plus the kerb either side, square to its run (centre,
 * edges, then quarter points) — the first sample with a point `blocked` says
 * yes to, or `null`. One owner, so the plan's screen (`planSolver.ts`'s
 * `drawnSampleUnderASolid`, against the shapes the plan knows) and the
 * desire streets' (`desirePaths.ts`, against the physics world as it stands
 * when they are laid) ask of the same points.
 */
export function firstDrawnFootprint(
  drawn: readonly PathSample[],
  blocked: (x: number, z: number) => boolean,
): PathSample | null {
  for (let i = 0; i < drawn.length; i += 1) {
    const section = drawnCrossSection(drawn, i);
    if (!section) continue;
    for (const [x, z] of section) {
      if (blocked(x, z)) return drawn[i] as PathSample;
    }
  }
  return null;
}

/**
 * **One drawn sample's cross-section, as {@link firstDrawnFootprint} asks it**:
 * five points square to its run, out to half its width plus the kerb either
 * side — centre, the two outer edges, then the quarter points
 * (`[centre, left, -½, +½, right]`). The outer edges are the drawn ribbon's
 * corners: the ribbon is laid straight from one sample's to the next's. Null
 * where the run has no direction there.
 */
export function drawnCrossSection(drawn: readonly PathSample[], i: number): readonly (readonly [number, number])[] | null {
  const here = drawn[i] as PathSample;
  const before = drawn[i - 1]?.run === here.run ? (drawn[i - 1] as PathSample) : here;
  const after = drawn[i + 1]?.run === here.run ? (drawn[i + 1] as PathSample) : here;
  const tx = after.x - before.x;
  const tz = after.z - before.z;
  const t = Math.hypot(tx, tz);
  if (t < 1e-9) return null;
  const reach = here.halfWidth + PATH_KERB_OVERHANG;
  return [0, -1, -0.5, 0.5, 1].map((k) => [here.x - (tz / t) * reach * k, here.z + (tx / t) * reach * k] as const);
}

/**
 * **The kerb, as the two bands you can actually see.**
 *
 * `ART_DIRECTION.md` §7: delete the hidden face, never hold two surfaces apart
 * with an offset. The kerb used to be a full-width ribbon laid `PATH_KERB_LIFT`
 * (0.03 m) under a `PATH_SURFACE_LIFT` (0.055 m) surface ribbon that is only
 * `PATH_KERB_OVERHANG` narrower each side — so every square metre of it except
 * two 0.425 m bands was **buried under the path**, sharing a plane with it, held
 * apart by 25 mm that somebody has to maintain. `check:coplanar` scored the pair
 * at **3.99 m² of shared plane**, the largest garden seam in its whole baseline.
 *
 * Only the bands are drawn now. Nothing changes on screen: the deleted middle
 * was never visible from any camera, being flat under an opaque surface at the
 * same drape. What changes is that there is no longer a stand-off to maintain,
 * and the seam leaves the ratchet rather than sitting in it forever.
 *
 * Found by #481, which does not touch paths: moving pool seed 288's railway
 * moved its bridges, `drapePathsOverBridges` lifted different stretches, and the
 * same two ribbons came to share a plane at five facings instead of one. The
 * ratchet reported it as worse. It was not worse — it was the same buried face
 * seen from more angles, which is what a buried face does when the park moves.
 *
 * The band runs {@link KERB_TUCK} in under the surface's edge, all of it at its
 * own lift. Laid just up to that edge it stood 25 mm under it, and wherever the
 * camera looked at that edge from outside, a thin strip of lawn showed through
 * all along the path; raised to the edge, it had to be cut at every fold of the
 * ground exactly where the paving was, and lay in one plane with any other
 * path's paving that crossed it.
 */
function addRibbonKerb(
  builder: GeometryBuilder,
  curve: CatmullRomCurve3,
  width: number,
  overhang: number,
  divisions: number,
  lift: number,
): void {
  // Both are swept from one cross-section (`pathCrossSection`) by one call, so
  // the band follows the surface's edge, trimmed at a tight corner identically.
  const stations = ribbonStations(curve, divisions);
  const edges = ribbonEdges(stations, pathCrossSection(width));
  // The same cross-sections as its paving's, so the two follow one line.
  const turns = ribbonTurns(stations, edges, (x, z) => discMayBeLaid(x, z, width / 2));
  const at = <T>(all: readonly T[]): T[] => turns.map((i) => all[i] as T);
  const [outerRight, right, left, outerLeft] = edges.map(at);
  const vAt = (travelled: number): number => travelled / Math.max(1, overhang);
  addRibbonStrip(builder, at(stations), tuckedIn(left!, right!, outerLeft!, 1), outerLeft!, lift, vAt, lift, [1, 0]);
  addRibbonStrip(builder, at(stations), outerRight!, tuckedIn(right!, left!, outerRight!, -1), lift, vAt);
}

/** How far a kerb runs in under its paving's edge, metres: past where the lowest camera could see in under it. */
const KERB_TUCK = 0.08;

/** The surface's `edge`, moved {@link KERB_TUCK} in towards its `other` one, or half way where they are that near.
 * On the inside of a tight corner the band would fold over, `outer` being drawn in there; it stays at the edge.
 */
function tuckedIn(
  edge: readonly (readonly [number, number])[],
  other: readonly (readonly [number, number])[],
  outer: readonly (readonly [number, number])[],
  side: 1 | -1,
): (readonly [number, number])[] {
  const tucked: (readonly [number, number])[] = edge.map(([x, z], i) => {
    const [ox, oz] = other[i] as readonly [number, number];
    const share = Math.min(0.5, KERB_TUCK / (Math.hypot(ox - x, oz - z) || 1));
    return [x + (ox - x) * share, z + (oz - z) * share];
  });
  const folds = (i: number): boolean => {
    const [a, b, c, d] = [tucked[i]!, outer[i]!, tucked[i + 1]!, outer[i + 1]!];
    return side * facesSky(a, b, c) < 0 || side * facesSky(b, d, c) < 0;
  };
  for (let i = 0; i + 1 < edge.length; i += 1) {
    if (!folds(i)) continue;
    for (const k of [i, i + 1]) tucked[k] = edge[k]!;
    // Which may fold it against the one before, and that against the one before it.
    for (let k = i - 1; k >= 0 && folds(k); k -= 1) tucked[k] = edge[k]!;
  }
  return tucked;
}

/** Segments round a junction apron: a 1.3-1.8 m disc, so ~25 cm per chord. */

/** A paved disc where route ends meet. */
export interface JunctionApron {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/**
 * **Where the paving leaving a route's end fans out wider than a straight
 * line, the ground in the fan's elbow is paved too.**
 *
 * Each route is drawn as its own ribbon, cut square across its centreline at
 * each end. Where two routes *end* at one node at an angle — a network corner
 * that is two routes rather than one route's filleted turn — the square ends
 * overlap on the inside of the angle and leave a wedge of lawn on the outside,
 * between the two outer kerbs: a notch in the paving at the corner, up to
 * half-width² in area. Seed 11 has one at (-43.0, -13.0), where three routes
 * end together at 135°. The same happens where a route ends on another route's
 * square junction corner (`squareJunctionCorners`): that corner is drawn as a
 * turn of the ribbon through it, which cuts its outside corner off along the
 * chord.
 *
 * The test is the one that decides it exactly. Round a node, list the
 * directions paving leaves it in — every drawn run through or from it. A
 * square-cut ribbon leaving along `d` covers nothing more than 90° from `d`
 * near the node, so the lawn between two neighbouring directions is uncovered
 * there only when they are **more than 180° apart**. A dead end (one
 * direction, or several within {@link APRON_DEAD_END} of one another) is
 * left alone: its end is meant to be square. A T on a route's
 * straight body (the body leaves both ways, 180° apart) and a route passing
 * straight through a junction need nothing.
 *
 * Every other route end gets a paved disc of the widest meeting route's
 * half-width, with its own annulus of kerb: exactly the ground within half a
 * path's width of the node, tangent to each ribbon's edges, so the outside of
 * the corner comes out rounded like every filleted corner in the park, and
 * nothing is paved that `isOnPath` (discs of half-width round every sample,
 * the end samples included) did not already call paved. The kerb annulus under
 * the routes' paving is `settlePaths`' to bury, like the plaza's. A node inside
 * the plaza has the plaza. So does the tip of a route that turns back on
 * itself inside its own width — see {@link hairpinTips}.
 *
 * Reads the drawn centreline ({@link samples}, run `k` being `routes[k]`), so
 * call it after the routes are recorded.
 */
export function junctionAprons(routes: readonly RouteDefinition[]): JunctionApron[] {
  const byRun = new Map<number, PathSample[]>();
  for (const sample of samples) {
    const run = byRun.get(sample.run);
    if (run) run.push(sample);
    else byRun.set(sample.run, [sample]);
  }
  const aprons: JunctionApron[] = [];
  for (const route of routes) {
    if (route.closed || route.points.length < 2) continue;
    const ends = [route.points[0], route.points[route.points.length - 1]] as (readonly [number, number])[];
    for (const [x, z] of ends) {
      if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.radius) continue;
      if (aprons.some((apron) => Math.hypot(apron.x - x, apron.z - z) <= JUNCTION_SNAP)) continue;
      const bearings: number[] = [];
      let radius = route.width / 2;
      for (const [run, line] of byRun) {
        const leaving = bearingsLeaving(line, x, z);
        if (leaving.length === 0) continue;
        bearings.push(...leaving);
        radius = Math.max(radius, (routes[run] as RouteDefinition).width / 2);
      }
      if (bearings.length < 2) continue;
      bearings.sort((p, q) => p - q);
      let widest = 0;
      for (let k = 0; k < bearings.length; k += 1) {
        const next = k + 1 < bearings.length ? (bearings[k + 1] as number) : (bearings[0] as number) + 2 * Math.PI;
        widest = Math.max(widest, next - (bearings[k] as number));
      }
      // Wider than a straight line, or it covers itself; and not so wide that
      // every bearing is one way — that is a dead end, however many routes
      // arrive at it side by side.
      if (widest <= Math.PI + APRON_GAP_SLACK || widest >= 2 * Math.PI - APRON_DEAD_END) continue;
      aprons.push({ x, z, radius });
    }
  }
  // Hairpins: a run that turns back on itself inside its own width.
  byRun.forEach((line, run) => {
    const route = routes[run] as RouteDefinition;
    if (route.closed) return;
    for (const k of hairpinTips(line)) {
      const tip = line[k] as PathSample;
      if (Math.hypot(tip.x - PLAZA.x, tip.z - PLAZA.z) < PLAZA.radius) continue;
      aprons.push({ x: tip.x, z: tip.z, radius: route.width / 2 });
    }
  });
  return aprons;
}

/**
 * The samples of one run at which it turns back on itself — its two bearings
 * from the sample, read {@link APRON_BEARING_REACH} away, within
 * {@link APRON_DEAD_END} of each other — one per hairpin, the tightest.
 *
 * A route that doubles back inside its own width (seed 11's gate approach
 * runs north to (35.53, -13.63) and straight back south along itself) cannot
 * be swept as a ribbon round the turn: `ribbonEdges` draws the inside of it in
 * to the centreline, and the tip comes out as a point, a V of lawn either side
 * of it (0.57 m² there). The paving a child sees there is the two legs side by
 * side ending together — a dead end of both, and a dead end is square, or at
 * the turn a half-width round.
 */
function hairpinTips(line: readonly PathSample[]): number[] {
  const tips: number[] = [];
  let best = -1;
  let bestAngle = Infinity;
  const reach = (k: number, way: -1 | 1): PathSample | null => {
    const from = line[k] as PathSample;
    for (let j = k + way; j >= 0 && j < line.length; j += way) {
      const p = line[j] as PathSample;
      if (Math.hypot(p.x - from.x, p.z - from.z) >= APRON_BEARING_REACH) return p;
    }
    return null;
  };
  for (let k = 1; k + 1 < line.length; k += 1) {
    const here = line[k] as PathSample;
    const back = reach(k, -1);
    const ahead = reach(k, 1);
    let angle = Infinity;
    if (back && ahead) {
      const a = Math.atan2(back.z - here.z, back.x - here.x);
      const b = Math.atan2(ahead.z - here.z, ahead.x - here.x);
      angle = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    }
    if (angle < APRON_DEAD_END) {
      if (angle < bestAngle) {
        bestAngle = angle;
        best = k;
      }
    } else if (best >= 0) {
      tips.push(best);
      best = -1;
      bestAngle = Infinity;
    }
  }
  if (best >= 0) tips.push(best);
  return tips;
}

/** Past a straight line by this much (radians, 3°) before a fan's elbow is worth paving. */
const APRON_GAP_SLACK = (3 * Math.PI) / 180;

/**
 * Bearings all within this of one another (radians, 45°) leave a node one way:
 * a dead end, square-cut like any other, not an elbow. Seed 11's waterFight
 * doormat at (41.19, 28.03) has a connector leaving the spur's last corner back
 * along the spur itself; paving it as an elbow put a disc out past the doormat.
 */
const APRON_DEAD_END = Math.PI / 4;

/** How near a drawn centreline must pass a node to leave it, metres. */
const APRON_ON_LINE = 0.1;

/** How far along a centreline its bearing from a node is read, metres. */
const APRON_BEARING_REACH = 1.0;

/**
 * The bearings (radians, `atan2(dz, dx)`) in which one drawn run leaves the
 * point `(x, z)` — none if it does not pass within {@link APRON_ON_LINE} of
 * it, one if it ends there, two if it runs through.
 */
function bearingsLeaving(line: readonly PathSample[], x: number, z: number): number[] {
  let best = Infinity;
  let at = -1;
  let t = 0;
  for (let i = 1; i < line.length; i += 1) {
    const a = line[i - 1] as PathSample;
    const b = line[i] as PathSample;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length2 = dx * dx + dz * dz;
    const u = length2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / length2)) : 0;
    const d = Math.hypot(a.x + dx * u - x, a.z + dz * u - z);
    if (d < best) {
      best = d;
      at = i - 1;
      t = u;
    }
  }
  if (at < 0 || best > APRON_ON_LINE) return [];
  const out: number[] = [];
  // Walk each way from the foot of the node until the line is REACH away.
  for (const way of [-1, 1] as const) {
    let k = way < 0 ? (t > 0 ? at : at - 1) : t < 1 ? at + 1 : at + 2;
    let far: PathSample | null = null;
    for (; k >= 0 && k < line.length; k += way) {
      const p = line[k] as PathSample;
      far = p;
      if (Math.hypot(p.x - x, p.z - z) >= APRON_BEARING_REACH) break;
    }
    // A run that ends within a hand's width of the node does not leave it that way.
    if (!far || Math.hypot(far.x - x, far.z - z) < APRON_BEARING_REACH / 2) continue;
    out.push(Math.atan2(far.z - z, far.x - x));
  }
  return out;
}

/** The owner id the plaza's disc and annulus are filed under. */
const PLAZA_OWNER = -1;

/**
 * **Whether a disc of paving and its kerb, `radius` round `(x, z)`, stays off
 * every planned bridge.** A junction apron or a repair disc is laid on the
 * ground only: over a bridge the paving is the route's own ribbon, draped onto
 * the hump with its two kerb bands, and nothing else (the bridge invariants
 * count exactly that). Seed 0's `spur-building` starts at (-2.45, 16.50), a
 * hairpin off the gate approach at the foot of its bridge's ramp; an apron
 * there reached 1.6 m onto the ramp.
 */
function clearOfBridges(x: number, z: number, radius: number): boolean {
  return !pointStandsOnABridgeRamp(x, z, radius + PATH_KERB_OVERHANG);
}

/**
 * **And off the gateway.** The gate approach's gate end is not an end: the
 * gateway path carries the paving on out through the arch (`Entrance.ts`),
 * laid up to what `publishDrawnPath` says is drawn — the round cap past the
 * approach's square end included. A disc reaching into that cap lies under the
 * gateway path's end: seed 2, where a spur leaves the gate sideways, and seed
 * 13, where the approach leaves it 5° off straight, each paved the gate end as
 * an elbow (`check:coplanar`, 0.007 and 0.002 m² at 7 mm).
 */
function clearOfTheGateway(x: number, z: number, radius: number): boolean {
  return Math.hypot(x, z - GATE_CORRIDOR_START_Z) >= radius + PATH_KERB_OVERHANG;
}

/**
 * **A junction apron that keeps out from under the booths** (and the
 * buildings: `paths.ts`'s `distanceToBuiltSolids`). A spur and a
 * connector that both end on a stall's stand point meet there, and the disc
 * that paves their meeting reached 1.73 m (half a path plus the kerb) from a
 * stand point that stands 1.45 m from the booth's front wall — 0.2–0.3 m² of
 * kerb under every such booth (`noDrawnPavingUnderASolid`, 2 Oct 2026). So
 * the disc is shrunk to stop short of the booth's body (its walls included,
 * `boothCorners` and the booth's own box: the one owner of where a booth
 * stands), or not laid at all if that would leave less than half a path.
 */
function clearOfBooths(apron: JunctionApron): JunctionApron | null {
  const room = distanceToBuiltSolids(apron.x, apron.z);
  const radius = Math.min(apron.radius, room - PATH_KERB_OVERHANG - BUILT_SOLID_MARGIN);
  if (radius >= apron.radius) return apron;
  return radius >= apron.radius / 2 ? { ...apron, radius } : null;
}

/** Where a disc of paving may be laid: on the ground, off every bridge and off the gateway. */
function discMayBeLaid(x: number, z: number, radius: number): boolean {
  return clearOfBridges(x, z, radius) && clearOfTheGateway(x, z, radius);
}

/** Door apron `k`'s ribbon and kerb are filed under `DOOR_APRON_OWNER_BASE - k`. */
export const DOOR_APRON_OWNER_BASE = -100_000;

/**
 * **The paving from a doormat on to its drawn door, and
 * {@link DOOR_PAVING_OVERLAP} in under it** (`parkLayout.ts`'s `doorApronOf`),
 * straight, at the arriving route's own width: the hotel's
 * sliding doors stand ~4.9 m inside its facade at the back of a recess, past
 * the trigger the doormat is on, and the castle's steps can stand inside the
 * plot its doormat is pushed clear of. Without it a child sees lawn between
 * the end of the path and the door (`drawnPavingReachesEveryDoor`).
 *
 * And the ferris wheel's, on from where its approach edge stops to its pier
 * and in under the pier's foot (`minigames/ferrisWheel/approach.ts`): no door,
 * but the same job — paving up to the ride with no lawn between.
 *
 * A walkable apron (the castle's, open lawn) records its samples like any
 * route, so the router, the scatter and the waypoints all know it is paving.
 * The hotel's records none: it lies behind the trigger, on ground she is let
 * in before she reaches, and a waypoint seeded there would be stranded.
 */
function doorAprons(): (RouteDefinition & { readonly walkable: boolean; readonly front: readonly [number, number] })[] {
  const aprons: (RouteDefinition & { readonly walkable: boolean; readonly front: readonly [number, number] })[] = [];
  for (const node of PATH_GRAPH.nodes) {
    // A stall too, when it is a building with a door of its own: the Spooky
    // House's doormat stands clear of its walls, and without this its path
    // stopped ~2 m of lawn short of the drawn door. Any other stall has no
    // `door` in the manifest, so `doorApronOf` answers null for it.
    if (node.kind !== 'anchor' && node.kind !== 'stall') continue;
    const entry = PARK_LAYOUT.entries.get(node.id);
    if (!entry) continue;
    if (node.id === 'ferrisWheel') {
      // The wheel's approach, on from the booth's serving spot, where its
      // edge stops, to the pier and in under its foot
      // (`ferrisWheel/approach.ts`) — only where that edge is drawn, or it
      // would be paving joined to nothing.
      const approach = ROUTES.find((route) => route.name === `approach-${node.id}`);
      if (!approach) continue;
      const { apron: points, front } = ferrisApproach([entry.x, entry.z], [entry.entranceX, entry.entranceZ]);
      aprons.push({ name: `apron-${node.id}`, points, width: approach.width, closed: false, walkable: true, front });
      continue;
    }
    const apron = doorApronOf(entry);
    if (!apron) continue;
    const width = ROUTES.find((route) => route.name === `spur-${node.id}`)?.width ?? 2.6;
    // The building stands along the planet's up, not the world's, so seen from
    // above its front is a little nearer its middle than it was drawn: 0.14 m
    // at the Library, a turn of 11.7 degrees and 7 m of steps.
    const up = upAt(entry.x, terrainHeight(entry.x, entry.z), entry.z);
    const [fx, fz] = apron.facing;
    const nearer = ((fx * up.x + fz * up.z) ** 2 / (1 + up.y)) * Math.max(0, (apron.front[0] - entry.x) * fx + (apron.front[1] - entry.z) * fz);
    aprons.push({
      name: `door-${node.id}`,
      // From a little way back on the path, not from its very end: two ribbons
      // that only touch show a hairline of lawn between them.
      points: [[entry.entranceX + apron.facing[0] * DOOR_APRON_LAP, entry.entranceZ + apron.facing[1] * DOOR_APRON_LAP], [apron.to[0] - fx * nearer, apron.to[1] - fz * nearer]],
      width,
      closed: false,
      walkable: apron.walkable,
      front: apron.front,
    });
  }
  return aprons;
}

/** How far a door's paving runs back over the end of the path that comes to it, metres. */
const DOOR_APRON_LAP = 0.1;

/** Junction apron `k`'s disc and annulus are filed under `JUNCTION_OWNER_BASE - k`. */
const JUNCTION_OWNER_BASE = -2;

// Derived from a decision the park's driver may unwind: forgotten with it.
registerPlanCache(() => {
  cachedBorderSegments = null;
  drawnLayers = [];
  laid = null;
  nextRun = 0;
});
