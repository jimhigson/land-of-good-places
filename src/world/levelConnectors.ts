import type { RouteConnector } from './NavGrid';

/**
 * **The declared ways between walkable levels** — a stair, a ramp — as the
 * walk path along each: first point on the lower level's floor, last point on
 * the upper one's, both stood a stride clear of the connector's own flanks.
 *
 * Whatever builds a stair declares one, **derived from the same plan data the
 * stair's geometry comes from** (the lobby's is `hotel/layout.ts`'s
 * `mezzanineWalkConnectors`), so the path can never drift from the treads.
 * `NavGrid` consumes them as ordinary graph edges between the levels — see
 * ARCHITECTURE-DECISIONS.md Decision 11 for why a declared edge and not the
 * lattice: a stair channel between solid flanks is narrower than any lattice
 * pitch once the flanks are fattened by the walker's own radius, so no grid,
 * however layered, can find its way through; the plan that built the stair is
 * the one authority that knows the way.
 *
 * One registry per park, owned by `Building` and handed to whatever builds a
 * stair. Declare at build time, before the first route is asked for:
 * `NavGrid` reads the list when it lays a lattice, and a connector added later
 * is invisible until the next lay.
 */
export class LevelConnectors {
  private readonly declared: RouteConnector[] = [];

  /** Declares a walk path between two levels. */
  add(points: RouteConnector['points']): void {
    if (points.length < 2) throw new Error('a level connector needs at least two points');
    this.declared.push({ points });
  }

  /** Every declared way between levels. */
  get all(): readonly RouteConnector[] {
    return this.declared;
  }
}
