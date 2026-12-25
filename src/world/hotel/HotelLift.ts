import type { Player, RideExit } from '../../entities/Player';
import { Lift, type LiftStep } from '../lift/Lift';
import { HOTEL_FLOORS, LIFT_CAR_X, type HotelRoom } from './layout';

/**
 * The Land Hotel's lift — the first **portal lift**, the exact shape
 * ARCHITECTURE-DECISIONS Decision 3 promises the castle: press floor N, the
 * iris closes, the doors open in floor N's own space, and *no car ever
 * travels anywhere*. It implements the same two-method seam
 * (`floors()` / `go(n)`) the castle's `LiftRide` does, so `ui/LiftPanel.ts`
 * drives it without one edited line — the panel was written against the seam
 * precisely so an implementation like this one could arrive underneath it.
 *
 * Everything a lift *is* — the phases, the call, boarding her, holding her,
 * letting her go — is `lift/Lift.ts`'s, shared with the castle's lift and the
 * rides' (Jim, 19 Dec 2026: *"re-using lift code from before"*). This file is
 * only what is the hotel's: its floors are rooms, its doors are the alcove in
 * each room's west wall, and getting from one to the next is a portal.
 *
 * The fiction is fifty storeys (Eleri's spec); the panel offers the three a
 * child can press, and while "travelling" the indicator counts storeys past
 * at a rate that makes floor 50 feel properly far away without ever making
 * her wait: the whole ride is under three seconds, and Decision 3's rule —
 * never make a child wait — is why no car exists to be waited for.
 */

/** One of the hotel's floors, as its lift serves it. */
type HotelFloor = (typeof HOTEL_FLOORS)[number];

/** What the hotel hands its lift. The lift owns phases; the hotel owns space. */
export interface HotelLiftDeps {
  /** The room the player is in, or null when not in the hotel at all. */
  currentRoom(): HotelRoom | null;
  /** Is the player standing in this room's lift alcove reach? */
  atLiftDoors(player: Player): boolean;
  /**
   * Teleport the player to `room`'s lift alcove, behind the iris; `arrived`
   * is called there, once she is in it — and not at all if the lift has let
   * her go by then.
   */
  travelTo(room: HotelRoom, arrived: () => void): void;
  cancelWalk(): void;
  player(): Player | null;
}

/** Seconds the storey counter spends ticking between floors. */
const TRAVEL_SECONDS = 2.2;

/** Facing +X: out of the west-wall alcove, into the room. */
const INTO_THE_ROOM = Math.PI / 2;

export class HotelLift extends Lift<HotelFloor> {
  private readonly hotel: HotelLiftDeps;

  constructor(deps: HotelLiftDeps) {
    super('the hotel lift', HOTEL_FLOORS, deps);
    this.hotel = deps;
  }

  // ------------------------------------------------- what the alcove shows

  /**
   * Which room's alcove the doors and dial belong to right now.
   *
   * While travelling this is the room she is **going to**, because that is the
   * alcove she is about to be standing in: the portal has not fired yet, but
   * the doors that matter are the ones that will open.
   */
  activeRoom(): HotelRoom | null {
    if (this.phase === 'going') return this.to.room;
    return this.hotel.currentRoom();
  }

  /**
   * The storey the needle should point at — the same number the indicator
   * already counts through, so the dial and the words can never disagree.
   */
  indicatedStorey(): number {
    if (this.phase === 'going') return this.tickingStorey();
    const room = this.hotel.currentRoom();
    return HOTEL_FLOORS[room?.liftFloor ?? 0]?.storey ?? 0;
  }

  /**
   * **Where this lift lets her off in `room`**, world metres: the end of the
   * step out of its alcove. The one owner — every ride gets off here, and the
   * hotel names it as a point of the room's open area (`Hotel.openArea`).
   */
  landing(room: HotelRoom): { readonly x: number; readonly z: number } {
    return { x: room.originX + LIFT_CAR_X - room.halfX + 3.4, z: room.originZ + (room.liftZ ?? 0) };
  }

  // ------------------------------------------------------- the hotel's own

  protected override here(): HotelFloor | null {
    const room = this.hotel.currentRoom();
    if (!room || room.liftFloor === null) return null;
    return HOTEL_FLOORS[room.liftFloor] ?? null;
  }

  protected override atDoors(player: Player, here: HotelFloor): boolean {
    return here.room.liftZ !== null && this.hotel.atLiftDoors(player);
  }

  protected override travelSeconds(): number {
    return TRAVEL_SECONDS;
  }

  /**
   * A short glide in from wherever she stopped, to the car spot. The alcove
   * mouth is the via point by construction — the alcove faces the room, so a
   * straight glide from anywhere in reach passes through it.
   */
  protected override boarding(player: Player, here: HotelFloor): LiftStep {
    const y = player.position.y;
    return {
      from: { x: player.position.x, y, z: player.position.z },
      to: { ...this.carSpot(here.room), y },
      facing: INTO_THE_ROOM,
    };
  }

  protected override alighting(player: Player, stop: HotelFloor): LiftStep {
    const out = this.stepOut(stop.room, player.position.y);
    return { from: { ...this.carSpot(stop.room), y: out.y }, to: out, facing: INTO_THE_ROOM };
  }

  /**
   * The portal: iris, teleport, new play bounds — the hotel owns all of that;
   * this only asks. Alighting starts when it lands, at the iris's midpoint.
   */
  protected override arrive(to: HotelFloor, arrived: () => void): void {
    this.hotel.travelTo(to.room, arrived);
  }

  /**
   * Out of the alcove into the room she is in: before the portal fires that is
   * the room she pressed the button in; after it, the floor she went to.
   */
  protected override letOut(player: Player): RideExit {
    const room = this.hotel.currentRoom();
    const { x, y, z } = player.position;
    return room ? this.stepOut(room, y) : { x, y, z };
  }

  protected override goingIndicator(): string {
    return `${this.tickingFloorName()}…`;
  }

  // ------------------------------------------------------------- internals

  private carSpot(room: HotelRoom): { readonly x: number; readonly z: number } {
    return { x: room.originX + LIFT_CAR_X - room.halfX, z: room.originZ + (room.liftZ ?? 0) };
  }

  /** The step out of `room`'s alcove, as an exit — {@link landing}, facing into the room. */
  private stepOut(room: HotelRoom, y: number): RideExit {
    const { x, z } = this.landing(room);
    return { x, y, z, facing: INTO_THE_ROOM };
  }

  /** The storey the indicator shows mid-travel — counting, like a real lift. */
  private tickingStorey(): number {
    const t = Math.min(1, this.phaseT / TRAVEL_SECONDS);
    const from = this.from.storey;
    const to = this.to.storey;
    return Math.round(from + (to - from) * (t * t * (3 - 2 * t)));
  }

  /**
   * What that storey is *called*. Storey 0 is the ground floor and says so:
   * `HOTEL_FLOORS` numbers the hotel the British way (see its doc comment), so
   * the number below Floor 1 is 0, and "Floor 0…" is not a thing a lift has
   * ever said to a six-year-old.
   */
  private tickingFloorName(): string {
    const storey = this.tickingStorey();
    return storey === 0 ? 'Ground floor' : `Floor ${storey}`;
  }
}
