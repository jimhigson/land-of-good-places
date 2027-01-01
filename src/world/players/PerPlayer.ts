import type { Actor } from './Actor';
import type { ParkPlayers } from './ParkPlayers';

/**
 * **A subsystem's state, one of it for each child**: what replaces a field
 * that was about "the player" (`private seated = false`, `private riding:
 * Car | null`). As `world/occupancy.ts` did for who is inside a building.
 *
 * ```ts
 * private readonly riders = new PerPlayer(() => ({ car: null as Car | null, since: 0 }));
 * ...
 * const rider = this.riders.of(by);          // hers, made the first time it is asked for
 * for (const actor of this.players.all) {    // everybody's, in a frame
 *   const rider = this.riders.of(actor);
 * }
 * ```
 *
 * Made the first time each child is asked about and kept for as long as she
 * plays. With one player it holds one.
 */
export class PerPlayer<T> {
  private readonly make: (actor: Actor) => T;
  /** By `Actor.index`: a child is never taken out of the park's list. */
  private readonly states: T[] = [];
  private readonly made: boolean[] = [];

  constructor(make: (actor: Actor) => T) {
    this.make = make;
  }

  /** Hers. */
  of(actor: Actor): T {
    const { index } = actor;
    if (!this.made[index]) {
      this.states[index] = this.make(actor);
      this.made[index] = true;
    }
    return this.states[index]!;
  }

  /** Hers if it has been made, else undefined: for a question that must not make one. */
  peek(actor: Actor): T | undefined {
    return this.made[actor.index] ? this.states[actor.index] : undefined;
  }

  /** Whether `test` holds for any child of `players`. */
  some(players: ParkPlayers, test: (state: T, actor: Actor) => boolean): boolean {
    for (const actor of players.all) if (test(this.of(actor), actor)) return true;
    return false;
  }
}
