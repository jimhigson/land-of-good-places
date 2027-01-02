/**
 * **A building's way out into the park** — where its front door puts her when
 * she walks out of it, and which way she faces (#789).
 *
 * Jim, 2 December 2026: *"the map should work when inside a building, meaning
 * when selecting from the map the player is instantly outside the building they
 * were in (at the door) and walks to the chosen destination."*
 *
 * So the park map needs two things of whichever building she is in, and both
 * must be **the door's own**, never a second idea of where the door is:
 *
 * - {@link LeavableBuilding.wayOut} — the spot. The building's door exit
 *   teleports her to exactly this (each building's `leaveToPark` /
 *   `leaveInterior` / `standOutside` / `leaveToOutside` reads it), so the map's
 *   "you are here" marker and the spot she lands on cannot drift apart.
 * - {@link LeavableBuilding.leaveNow} — the walk-out itself, run now from
 *   anywhere inside: the building's own `SpaceManager.changeTo` with the door's
 *   own midpoint. The iris, the interior undrawn, the park's play bounds, her
 *   pets — all of it is the door's, because it *is* the door's code.
 *
 * A leaf on purpose: `World`, the four buildings and the map all import it.
 */
import type { Player } from '../entities/Player';

/** Where a door puts her on the way out — world metres, and a yaw in radians (`Player.facing`'s). */
export interface WayOut {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: number;
}

/** What the park map asks of the building she is standing in. */
export interface LeavableBuilding {
  /**
   * Where the door she would walk out of puts her, facing out into the park —
   * or `null` when the building has no door into the park at all (the Reptile
   * House on a park with no plot for it, whose door opens onto its forecourt).
   */
  wayOut(): WayOut | null;
  /**
   * **Out through that door now**, from anywhere inside, behind the door's own
   * iris; `then` runs once that iris is open again, so the first frame anyone
   * sees has her standing on this door's spot (#794 QA: run behind the iris,
   * the walk it starts had her metres down the path before she was seen).
   * False, with nothing done, when it cannot happen now (a change of space
   * already running, a ride holding her, no door into the park). `player`:
   * which child, where two play; player one when none is named.
   */
  leaveNow(then: () => void, player?: Player): boolean;
}
