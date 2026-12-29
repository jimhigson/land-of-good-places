import { PLAZA, type PathNode } from '../../src/world/paths';
import { PARK_LAYOUT } from '../../src/world/parkLayout';
import { drawnPathPolyline } from '../../src/world/pathDetour';
import { PATH_GRAPH, distanceToPath, routeCurve } from '../../src/world/pathGraph';
import { LEADS_TO, SAVES_EVERYBODY, meanSaving, savesAWalk } from '../../src/world/pathPurpose';
import { junctionReach, spursOffTheDrawnCentreLine } from '../../src/world/spurJoins';
import { PLAYER_RADIUS } from '../../src/core/constants';
import { pavedOnlyLattice } from './pavedRoutes';

/** Paving this near a doormat is at it, metres: half her own radius, since the measure reads the paint to a cell. */
const AT_THE_DOOR = PLAYER_RADIUS / 2;

type Spot = { readonly x: number; readonly z: number };

/** The ends of the paved paths that branch off nothing, as things lie (`spurJoins.ts`). */
function branchesOffNothing(): number {
  return spursOffTheDrawnCentreLine(
    PATH_GRAPH.edges
      .filter((edge) => edge.paved)
      .map((edge) => ({ name: edge.route.name, from: edge.from, to: edge.to, backbone: edge.route.closed, points: drawnPathPolyline(routeCurve(edge.route)) })),
    PATH_GRAPH.nodes.map((node) => ({ x: node.x, z: node.z, reach: junctionReach(node, PLAZA.radius) })),
  ).strays.length;
}

/**
 * Is this somewhere a path is wanted? Everywhere but the spot a ride puts her
 * down, where she already is. The Rail Race's is also the way in to it, and the
 * Sky Cruiser's stairs are the ways up to it and down.
 */
const wanted = (node: PathNode): boolean => node.kind !== 'exit' || node.id === 'exit-railRace' || node.id.startsWith('stairs-');

/**
 * **The paths the park would not miss** (`pathPurpose.ts`), by name: with one
 * of them gone every place a path is wanted is as near the paving, every walk
 * between those places and the ends of the other paths is there still, none of
 * them is longer by more than a path's breadth, and the average one hardly. No
 * other path branches off it.
 * Jim, 29 Dec 2026: *"make sure the procgen doesn't make them any more"*.
 *
 * The plan joins every place to the network before it knows which way anybody
 * walks, so this asks of the whole network, once it is laid, before anything is
 * planted by it. A path to a put-down spot is asked first, then the last laid.
 * `lift` lays the network without the paths named.
 */
export function needlessPaths(lift: (names: readonly string[]) => void): string[] {
  const pit = PARK_LAYOUT.entries.get('ballPit');
  const uses: Spot[] = PATH_GRAPH.nodes.filter(wanted).map(({ x, z }) => ({ x, z }));
  if (pit) {
    for (let side = 0; side < 8; side += 1) {
      const a = (side / 8) * Math.PI * 2;
      uses.push({ x: pit.x + Math.cos(a) * pit.boundingRadius, z: pit.z + Math.sin(a) * pit.boundingRadius });
    }
  }
  const toExit = new Set(PATH_GRAPH.nodes.filter((node) => !wanted(node)).map((node) => node.id));
  const asked = PATH_GRAPH.edges
    // An approach is the last few metres to a gate or a counter, and the paving under the door hangs on it.
    .filter((edge) => edge.paved && !edge.route.closed && !edge.route.name.startsWith('approach-'))
    .reverse()
    .sort((a, b) => Number(toExit.has(b.to) || toExit.has(b.from)) - Number(toExit.has(a.to) || toExit.has(a.from)));
  const gone: string[] = [];
  let paving = pavedOnlyLattice();
  const loose = branchesOffNothing();
  let near = uses.map((use) => distanceToPath(use.x, use.z));
  for (const { route } of asked) {
    lift([...gone, route.name]);
    // …nor may a path that branches off this one be left hanging.
    if (branchesOffNothing() > loose) continue;
    const nearWithout = uses.map((use) => distanceToPath(use.x, use.z));
    // …nor may a path that comes right up to a door stop short of it.
    const serves = uses.some(
      (_, i) => (near[i]! <= LEADS_TO && nearWithout[i]! > Math.max(0, near[i]!) + PLAYER_RADIUS) || (near[i]! <= AT_THE_DOOR && nearWithout[i]! > AT_THE_DOOR),
    );
    if (serves) continue;
    const without = pavedOnlyLattice();
    const ends = PATH_GRAPH.edges
      .filter((edge) => edge.paved)
      .flatMap((edge) => [edge.route.points[0]!, edge.route.points[edge.route.points.length - 1]!])
      .map(([x, z]) => ({ x, z }));
    const spots = [...uses.filter((_, i) => near[i]! <= LEADS_TO), ...ends];
    const walk = (on: typeof paving) => (i: number, j: number): number => on.distance(spots[i]!.x, spots[i]!.z, spots[j]!.x, spots[j]!.z);
    const [by, round] = [walk(paving), walk(without)];
    const missed = spots.some((_, i) => spots.some((__, j) => j > i && Number.isFinite(by(i, j)) && savesAWalk(round(i, j), by(i, j), route.width)));
    if (missed || meanSaving(spots.length, round, by) >= SAVES_EVERYBODY) continue;
    gone.push(route.name);
    paving = without;
    near = nearWithout;
  }
  lift(gone);
  return gone;
}
