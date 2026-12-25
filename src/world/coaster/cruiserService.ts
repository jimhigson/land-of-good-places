/**
 * **The Sky Cruiser, as the crowd sees it** — the one thing a child's
 * `CruiserTrip` asks, so `entities/npc` never imports the ride itself. The
 * same shape as the railway's `train/service.ts`.
 *
 * Jim, 17 Dec 2026: *"NPCs should climb the stairs to get on the ride."* A
 * child walks herself to the foot of the station's stairs, holding a ticket;
 * from there the ride walks her up them, stands her on the deck to wait, hops
 * her into the next car with a free seat, takes her round, hops her out and
 * walks her back down (`cruiserRiders.ts`). At the foot it hands her back,
 * and {@link CruiserService.finished} says so.
 */
export interface CruiserService {
  /** The foot of the stairs, world metres: where she walks to, and where she is handed back. */
  readonly foot: { readonly x: number; readonly z: number };
  /** …and where a child in a wheelchair does instead: beside the bottom door of the entry platform's lift. She never takes the stairs. */
  readonly liftFoot: { readonly x: number; readonly z: number };
  /** A turn on the ride, or null if the deck has no room for one more to wait. */
  join(): number | null;
  /** True once the ride has walked her back down to the foot — or never had her, and has forgotten the ticket. */
  finished(ticket: number): boolean;
  /** Gives the ticket back: she gave up before reaching the foot, or gave up waiting. */
  leave(ticket: number): void;
}

/**
 * Structural, so the ride can read it off any driver without importing the
 * crowd: the ticket of a child standing at the foot, ready to be taken up, and
 * still held for as long as the ride has her.
 */
export interface CruiserPassenger {
  readonly cruiserTicket: number | null;
}

/**
 * Structural, as {@link CruiserPassenger} is: a child the ride may put straight
 * onto a train — Jim, 19 Dec 2026: *"If nobody waiting, on the player riding,
 * summon a few NPCs instantly to move onto it."* With nobody waiting on the
 * deck when she boards, the nearest few children free to go are seated in her
 * train at once (`cruiserRiders.ts`), each holding a ticket as though she had
 * walked up the stairs herself, and handed back at the foot of the exit stairs.
 */
export interface CruiserBoarder {
  /** Onto the ride now, with this ticket: true if she is going, false if she is busy with something else. */
  boardCruiser(ticket: number): boolean;
}

let current: CruiserService | null = null;

/** Set by the Sky Cruiser while it has a station to board from; null otherwise. */
export function setCruiserService(service: CruiserService | null): void {
  current = service;
}

export function cruiserService(): CruiserService | null {
  return current;
}
