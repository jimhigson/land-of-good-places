/**
 * **Up on the castle's roof and down the ginormous slide, as the crowd sees
 * it** — the one thing a child's `RoofSlideTrip` asks, so `entities/npc`
 * never imports the castle or the slide. The same shape as the Sky Cruiser's
 * `coaster/cruiserService.ts`.
 *
 * Jim, 19 Dec 2026: *"NPCs should slide down the slide from the top of the
 * castle from time to time, and also be seen walking around the roof of the
 * castle from outside (and then sliding down)"*. A child walks herself to the
 * castle's front door, holding a ticket; from there the ride has her
 * (`roofRiders.ts`): in at the door, up to the roof, about the roof by its
 * battlements, into the top of the chute and down it as the body the physics
 * slides — the one she rides — into the balls. There it hands her back, and
 * {@link RoofSlideService.finished} says so.
 */
export interface RoofSlideService {
  /** The castle's front door, world metres: where she walks to, and where the ride takes her. */
  readonly door: { readonly x: number; readonly z: number };
  /**
   * Whether a child standing at (x, z) may set off for the roof: in front of
   * the castle and near enough its door to walk straight there, with the
   * player near enough to see the roof. Asks nothing of anybody's dice.
   */
  welcomes(x: number, z: number, playerX: number, playerZ: number): boolean;
  /** A turn on the roof, or null if the roof has all it takes ({@link MAX_ON_THE_ROOF}). */
  join(): number | null;
  /** True once the ride has handed her back — or never had her, and has forgotten the ticket. */
  finished(ticket: number): boolean;
  /** Gives the ticket back: she gave up before reaching the door, or gave up waiting. */
  leave(ticket: number): void;
  /** How far into a wave she is now, 0 to 1 — out over the battlements, at whoever is in the park below. */
  wave(ticket: number): number;
}

/**
 * Structural, so the ride can read it off any driver without importing the
 * crowd: the ticket of a child standing at the door, ready to be taken in, and
 * still held for as long as the ride has her.
 */
export interface RoofPassenger {
  readonly roofTicket: number | null;
}

/**
 * **How many of the crowd may be on the roof at once** — walking to the door
 * with a ticket, climbing, on the roof, or sliding. Two: someone is up there
 * often, and the slide never has a queue (only one of the crowd is on the
 * chute at a time, so at most one waits at its top).
 */
export const MAX_ON_THE_ROOF = 2;

/**
 * **`?roofSlide=often`** — the crowd goes up whenever it may, from further
 * off and wherever the player is, so whoever was sent to look at the roof
 * (`/spawn`, or a `/view` camera) sees somebody on it within the minute rather
 * than waiting on the dice. A URL a developer types, in the
 * spirit of `/spawn`; never on in play.
 */
export const ROOF_SLIDE_OFTEN: boolean =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('roofSlide') === 'often';

let current: RoofSlideService | null = null;

/** Set by the castle while it has a roof and a slide; null otherwise. */
export function setRoofSlideService(service: RoofSlideService | null): void {
  current = service;
}

export function roofSlideService(): RoofSlideService | null {
  return current;
}
