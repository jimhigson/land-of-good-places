import type { Player, RideExit } from '../../entities/Player';
import { Lift, type LiftStep } from '../lift/Lift';
import { smoothstep01 } from '../lift/phases';
import { CASTLE_FLOORS, floorX, floorZ, type CastleFloor } from './floors';
import {
  LIFT_CAR_X,
  LIFT_DOOR_MAX_Z,
  LIFT_DOOR_MIN_Z,
  LIFT_DOOR_Z,
  LIFT_LOBBY_REACH,
  LIFT_OUT_YAW,
  LIFT_STAND_X,
  LIFT_VIA_X,
} from './layout';
import type { IconName } from '../../core/icons';

/**
 * Riding the lift.
 *
 * The family's ruling (GAME_DESIGN.md, "Riding the lift", 27 July 2026):
 *
 * > Walk near it and a call button appears, styled like a real elevator control
 * > panel. Press it and the lift comes quickly — never make a child wait. The
 * > character gets on automatically. The panel then shows all the floors: press
 * > one and you go straight there.
 *
 * So this file is the whole of that sequence. Nothing here asks the child to
 * walk into a moving car, line herself up, or catch anything.
 *
 * ## It is a **portal** now, and the seam held
 *
 * ARCHITECTURE-DECISIONS **Decision 3** ruled that castle floors become
 * separate spaces and that the lift survives, re-conceived as the castle's one
 * any-floor portal: press floor N, the iris closes, the doors open in floor N's
 * own alcove, and **no car ever travels anywhere**. That has now happened
 * (#377/#380). `GlassLift` — the car, the shaft, the dwell timers, its duty as
 * a moving floor and its shaft collision — is deleted outright. "The lift
 * comes quickly, never make a child wait" is satisfied trivially, because there
 * is nothing real left to wait for.
 *
 * **The prediction in the paragraph this replaces was the point of writing it.**
 * Decision 3 named the two methods the panel had to be built against so it
 * would survive the split — {@link LiftControl.floors} and
 * {@link LiftControl.go} — and `ui/LiftPanel.ts` was written to exactly those.
 * The implementation underneath has now been replaced wholesale and **the panel
 * is untouched, not one line**. `HotelLift` proved the same seam from the other
 * side months earlier: it is a portal lift already, and it satisfies this
 * interface without knowing the castle exists.
 *
 * `panelState()` and `call()` were flagged as *expected to go* once nothing had
 * to travel. They have not, and that is a deliberate reversal: a lift you press
 * a button for and then watch the doors open is better theatre than one that
 * teleports you the instant you stand near it, and the hotel's lift keeps them
 * for the same reason. What they no longer do is fetch a car.
 */

/** One floor, as the control panel needs to show it. */
export interface FloorInfo {
  /** Deck index: 0 is the ground floor, {@link TOP_DECK} is the roof. */
  readonly index: number;
  /** "Ground floor", "Floor 2", "The roof". */
  readonly name: string;
  /** What the round button says: lift panels use letters and numbers. */
  readonly glyph: string;
  /** Or a drawing, where a child cannot yet read the number (the castle's floors). */
  readonly icon?: IconName;
  /** True for the floor the rider is standing at right now. */
  readonly here: boolean;
  /** False while the lift is busy — a button that is about to be ignored. */
  readonly reachable: boolean;
}

/**
 * The two-method seam from Decision 3. Everything `ui/LiftPanel.ts` is allowed
 * to know about how floors actually work.
 */
export interface LiftControl {
  /** Every floor the lift serves, **top first** — the order a panel reads in. */
  floors(): readonly FloorInfo[];
  /** Take the rider straight to floor `n`. Ignored if the lift is busy. */
  go(n: number): void;
}

/** What the panel should be showing. */
export type LiftPanelMode =
  /** Waiting at the doors: one big call button. */
  | 'call'
  /** Called, and on its way. */
  | 'coming'
  /** In the car: the list of floors. */
  | 'floors'
  /** In the car and moving: the list, with the destination lit. */
  | 'going';

export interface LiftPanelState {
  readonly mode: LiftPanelMode;
  /** The little floor readout above the buttons. */
  readonly indicator: string;
  /**
   * True on the frames the doors are opening **at the floor she asked for**.
   *
   * The panel dings on the false→true edge of this, which is the one moment a
   * lift makes a noise that means something. It cannot be derived from
   * {@link mode}: arriving and travelling are both `'going'` as far as the
   * panel's *face* is concerned — the buttons look identical — and the whole
   * point of a mode is what to draw. So the arrival is its own fact.
   *
   * Optional because `LiftRide` (the castle's real car) does not report it
   * yet; `exactOptionalPropertyTypes` means it must be **omitted** rather than
   * set to `undefined`, so an implementation that has nothing to say simply
   * does not mention it.
   */
  readonly arrived?: boolean;
}

/** {@link LiftControl}, plus the bits that are only true of today's real car. */
export interface LiftPanelSource extends LiftControl {
  /** What to show, or `null` when the panel should not be on screen at all. */
  panelState(): LiftPanelState | null;
  /** "Come here, please." Fetches the car to the floor she is waiting on. */
  call(): void;
}

/** What `LiftRide` needs from the rest of the castle. */
export interface LiftRideDeps {
  /** The floor the player is on, or null when she is not in the castle. */
  currentFloor(): CastleFloor | null;
  /**
   * **The portal.** Teleport the player to `floor`'s lift alcove behind a
   * closed iris, rebinding the play bounds and swapping which floor is
   * visible. `Building` owns all of that; this file only asks. `arrived` is
   * called there, behind the iris, once she is on `floor` — and not at all if
   * the lift has let her go by then.
   */
  travelTo(floor: CastleFloor, arrived: () => void): void;
  /** Stops any tap-to-move walk in progress before the character boards. */
  cancelWalk(): void;
  player(): Player | null;
  /**
   * How far to one side of the middle of the doorway she stands, in the car
   * and stepping out, metres along the wall. With two playing each child has
   * a lift of her own through the one doorway: this keeps the two of them out
   * of the same spot. Left out, the middle.
   */
  aside?(): number;
}

/**
 * Seconds the indicator spends counting between floors.
 *
 * Three floors rather than the hotel's fifty, so this is shorter than
 * `HotelLift`'s 2.2 s: there is no fiction of great height to sell here, and a
 * child pressing "the great hall" should arrive in the great hall.
 */
const TRAVEL_SECONDS = 1.2;

/**
 * **The castle's lift**: everything a lift is — phases, call, boarding,
 * holding, letting go — is `lift/Lift.ts`'s, shared with the hotel's and the
 * rides'. This is only what is the castle's: its floors, its lift lobby, the
 * step through its east-wall doorway, and the portal between floors.
 */
export class LiftRide extends Lift<CastleFloor> {
  private readonly castle: LiftRideDeps;

  constructor(deps: LiftRideDeps) {
    super('the castle lift', CASTLE_FLOORS, deps);
    this.castle = deps;
  }

  /** Where along the wall she goes through the doorway and stands: its middle, or her own side of it ({@link LiftRideDeps.aside}). */
  private get doorZ(): number {
    return LIFT_DOOR_Z + (this.castle.aside?.() ?? 0);
  }

  // ------------------------------------------------ what the alcove shows

  /**
   * Whose doors and dial are the live ones right now.
   *
   * While travelling this is the floor she is **going to**, because that is the
   * alcove she is about to be standing in: the portal has not fired yet, but
   * the doors that matter are the ones that will open.
   */
  activeFloor(): CastleFloor | null {
    if (this.phase === 'going') return this.to;
    return this.castle.currentFloor();
  }

  /**
   * Where the needle should point, as a floor index — a *fraction* of one
   * mid-ride, so the dial sweeps between floors rather than snapping, which is
   * the thing that makes a pointer better than a number.
   */
  indicatedFloor(): number {
    if (this.phase === 'going') {
      const t = smoothstep01(this.phaseT / TRAVEL_SECONDS);
      return this.from.index + (this.to.index - this.from.index) * t;
    }
    return this.castle.currentFloor()?.index ?? 0;
  }

  // ------------------------------------------------------ the castle's own

  /** The castle's floors are drawings: a child cannot yet read the numbers. */
  protected override buttonFace(floor: CastleFloor): Pick<FloorInfo, 'glyph' | 'icon'> {
    return { glyph: '', icon: floor.glyph };
  }

  protected override here(): CastleFloor | null {
    return this.castle.currentFloor();
  }

  /**
   * Is she in the lift lobby?
   *
   * The same patch of floor on every floor, in that floor's own local metres —
   * a lift alcove that wandered from floor to floor would read as broken.
   */
  protected override atDoors(player: Player, floor: CastleFloor): boolean {
    const localX = player.position.x - floor.originX;
    const localZ = player.position.z - floor.originZ;
    if (localX > LIFT_STAND_X + LIFT_LOBBY_REACH) return false;
    if (localZ < LIFT_DOOR_MIN_Z - 1.2 || localZ > LIFT_DOOR_MAX_Z + 1.2) return false;
    return true;
  }

  protected override travelSeconds(): number {
    return TRAVEL_SECONDS;
  }

  /**
   * Boarding starts from wherever she actually stopped walking — she is
   * standing in the lobby and the glide draws her in, bent through the
   * doorway so it does not clip the jamb: the lobby she can wait in is wider
   * than the hole in the wall. Every floor's walking surface is at the same
   * height since the split, so the step never rises or falls.
   */
  protected override boarding(player: Player, floor: CastleFloor): LiftStep {
    const y = player.position.y;
    return {
      from: { x: player.position.x, y, z: player.position.z },
      via: { x: floorX(floor, LIFT_VIA_X), z: floorZ(floor, this.doorZ) },
      to: { x: floorX(floor, LIFT_CAR_X), y, z: floorZ(floor, this.doorZ) },
      facing: LIFT_OUT_YAW,
    };
  }

  /**
   * Stepping out into the room, on the floor she pressed for. **Every point
   * comes from `floor`, not from where she was**: read from her position, the
   * glide once interpolated from the old floor's alcove to the new one's —
   * three hundred metres across open nothing (it is called behind the iris
   * now, `travelTo`'s `arrived`, where she has just been posed in the new
   * alcove).
   */
  protected override alighting(player: Player, floor: CastleFloor): LiftStep {
    const y = player.position.y;
    return {
      from: { x: floorX(floor, LIFT_CAR_X), y, z: floorZ(floor, this.doorZ) },
      via: { x: floorX(floor, LIFT_VIA_X), z: floorZ(floor, this.doorZ) },
      to: { x: floorX(floor, LIFT_STAND_X), y, z: floorZ(floor, this.doorZ) },
      facing: LIFT_OUT_YAW,
    };
  }

  /**
   * The portal fires: iris, teleport, new play bounds, the destination floor
   * made visible — `Building` owns all of that. Alighting begins on the far
   * side of it, at the iris's midpoint: begun earlier, the new floor (and, for
   * the roof garden, the sun's whole rig) was drawn and linked in frames she
   * could see — 8 + 8 links, a 37–404 ms frame (measured on the shipped
   * build). She waits in the car meanwhile.
   */
  protected override arrive(to: CastleFloor, arrived: () => void): void {
    this.castle.travelTo(to, arrived);
  }

  /** Out into the lift lobby of the floor she is on, facing out. */
  protected override letOut(player: Player): RideExit {
    const floor = this.castle.currentFloor();
    const { x, y, z } = player.position;
    return floor ? { x: floorX(floor, LIFT_STAND_X), y, z: floorZ(floor, this.doorZ), facing: LIFT_OUT_YAW } : { x, y, z };
  }
}

/**
 * Matches `Game.ts`'s and `ParkMap`'s, so the game agrees with itself about
 * what a floor is called — and all three now read the **one** table in
 * `floors.ts` rather than each carrying their own `deck <= 0 ? …` ladder.
 */
export function floorName(deck: number): string {
  return CASTLE_FLOORS[clampFloor(deck)]?.name ?? 'The mall';
}

function clampFloor(index: number): number {
  return Math.max(0, Math.min(CASTLE_FLOORS.length - 1, Math.round(index)));
}
