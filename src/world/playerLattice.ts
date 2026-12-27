import { PLAYER_PUT_DOWN } from '../entities/Player';
import type { Physics } from '../physics/Physics';
import { GARDEN_PLAY_BOUNDARY, type ParkBoundary } from './boundary';
import { NavGrid, type RouteConnector } from './NavGrid';

/**
 * What {@link playerNavGrid} needs of the world: its physics, the space she
 * is in, and the declared ways between levels, each from its one owner,
 * `World` (`physics`, `spaceBounds`, `routeConnectors`).
 */
export interface PlayerLatticeWorld {
  readonly physics: Physics;
  readonly spaceBounds: () => ParkBoundary;
  readonly routeConnectors: () => readonly RouteConnector[];
}

/**
 * **The player's own route lattice** — the one her tap-to-walk plans on and
 * her parade shares (`Game.ts`), and the one a check that means "the router
 * she walks with" must build.
 *
 * One owner because it had two: `Game.ts` built it and `check:hotel` rebuilt
 * it beside it, "with exactly the arguments `Game.ts` gives it", which is the
 * repo's most common bug waiting to happen (CLAUDE.md, "two definitions of
 * one thing").
 *
 * - her own body, from the one object the put-down rule measures her by
 *   (`PLAYER_PUT_DOWN`): her width and her height;
 * - the space she is in, followed from space to space;
 * - the declared ways between levels — the lobby's stair (Decision 11);
 * - ground the routes keep off (a closure: the railway's corridor) on the map
 *   for her, dearly (`NavGridOptions.roam`) — Jim, 19 Dec 2026: *"if they tap
 *   on the train track, their avatar should just go there."*
 *
 * Everything else — the floors, the walls, the bridges' decks, a bed or a
 * bench within a step that she walks over — is the physics world's own, as
 * `NavGrid` reads it.
 */
export function playerNavGrid(world: PlayerLatticeWorld): NavGrid {
  return new NavGrid(world.physics, PLAYER_PUT_DOWN, world.spaceBounds, world.routeConnectors, { roam: true, saved: 'herLattice' });
}

/**
 * **Her lattice ({@link playerNavGrid}), laid whole now: the boot with no
 * cat-bus ride to lay it behind.** `Game.layNavigationNow` calls this, and
 * `check:nav-warm` asks the same function.
 *
 * - She is laid the lattice of the space she is in.
 * - When that is not the garden (a save restored into the hotel, the Reptile
 *   House or the library, or a deep link into one), the garden's is laid
 *   first. Laying hers after it puts the garden's on the grid's shelf
 *   (`NavGrid.layNow`), so her first way out finds the park already laid.
 *   Without that, the park would be laid a slice a frame while she walked
 *   out, unrouted.
 */
export function layHerLatticeNow(grid: NavGrid, spaceBounds: () => ParkBoundary): void {
  if (spaceBounds() !== GARDEN_PLAY_BOUNDARY) grid.layNow(GARDEN_PLAY_BOUNDARY);
  grid.layNow();
}
