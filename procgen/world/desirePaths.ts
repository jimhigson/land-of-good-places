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
 * `OFF_PATH_COST_MULTIPLIER`). A route under {@link PAVED_FLOOR} is a route
 * the bar counts against the park; each stretch of grass it crosses — from
 * where it steps off the paving to where it steps back on — is a desire line.
 *
 * ## What is laid
 *
 * The desire line walked by the most under-floor routes first (ties: the
 * longer stretch of grass), as a street between the two points where it
 * leaves and rejoins the paving, laid by `paths.ts`'s `layDesireStreet` — the
 * connector's own router and screens, so it keeps to the street lattice, off
 * booths and buildings, off the railway and the bridges, off the rides'
 * corridors and the rainbow's feet, exactly as any optional street does. A
 * line refused is **nudged first** (`NUDGE_LADDER`, the solver's one owner of
 * a small move: both ends moved together, centimetres then decimetres), then
 * the next line is tried. After every street the routes are walked again,
 * because a street changes where everyone walks, and which pairs the paving
 * can serve at all.
 *
 * ## When, and why then
 *
 * In the solved build only, once every fixed structure has registered its
 * colliders and before the world phase decides the scenery: the routes are
 * the router's, and the router needs the physics world, which the plan phase
 * does not have. The streets are added to the plan's own path graph and the
 * garden's paths are redrawn, so the scenery the world phase plants keeps off
 * them, and the park file's path graph carries them: a hydrated park draws
 * them from the start, as if the path builder had laid them, which in every
 * sense that matters it did.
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
import { forgetDrawnNetwork } from '../../src/world/pathGraph';
import { planPart, setPathGraph } from '../../src/world/parkPlan';
import { restoreLatticeState } from '../../src/world/paths';
import { isOnPath } from '../../src/world/pathGraph';
import type { DesireView } from '../../src/world/prebuilt/solverPort';
import { layDesireStreet } from './paths';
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

/** The most lines put to the street router per park, nudges included — bounded work, counted not timed. */
const MAX_LAY_ASKS = 600;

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

export interface DesireReport {
  /** The share of the population over the floor before the step, and after. */
  readonly before: number;
  readonly after: number;
  readonly population: number;
  readonly streets: readonly string[];
  /** Lines put to the router and refused, nudges included. */
  readonly refused: number;
}

/**
 * Lay the park's desire streets (see the header). Returns what it did; prints
 * one line to stderr whatever it did, so a park that needed none says so.
 */
export function layDesirePaths(view: DesireView): DesireReport | null {
  const nodeProcess = (globalThis as { process?: { stderr?: { write: (s: string) => unknown }; env?: Record<string, string | undefined> } }).process;
  if (nodeProcess?.env?.['LGP_NO_DESIRE_PATHS'] === '1') {
    nodeProcess.stderr?.write('desire-paths: LEFT OUT (LGP_NO_DESIRE_PATHS=1) — the park keeps the paving its plan drew\n');
    return null;
  }
  // The lattice as the plan left it: the streets join it, and a later solve's
  // search may have walked the module's state elsewhere.
  restoreLatticeState(planPart('pathLattice'));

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

  const target = PAVED_SHARE + DESIRE_HEADROOM;
  let now = census();
  const before = now.share;
  const streets: string[] = [];
  const tried = new Set<string>();
  let asks = 0;
  let refused = 0;
  while (now.share < target && streets.length < MAX_DESIRE_STREETS && asks < MAX_LAY_ASKS) {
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
    for (const line of ranked) {
      tried.add(line.key);
      const name = `desire-${streets.length}`;
      // The line as walked, then nudged: both ends moved together by the
      // solver's own small moves before the line is given up for the next.
      for (let step = 0; step <= NUDGE_LADDER.length && asks < MAX_LAY_ASKS; step += 1) {
        const move = step === 0 ? { dx: 0, dz: 0 } : NUDGE_LADDER[step - 1]!;
        asks += 1;
        const edge = layDesireStreet(
          planPart('pathGraph'),
          [line.from[0] + move.dx, line.from[1] + move.dz],
          [line.to[0] + move.dx, line.to[1] + move.dz],
          name,
        );
        if (!edge) {
          refused += 1;
          continue;
        }
        const graph = planPart('pathGraph');
        setPathGraph({ ...graph, edges: [...graph.edges, edge] });
        forgetDrawnNetwork();
        view.redraw();
        streets.push(
          `${name} for ${line.walkers} walk(s) over ${line.grass.toFixed(1)} m of grass` +
            `${step > 0 ? ` (nudged ${NUDGE_LADDER[step - 1]!.distance} m)` : ''}`,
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
  const report: DesireReport = { before, after: now.share, population: now.population.length, streets, refused };
  nodeProcess?.stderr?.write(
    `desire-paths: ${(before * 100).toFixed(1)}% -> ${(now.share * 100).toFixed(1)}% of ${now.population.length} routes ` +
      `mostly paved (aim ${(target * 100).toFixed(0)}%, bar ${(PAVED_SHARE * 100).toFixed(0)}%), ` +
      `${streets.length} street(s), ${refused} refused, ${asks} asked` +
      (now.share < target ? ' — SHORT OF THE AIM: the measure decides' : '') +
      '\n',
  );
  for (const street of streets) nodeProcess?.stderr?.write(`desire-paths:   ${street}\n`);
  return report;
}
