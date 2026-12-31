/**
 * **A spur starts on the drawn centre line of the path it branches from** —
 * the measure, one owner.
 *
 * Asked twice: by the path graph's builder of the graph it is about to return
 * (`procgen/world/planSolver.ts`, which refuses it with the stray junction as
 * the place to nudge the layout from), and by `everySpurStartsOnTheDrawnCentreLine`
 * (`test/procgen/invariants.ts`) of the built park, as the safety net that
 * should then never fire. Moved here from that invariant unchanged, 10 Dec
 * 2026: it forced 8 of 202 acceptance tries to restart a finished park
 * (seed 12 restart 0: `spur-building` starting 0.27 m off any drawn centre
 * line), every one decidable from the plan alone.
 *
 * Pure: it reads no park state, so the invariants may import it statically.
 */

/**
 * How far a branching ribbon's end may sit from the centre line of the paving
 * it joins: half the drawn centre line's ~0.5 m resampling pitch
 * (`drawnPathPolyline`), so the sampling itself can never be the gap, and well
 * under the 0.42-0.80 m by which a filleted corner used to miss the junction
 * built on it.
 */
export const JUNCTION_ON_CENTRELINE = 0.25;

/** A drawn path as the measure reads it: its ends' node ids (`'ring'` = it branches off another path) and its drawn centre line. */
export interface JoinEdge {
  readonly name: string;
  readonly from: string;
  readonly to: string;
  readonly backbone: boolean;
  readonly points: readonly (readonly [number, number])[];
}

/** A node of the path graph a spur may arrive in instead: anything within `reach` of its centre is on it (the plaza's disc). */
export interface JoinNode {
  readonly x: number;
  readonly z: number;
  /** {@link junctionReach}'s answer for it. */
  readonly reach: number;
}

/** How far into a node a junction counts as on it: the plaza is a disc of paving, every other node a point. */
export function junctionReach(node: { readonly kind: string }, plazaRadius: number): number {
  return node.kind === 'plaza' ? plazaRadius : 0;
}

/** One branching end that does not start on anything built. */
export interface StrayJoin {
  readonly edge: string;
  readonly which: 'start' | 'end';
  readonly x: number;
  readonly z: number;
  /** How far it is from the nearest other drawn centre line or node disc. */
  readonly gap: number;
}

export function pointToSegment(px: number, pz: number, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq > 1e-12 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / lengthSq)) : 0;
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
}

/**
 * Every branching end (an end named `'ring'`) of a drawn, non-backbone path
 * that stands more than {@link JUNCTION_ON_CENTRELINE} from the drawn centre
 * line of every other path and outside every node's reach — a junction at a
 * point that was never built. `judged` counts the ends asked, so a caller can
 * say when it asserted nothing.
 */
export function spursOffTheDrawnCentreLine(
  edges: readonly JoinEdge[],
  nodes: readonly JoinNode[],
): { readonly judged: number; readonly strays: StrayJoin[] } {
  const strays: StrayJoin[] = [];
  let judged = 0;
  for (const edge of edges) {
    if (edge.backbone) continue;
    const ends = [
      ['start', edge.from, edge.points[0]],
      ['end', edge.to, edge.points[edge.points.length - 1]],
    ] as const;
    for (const [which, id, point] of ends) {
      if (id !== 'ring' || !point) continue;
      judged += 1;
      let best = Infinity;
      for (const other of edges) {
        if (other.name === edge.name) continue;
        const count = other.backbone ? other.points.length : other.points.length - 1;
        for (let i = 0; i < count; i += 1) {
          const a = other.points[i]!;
          const b = other.points[(i + 1) % other.points.length]!;
          best = Math.min(best, pointToSegment(point[0], point[1], a, b));
        }
      }
      for (const node of nodes) {
        if (node.reach > 0) best = Math.min(best, Math.max(0, Math.hypot(point[0] - node.x, point[1] - node.z) - node.reach));
      }
      if (best > JUNCTION_ON_CENTRELINE) strays.push({ edge: edge.name, which, x: point[0], z: point[1], gap: best });
    }
  }
  return { judged, strays };
}

/** The complaint for one {@link StrayJoin}: the invariant's, and the plan's refusal's. */
export function describeStrayJoin(stray: StrayJoin): string {
  return (
    `${stray.edge}'s ${stray.which} at ${stray.x.toFixed(1)}, ${stray.z.toFixed(1)} is ${stray.gap.toFixed(2)} m from the centre line of ` +
    'any other drawn path — it joins at a point that was never built'
  );
}
