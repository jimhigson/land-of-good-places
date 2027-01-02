import type { Actor } from './Actor';

/**
 * **"Somebody is using this": the one owner** (`World.busy`). A seat, a
 * cabinet, a fishing rod, a till: first come, first served (Jim, 1 Jan 2027),
 * and the other child's chip is absent, or says so (`takenChip` in
 * `interact.ts`).
 *
 * A thing is named by any string its owner chooses (`arcade:cabinet:3`,
 * `tortoise`). Nothing is held that was not taken: with one player every
 * question here answers "free".
 *
 * ```ts
 * actions: (by) => (busy.takenByOther(SEAT, players.or(by)) ? [] : pressAction('Sit', (by) => this.sit(players.or(by)))),
 * ...
 * sit(by: Actor) { if (!this.busy.take(SEAT, by)) return; ... }
 * stand(by: Actor) { this.busy.free(SEAT, by); ... }
 * ```
 */
export class Busy {
  private readonly holders = new Map<string, Actor>();

  /** `by` has `thing` from now on. False, and nothing changes, if another child has it. True if she already had it. */
  take(thing: string, by: Actor): boolean {
    const holder = this.holders.get(thing);
    if (holder && holder !== by) return false;
    this.holders.set(thing, by);
    return true;
  }

  /** `by` has finished with `thing`. Nothing, if it is not hers. Without `by`, whoever had it has finished. */
  free(thing: string, by?: Actor): void {
    if (by === undefined || this.holders.get(thing) === by) this.holders.delete(thing);
  }

  /** Everything `by` had is free: she has been taken away by something else (put down beside the other child, her game ended). */
  freeAll(by: Actor): void {
    for (const [thing, holder] of this.holders) if (holder === by) this.holders.delete(thing);
  }

  /** Who has `thing`, or null. */
  holder(thing: string): Actor | null {
    return this.holders.get(thing) ?? null;
  }

  /** Whether a child other than `by` has `thing`: what a zone asks before it offers it to her. */
  takenByOther(thing: string, by: Actor): boolean {
    const holder = this.holders.get(thing);
    return holder !== undefined && holder !== by;
  }
}
