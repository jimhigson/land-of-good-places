/**
 * **Does a drawn path step aside for nothing?** Asked of the built park by
 * `noPathStepsAsideForNothing` (`test/procgen/invariants.ts`). What the measure
 * stands on is passed in ({@link PavingGround}).
 */
import { PATH_KERB_OVERHANG, PLAYER_RADIUS } from '../core/constants';

/** One drawn ribbon: its centre line sampled off the real curve every ~0.5 m, its half-width, and whether it is the ring. */
export interface DrawnEdge {
  readonly name: string;
  readonly backbone: boolean;
  readonly halfWidth: number;
  readonly points: readonly (readonly [number, number])[];
}

export type GroundPoint = readonly [number, number];

/** What the measures stand on — the park as built, or the park as planned. */
export interface PavingGround {
  /** The plaza the street lattice is anchored through. */
  readonly plaza: { readonly x: number; readonly z: number };
  /** Every plot's axis-aligned footprint box. */
  readonly plots: readonly { readonly x: number; readonly z: number; readonly halfX: number; readonly halfZ: number }[];
  /** Signed distance to the park boundary's edge (positive inside). */
  distanceToEdge(x: number, z: number): number;
  /** Distance from (x, z) to the railway's centre line. */
  railDistance(x: number, z: number): number;
  /** True over a railway bridge's own footprint. */
  onBridge(x: number, z: number): boolean;
  /** True within `pad` of a railway bridge's stone — a street line there would hang off the ramp. */
  nearBridgeStone(x: number, z: number, pad: number): boolean;
  /** The Rail Race finish arches' feet. */
  readonly archFeet: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
}

// The margins mirror what the generator itself demands of a street
// (`paths.ts`: plots at `STREET_PLOT_CLEARANCE` 2.6, the rail corridor at 4.2,
// the boundary at a fallback route's own walkable margin) — a hair under each,
// so float noise never flips a genuinely usable line to "blocked", while a line
// the generator would refuse anyway never counts as available (calling it
// available would make the violation unfixable, not stricter).
/**
 * A Rail Race arch foot blocks a street the same way it blocks the generator:
 * `paths.ts`'s `ARCH_FOOT_MARGIN` (a walkable gap plus the widest ribbon's own
 * half-width and kerb) keeps paving this far off every foot, drawn or not —
 * matched to the formula, a hair under, so a borderline-clear spot never flips
 * the wrong way.
 */
const ARCH_FOOT_REACH = PLAYER_RADIUS * 2 + 0.4 + (3.6 / 2 + 0.85) - 0.02;

/** How far a street's middle is from a plot or the park's edge at the least, metres. */
const STREET_OFF_A_PLOT = 2.55;

/** Is a street's middle too near a plot, the park's edge, the statue's circle or the railway here? */
function groundTaken(ground: PavingGround, ringRadius: number, x: number, z: number, offAPlot = STREET_OFF_A_PLOT): boolean {
  for (const plot of ground.plots) {
    const dx = Math.max(Math.abs(x - plot.x) - plot.halfX, 0);
    const dz = Math.max(Math.abs(z - plot.z) - plot.halfZ, 0);
    if (Math.hypot(dx, dz) < offAPlot) return true;
  }
  if (ground.distanceToEdge(x, z) < offAPlot) return true;
  // The statue circle's ground blocks a street exactly as the generator's own ring guard does.
  if (Math.hypot(x - ground.plaza.x, z - ground.plaza.z) < ringRadius + 0.4) return true;
  return ground.railDistance(x, z) < 4.0;
}

/** …or too near a foot of the finish arches, or a railway bridge's stone? */
function streetBlocked(ground: PavingGround, ringRadius: number, x: number, z: number, offAPlot = STREET_OFF_A_PLOT): boolean {
  return (
    groundTaken(ground, ringRadius, x, z, offAPlot) ||
    ground.archFeet.some((foot) => Math.hypot(x - foot.x, z - foot.z) < foot.radius + ARCH_FOOT_REACH) ||
    // A bridge's own stone blocks a street that does not cross on it: its paving
    // would be lifted onto the ramp where it overlaps the masonry and hang off it
    // where it does not (`noDrawnPavingStandsUpAsASheet`), so the generator keeps
    // every such street off it. Padded by the widest street's half-width and kerb
    // (the avenue's, 1.6 + 0.425) a hair under.
    ground.nearBridgeStone(x, z, 1.6 + PATH_KERB_OVERHANG - 0.02)
  );
}

/** The backbone ring's drawn radius about the plaza — the statue circle's ground. */
export function backboneRadius(
  edges: readonly DrawnEdge[],
  plaza: { readonly x: number; readonly z: number },
): number {
  const backbone = edges.find((edge) => edge.backbone);
  if (!backbone) return 0;
  let sum = 0;
  for (const [x, z] of backbone.points) sum += Math.hypot(x - plaza.x, z - plaza.z);
  return sum / backbone.points.length;
}

/** How sharp a corner is a step's, radians: a right angle, give or take what its rounding takes off it. */
const STEP_TURN = (55 * Math.PI) / 180;
/** The most path there is between a step's two corners, metres: well under a street's pitch. */
export const STEP_LEG_MOST = 7.5;
/** How far before the first corner and past the second a slanted run would start and end, metres: any will do. */
const STEP_RUN_INS = [3, 2.3, 1.2, 0.4] as const;
/** Streets this near the statue's circle stand square round it, metres past its drawn middle. */
export const SQUARE_ROUND_THE_STATUE = 11;
/** Lawn between a slanted run's kerb and a plot or the park's edge, metres: what the generator's own way round leaves. */
const SLANT_OFF_A_PLOT = 0.4;
/** The end of a path is square to its door, metres: the doormat's lead, and the corner onto it. */
const SQUARE_TO_THE_DOOR = 5;

/** A step aside in a path that a slanted run would have done for. */
export interface NeedlessStep {
  readonly edge: string;
  readonly from: GroundPoint;
  readonly to: GroundPoint;
  /** Metres of path between its corners. */
  readonly leg: number;
}

/** The corners of a drawn line: where along it each is, and how far it turns, radians, one way or the other. */
function cornersOf(points: readonly GroundPoint[], along: readonly number[]): { from: number; to: number; at: number; turn: number }[] {
  const corners: { from: number; to: number; at: number; turn: number }[] = [];
  for (let i = 1; i + 1 < points.length; i += 1) {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const [ux, uz, vx, vz] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
    const turn = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
    if (Math.abs(turn) < 0.03) continue;
    const last = corners[corners.length - 1];
    // One rounded corner is many small turns the same way.
    if (last && Math.sign(last.turn) === Math.sign(turn) && along[i]! - last.to < 1.1) {
      last.to = along[i]!;
      last.turn += turn;
    } else corners.push({ from: along[i]!, to: along[i]!, at: 0, turn });
  }
  for (const corner of corners) corner.at = (corner.from + corner.to) / 2;
  return corners.filter(({ turn }) => Math.abs(turn) >= STEP_TURN);
}

/**
 * **Every needless step in the paving**: two right-angled corners, one the
 * other way from the other, no more than {@link STEP_LEG_MOST} apart, where one
 * slanted run would have done. A path that goes aside in a flight of them reads
 * as a staircase, and each corner rounded by itself as a scallop shell (Jim,
 * 31 Dec 2026, of park 5).
 *
 * A step is called for, and not found, where every slanted run would come too
 * near a plot, the park's edge, the railway, a bridge or the finish arch
 * ({@link streetBlocked}) or leave another path that joins it here short of it;
 * over a railway bridge; round the statue's circle, where the streets stand
 * square; and at a door, which its path comes up to straight.
 */
export function needlessSteps(edges: readonly DrawnEdge[], ground: PavingGround, ringRadius: number = backboneRadius(edges, ground.plaza)): NeedlessStep[] {
  const found: NeedlessStep[] = [];
  const ends = edges.flatMap(({ name, backbone, points }) => (backbone ? [] : [points[0]!, points[points.length - 1]!].map((at) => ({ name, at }))));
  for (const { name, backbone, halfWidth, points } of edges) {
    if (backbone) continue;
    const along = [0];
    for (let i = 1; i < points.length; i += 1) along.push(along[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
    const total = along[along.length - 1]!;
    const pointAt = (d: number): GroundPoint => {
      let i = 1;
      while (i + 1 < points.length && along[i]! < d) i += 1;
      const t = Math.max(0, Math.min(1, (d - along[i - 1]!) / (along[i]! - along[i - 1]! || 1)));
      return [points[i - 1]![0] + (points[i]![0] - points[i - 1]![0]) * t, points[i - 1]![1] + (points[i]![1] - points[i - 1]![1]) * t];
    };
    const corners = cornersOf(points, along);
    for (let i = 1; i < corners.length; i += 1) {
      const [first, second] = [corners[i - 1]!, corners[i]!];
      const leg = second.at - first.at;
      if (leg > STEP_LEG_MOST || Math.sign(first.turn) === Math.sign(second.turn)) continue;
      if (second.to > total - SQUARE_TO_THE_DOOR || first.from < SQUARE_TO_THE_DOOR) continue;
      const [from, to] = [pointAt(first.at), pointAt(second.at)];
      if ([from, to].some(([x, z]) => Math.hypot(x - ground.plaza.x, z - ground.plaza.z) < ringRadius + SQUARE_ROUND_THE_STATUE) || ground.onBridge((from[0] + to[0]) / 2, (from[1] + to[1]) / 2)) continue;
      const joins = ends.flatMap(({ name: other, at }) => {
        if (other === name) return [];
        for (let d = first.from - STEP_RUN_INS[0]; d <= second.to + STEP_RUN_INS[0]; d += 0.5) {
          const [x, z] = pointAt(d);
          if (Math.hypot(x - at[0], z - at[1]) < halfWidth) return [at];
        }
        return [];
      });
      const wouldDo = STEP_RUN_INS.some((by) => {
        const [a, b] = [pointAt(first.from - by), pointAt(second.to + by)];
        const pieces = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5);
        const run = Array.from({ length: pieces + 1 }, (_, k): GroundPoint => [a[0] + ((b[0] - a[0]) * k) / pieces, a[1] + ((b[1] - a[1]) * k) / pieces]);
        // A long step's run begun close by it would be as sharp as the step.
        const sharp = (p: GroundPoint, q: GroundPoint): boolean =>
          Math.abs(Math.atan2((q[0] - p[0]) * (b[1] - a[1]) - (q[1] - p[1]) * (b[0] - a[0]), (q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]))) >= STEP_TURN;
        return (
          !sharp(pointAt(first.from - by - 0.5), a) &&
          !sharp(b, pointAt(second.to + by + 0.5)) &&
          run.every(([x, z]) => !streetBlocked(ground, ringRadius, x, z, halfWidth + PATH_KERB_OVERHANG + SLANT_OFF_A_PLOT)) &&
          joins.every((at) => run.some(([x, z]) => Math.hypot(x - at[0], z - at[1]) < halfWidth))
        );
      });
      if (wouldDo) found.push({ edge: name, from, to, leg });
    }
  }
  return found;
}

/** What is said of one. */
export const describeStep = ({ edge, from, to, leg }: NeedlessStep): string =>
  `${edge} steps aside from (${from[0].toFixed(1)}, ${from[1].toFixed(1)}) to (${to[0].toFixed(1)}, ${to[1].toFixed(1)}), ${leg.toFixed(1)} m between two right-angled corners, where a slanted run would do`;
