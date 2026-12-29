/**
 * **Desire paving: streets laid where the park's walkers cut across the grass,
 * most-walked first, until most routes are mostly paved.**
 *
 * Jim, 10 Dec 2026, on `check:path-preference`'s "most routes are mostly
 * paved" restarting whole parks: *"fix that by just adding more paving if it
 * fails, where the character walked most often if possible"*. So the clause
 * stops being a verdict on a finished park and becomes a step in building one.
 *
 * ## What is walked, and by what
 *
 * The measure's own probes, routes and arithmetic (`pavedRoutes.ts`, one
 * owner): junction to junction of the solved network, routed by the player's
 * `NavGrid` with the paving weighting, over the population the measure makes
 * its claim about (arrived, and servable by the paving within
 * `SOLVER_PRICES`). A route under {@link PAVED_FLOOR} is a route
 * the bar counts against the park; each stretch of grass it crosses — from
 * where it steps off the paving to where it steps back on — is a desire line.
 *
 * ## What is laid
 *
 * The desire line walked by the most under-floor routes first (ties: the
 * longer stretch of grass), as a street between the junctions nearest where
 * it leaves and rejoins the paving, laid by `paths.ts`'s `layDesireStreet` — the
 * connector's own router and screens, so it keeps to the street lattice, off
 * booths and buildings, off the railway and the bridges, off the rides'
 * corridors and the rainbow's feet, exactly as any optional street does. A
 * line refused is **nudged first** (`NUDGE_LADDER`, the solver's one owner of
 * a small move: both ends moved together, centimetres then decimetres, each
 * junction sliding along the path it joins), then the next line is tried. After every street the routes are walked again,
 * because a street changes where everyone walks, and which pairs the paving
 * can serve at all.
 *
 * ## When, and why then
 *
 * In the solved build only, once every fixed structure has registered its
 * colliders and before the world phase decides the scenery: the routes are
 * the router's, and the router needs the physics world, which the plan phase
 * does not have. The garden's paths are redrawn with them, so the scenery the
 * world phase plants keeps off them. They are a built decision
 * (`built.desirePaths`), not part of the plan's graph: the park file carries
 * the plan's graph as the plan left it and the streets beside it, and a
 * hydrated park lays them at the same moment of its build as the solved park
 * did (`worldPhase.ts`'s `decideDesirePaths`) — so everything built before
 * them saw the same paving in both, by construction rather than by care.
 *
 * It aims {@link DESIRE_HEADROOM} over the bar, because it walks a park with
 * no scenery in it yet and the measure walks the finished one. The measure
 * stays as the safety net and should then never fire; that is measured
 * (`accept:parks`), not assumed.
 *
 * `LGP_NO_DESIRE_PATHS=1` leaves the step out — the red run: a park below the
 * bar must still fail the measure without it.
 */
import { NUDGE_LADDER } from '../boot/featureBuilder';
import { forgetPavingForTesting, pavingSourceForTesting, publishPaving } from '../../src/world/paving';
import { PATH_GRAPH, drawnSamplesFor, firstDrawnFootprint, isOnPath, layDesireStreets, type DesireStreets } from '../../src/world/pathGraph';
import { KID_HEIGHT } from '../../src/art/models/kidHeight';
import type { Physics } from '../../src/physics/Physics';
import { planPart } from '../../src/world/parkPlan';
import { latticeStateSnapshot, restoreLatticeState, type PathEdge, type RouteDefinition } from '../../src/world/paths';
import type { DesireView } from '../../src/world/prebuilt/solverPort';
import { curvePoints, pathDivisions, routeCurve } from '../../src/world/paths';
import { SAVES_EVERYBODY, meanSaving, savesAWalk } from '../../src/world/pathPurpose';
import { recordBuilt } from './builtLog';
import { lawnScraps } from './lawnScraps';
import { needlessPaths } from './needlessPaths';
import { desireJunction, layDesireStreet } from './paths';
import {
  PAVED_FLOOR,
  PAVED_SHARE,
  junctionProbes,
  mostlyPavedShare,
  pavedFraction,
  pavedOnlyLattice,
  pavedRoutePopulation,
  playerGrid,
  servedBy,
  walk,
  type PavedOnlyLattice,
  type Traced,
} from './pavedRoutes';

/**
 * **How far over the bar the step paves: five points.** It walks the park as
 * the fixed structures leave it; the measure walks it with every tree, bush,
 * wall and lamp standing, which re-routes a walk off the grass now and then.
 * Five points is two or three routes of a 50-route population, the size of
 * the drift between the two parks that this step exists to make irrelevant.
 */
export const DESIRE_HEADROOM = 0.05;

/** A stretch of grass shorter than this is a corner cut, not a desire line worth a street. */
const MIN_DESIRE_STRETCH = 3;

/** How finely a walk is read for where it steps off and on the paving — the measure's own `TRACE_STEP`. */
const READ_STEP = 0.25;

/** Desire lines whose ends fall in the same cells are one line, walked by every route that walks either. */
const DESIRE_CELL = 3;

/** The most streets one park is given. A park that wants more has a network problem no desire line answers. */
const MAX_DESIRE_STREETS = 16;

/**
 * The most lines put to the street router per park, nudges included — bounded
 * work, counted not timed. Measured on seed 11 (forced to aim at 97%): 600
 * asks took 45 s and were spent after nine streets, nearly all on the nudge
 * ladders of lines the screens refuse wherever they are moved.
 */
const MAX_LAY_ASKS = 1500;

interface DesireLine {
  readonly key: string;
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  /** Under-floor routes that walk it. */
  walkers: number;
  /** Metres of grass it crosses, the longest seen. */
  grass: number;
}

/** The stretches of grass one walk crosses: where it stepped off the paving, where it stepped back on, and the grass between. */
function grassStretches(run: Traced): { from: [number, number]; to: [number, number]; grass: number }[] {
  const out: { from: [number, number]; to: [number, number]; grass: number }[] = [];
  let lastOn: [number, number] = [run.path[0]![0], run.path[0]![1]];
  let offFrom: [number, number] | null = null;
  let grass = 0;
  for (let i = 1; i < run.path.length; i += 1) {
    const [px, pz] = run.path[i - 1]!;
    const [qx, qz] = run.path[i]!;
    const leg = Math.hypot(qx - px, qz - pz);
    const steps = Math.max(1, Math.ceil(leg / READ_STEP));
    for (let s = 0; s < steps; s += 1) {
      const t = (s + 0.5) / steps;
      const x = px + (qx - px) * t;
      const z = pz + (qz - pz) * t;
      if (isOnPath(x, z)) {
        if (offFrom) {
          if (grass >= MIN_DESIRE_STRETCH) out.push({ from: offFrom, to: [x, z], grass });
          offFrom = null;
          grass = 0;
        }
        lastOn = [x, z];
      } else {
        offFrom ??= lastOn;
        grass += leg / steps;
      }
    }
  }
  return out;
}

function lineKey(a: readonly [number, number], b: readonly [number, number]): string {
  const cell = (p: readonly [number, number]): string => `${Math.round(p[0] / DESIRE_CELL)},${Math.round(p[1] / DESIRE_CELL)}`;
  const [first, second] = [cell(a), cell(b)].sort();
  return `${first}|${second}`;
}


/** How wide a column {@link streetUnderASolid} stands at each footprint point: a finger's width, the footprint's own points doing the spacing. */
const STREET_PROBE_RADIUS = 0.05;

/**
 * **What a street would run under**, as the physics world stands when the
 * streets are laid (every fixed structure registered, no scenery yet): the
 * first solid body in a child-tall column ({@link KID_HEIGHT}) over any point
 * of its drawn footprint (`firstDrawnFootprint`, the plan's screen's own
 * points), or `null` where it runs under nothing. The router keeps off what
 * the plan can name — booths, buildings, the railway, the Sky Cruiser's
 * corridor, the rainbow's feet — and the streets are laid after the plan, so
 * this asks the world for everything else built by then (a slide leg, a
 * station, a fence) that a child would walk into. A street refused here is
 * nudged and asked again like any other refusal. `noDrawnPavingUnderASolid`
 * asks the finished park the same question.
 */
function streetUnderASolid(physics: Physics, route: RouteDefinition): string | null {
  let what: string | null = null;
  firstDrawnFootprint(drawnSamplesFor([route]), (x, z) => (what = solidOver(physics, x, z)) !== null);
  return what;
}

/** The solid body a child would walk into at a spot, by name, or `null`. */
function solidOver(physics: Physics, x: number, z: number): string | null {
  const solid = physics.groundBlockers(x, z, STREET_PROBE_RADIUS, KID_HEIGHT)?.find((c) => !c.isSensor());
  return solid ? (physics.infoOf(solid)?.what ?? 'an unnamed solid') : null;
}


/**
 * **Is there paving that already goes this way?** A walker cuts a corner beside
 * a path as readily as she crosses a lawn no path crosses, and until 29 Dec 2026
 * both were answered with a street: five of park 5's fifteen lay beside paving
 * that joined the same two spots already, as a bulge at a corner or a second
 * lane (`pathPurpose.ts`). Asked of the paving as it stands before the street. One
 * that saves each walk little is still laid where enough of the walks between
 * `spots`, the network's junctions, would take it: walked over the paving with
 * the street in it (`laid`), since what a corner saves is in the breadth of the
 * paint and not in its middle line.
 */
export function wayIsPavedAlready(paving: PavedOnlyLattice, route: RouteDefinition, spots: readonly { readonly x: number; readonly z: number }[], laid: () => PavedOnlyLattice): boolean {
  const curve = routeCurve(route);
  const drawn = curvePoints(curve, pathDivisions(curve));
  const [a, b] = [drawn[0]!, drawn[drawn.length - 1]!];
  let length = 0;
  for (let i = 1; i < drawn.length; i += 1) length += Math.hypot(drawn[i]!.x - drawn[i - 1]!.x, drawn[i]!.z - drawn[i - 1]!.z); // flat-ok: against `PavedOnlyLattice`, which is flat too
  if (savesAWalk(paving.distance(a.x, a.z, b.x, b.z), length, route.width)) return false;
  const cut = laid();
  const walk = (on: PavedOnlyLattice) => (i: number, j: number): number => on.distance(spots[i]!.x, spots[i]!.z, spots[j]!.x, spots[j]!.z);
  return meanSaving(spots.length, walk(paving), walk(cut)) < SAVES_EVERYBODY;
}

/**
 * Lay the park's desire streets (see the header) and record them as the
 * park's `built.desirePaths`. Prints one line to stderr whatever it did, so a
 * park that needed none says so. `aim` is for probing the step itself.
 */
export function layDesirePaths(view: DesireView, aim = PAVED_SHARE + DESIRE_HEADROOM): DesireStreets {
  const nodeProcess = (globalThis as { process?: { stderr?: { write: (s: string) => unknown }; env?: Record<string, string | undefined> } }).process;
  // The network and the lattice as the plan left them: the streets join them.
  layDesireStreets([]);
  restoreLatticeState(planPart('pathLattice'));
  if (nodeProcess?.env?.['LGP_NO_DESIRE_PATHS'] === '1') {
    nodeProcess.stderr?.write('desire-paths: LEFT OUT (LGP_NO_DESIRE_PATHS=1) — the park keeps the paving its plan drew\n');
    return recordBuilt('desirePaths', { edges: [], lattice: latticeStateSnapshot() });
  }

  /** The plan's own paths the park would not miss: gone before the streets are, which may then join only what is there. */
  let lifted: readonly string[] = [];
  const lay = (streets: readonly PathEdge[], without: readonly string[]): void => {
    layDesireStreets(streets, [], without);
    view.relay();
  };
  lifted = needlessPaths((names) => lay([], names));

  let grid = playerGrid(view);
  const { probes } = junctionProbes(view, grid);

  // The paving-blind walks do not change as paving is added (paving has no
  // collider), so they are walked once — with the paving forgotten exactly as
  // the measure forgets it, and put back.
  const saved = pavingSourceForTesting();
  forgetPavingForTesting();
  let unweighted: Traced[];
  try {
    const blind = playerGrid(view);
    unweighted = probes.map((probe) => walk(view, blind, probe.ax, probe.az, probe.bx, probe.bz));
  } finally {
    if (saved) publishPaving(saved);
  }

  const census = (): { weighted: Traced[]; population: number[]; share: number } => {
    const weighted = probes.map((probe) => walk(view, grid, probe.ax, probe.az, probe.bx, probe.bz));
    const population = pavedRoutePopulation(weighted, unweighted, servedBy(pavedOnlyLattice(), probes, unweighted));
    return { weighted, population, share: mostlyPavedShare(weighted, population).share };
  };

  let now = census();
  const before = now.share;
  const edges: PathEdge[] = [];
  const laidEnds: (readonly [readonly [number, number], readonly [number, number]])[] = [];
  const streets: string[] = [];
  const tried = new Set<string>();
  let asks = 0;
  let refused = 0;
  let paved = 0;
  const underSolids: string[] = [];
  while (now.share < aim && edges.length < MAX_DESIRE_STREETS && asks < MAX_LAY_ASKS) {
    const lines = new Map<string, DesireLine>();
    for (const i of now.population) {
      const run = now.weighted[i]!;
      if (pavedFraction(run) >= PAVED_FLOOR) continue;
      const seen = new Set<string>();
      for (const stretch of grassStretches(run)) {
        const key = lineKey(stretch.from, stretch.to);
        if (tried.has(key) || seen.has(key)) continue;
        seen.add(key);
        const line = lines.get(key);
        if (line) {
          line.walkers += 1;
          line.grass = Math.max(line.grass, stretch.grass);
        } else {
          lines.set(key, { key, from: stretch.from, to: stretch.to, walkers: 1, grass: stretch.grass });
        }
      }
    }
    const ranked = [...lines.values()].sort(
      (a, b) => b.walkers - a.walkers || b.grass - a.grass || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    );
    let laid = false;
    const paving = pavedOnlyLattice();
    /** The paving with this street in it as well; the park is left as it was. */
    const pavedWith = (route: RouteDefinition): PavedOnlyLattice => {
      lay([...edges, { from: 'ring', to: 'ring', paved: true, route }], lifted);
      const lattice = pavedOnlyLattice();
      lay(edges, lifted);
      return lattice;
    };
    for (const line of ranked) {
      tried.add(line.key);
      // A line whose ends both lie near a street already laid is that
      // street's line walked a little differently — the street was its
      // answer, and a second one beside it would pave the same grass twice.
      const near = (p: readonly [number, number], q: readonly [number, number]): boolean =>
        Math.hypot(p[0] - q[0], p[1] - q[1]) < DESIRE_CELL;
      const answered = laidEnds.some(
        ([a, b]) => (near(a, line.from) && near(b, line.to)) || (near(a, line.to) && near(b, line.from)),
      );
      if (answered) continue;
      const name = `desire-${edges.length}`;
      const network = PATH_GRAPH;
      // The line as walked, then nudged: both ends moved together by the
      // solver's own small moves, each end then taken to the centre line it
      // joins — so a nudge slides the junctions along their paths. Moves that
      // land on junctions already asked about are not asked again.
      const asked = new Set<string>();
      for (let step = 0; step <= NUDGE_LADDER.length && asks < MAX_LAY_ASKS; step += 1) {
        const move = step === 0 ? { dx: 0, dz: 0 } : NUDGE_LADDER[step - 1]!;
        const from = desireJunction(network, line.from[0] + move.dx, line.from[1] + move.dz);
        const to = desireJunction(network, line.to[0] + move.dx, line.to[1] + move.dz);
        const junctions = `${from[0].toFixed(3)},${from[1].toFixed(3)}|${to[0].toFixed(3)},${to[1].toFixed(3)}`;
        if (asked.has(junctions)) continue;
        asked.add(junctions);
        asks += 1;
        const edge = layDesireStreet(network, from, to, name, (route) => {
          if (wayIsPavedAlready(paving, route, network.nodes, () => pavedWith(route))) {
            paved += 1;
            return false;
          }
          const under = streetUnderASolid(view.physics, route);
          if (under) underSolids.push(under);
          return under === null;
        });
        if (!edge) {
          refused += 1;
          continue;
        }
        edges.push(edge);
        laidEnds.push([from, to]);
        lay(edges, lifted);
        streets.push(
          `${name} for ${line.walkers} walk(s) over ${line.grass.toFixed(1)} m of grass, ` +
            `(${from[0].toFixed(1)}, ${from[1].toFixed(1)}) -> (${to[0].toFixed(1)}, ${to[1].toFixed(1)})` +
            `${step > 0 ? `, nudged ${NUDGE_LADDER[step - 1]!.distance} m` : ''}`,
        );
        laid = true;
        break;
      }
      if (laid) break;
    }
    if (!laid) break;
    grid = playerGrid(view);
    now = census();
  }
  nodeProcess?.stderr?.write(
    `desire-paths: ${(before * 100).toFixed(1)}% -> ${(now.share * 100).toFixed(1)}% of ${now.population.length} routes ` +
      `mostly paved (aim ${(aim * 100).toFixed(0)}%, bar ${(PAVED_SHARE * 100).toFixed(0)}%), ` +
      `${edges.length} street(s), ${refused} refused (${paved} beside paving that goes there already, ${underSolids.length} under a solid` +
      `${underSolids.length ? `: ${[...new Set(underSolids)].join(', ')}` : ''}), ${asks} asked` +
      (now.share < aim ? ' — SHORT OF THE AIM: the measure decides' : '') +
      '\n',
  );
  for (const street of streets) nodeProcess?.stderr?.write(`desire-paths:   ${street}\n`);
  // Asked again with the streets down: one of them may have made another needless.
  const all = [...edges];
  lifted = needlessPaths((names) => {
    edges.splice(0, edges.length, ...all.filter((edge) => !names.includes(edge.route.name)));
    lay(edges, [...lifted, ...names]);
  }).concat(lifted);
  const { fills, kept, slits } = lawnScraps((x, z) => solidOver(view.physics, x, z) !== null);
  layDesireStreets(edges, fills, lifted);
  view.relay();
  nodeProcess?.stderr?.write(
    `desire-paths: ${lifted.length} needless path(s) lifted (${lifted.join(', ') || 'none'}); ${fills.length} disc(s) laid over scraps of lawn (${fills.map((d) => `${d.radius.toFixed(2)} m at ${d.x.toFixed(1)}, ${d.z.toFixed(1)}`).join('; ')}), ` +
      `${slits} slit(s) between paths left; the smallest lawn left is ${kept.toFixed(2)} m wide\n`,
  );
  return recordBuilt('desirePaths', { edges, lattice: latticeStateSnapshot(), fills, lifted });
}
