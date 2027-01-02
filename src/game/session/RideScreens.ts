import type { PerspectiveCamera } from 'three';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Actor } from '../../world/players';
import { aboard, type Boarding } from '../../world/rides/aboard';
import type { RideKind } from '../../selfie/rideSeat';
import type { PlayerSession } from './PlayerSession';

/** Every child's session, player one first: asked each frame. */
type Sessions = () => readonly PlayerSession[];

/** Which `Actor` of the park's list child `index` is. */
type ActorAt = (index: number) => Actor | null;

/** One child's camera claim, changed in place as her ride cuts from camera to camera. */
interface RideClaim {
  camera: PerspectiveCamera;
  vehicle: object;
  /** The one picture of everybody aboard the same vehicle: the ride's own outside view, or player one's follow camera. */
  outside: PerspectiveCamera;
}

/** One child's ride, as her screen has it now. */
interface Seat {
  /** The ride her screen shows her on: what `aboard` said when her iris last shut, or null on foot. */
  shown: Boarding | null;
  /** Her iris is closing or open over a change of ride. */
  changing: boolean;
  readonly claim: RideClaim;
  letGo: (() => void) | null;
}

/**
 * **A ride's camera on the riding child's own part of the screen**, with two
 * players (Jim, 1 Jan 2027: *"both players should be able to do everything in
 * their split"*, and *"If both are on the same ride, it is also full screen
 * and shows the external view of both of them"*; his later answer: the same
 * VEHICLE only).
 *
 * The rides say who is aboard what (`world/rides/aboard.ts`) and know
 * nothing of screens. Once a frame this reads that for each child:
 *
 * - **Player one** goes on being shown her ride by the game's own
 *   `cameraOverride`, sweeps, glides and all. This only marks it as a camera
 *   claim of hers (`ActorScreen.claimCamera`), so her ride has **her half**
 *   and not the whole screen ({@link halved}).
 * - **A child after the first**: her half's iris shuts, her picture is the
 *   ride's camera behind it (a claim), and it opens. The same way off. A cut
 *   mid-ride is the claim's camera changed in place: no iris, as for player
 *   one. Her leave button (Escape, Start, B) is the ride's own `end`.
 * - **Every child in the same vehicle**: one full-screen picture from
 *   outside ({@link shared}), through player one's follow camera, which is
 *   on her wherever her seat is. Both children are drawn in it.
 *
 * A ride's camera is fitted to the shape of the picture it is drawn in.
 *
 * **With one player none of this runs**: {@link update} returns at its first
 * line, {@link halved} is false and {@link shared} is null.
 */
export class RideScreens implements GameSystem {
  readonly name = 'rideScreens';
  private readonly sessions: Sessions;
  private readonly actorAt: ActorAt;
  /** Player one's own ride camera, as the game has it (`cameraOverride`), asked each frame. */
  private readonly firstView: () => PerspectiveCamera | null;
  /** The shape of child `index`'s own picture, width over height. */
  private readonly shapeOf: (index: number) => number;
  /** The shape of the whole screen. */
  private readonly wholeShape: () => number;
  private readonly seats: Seat[] = [];
  /** Player one's camera is a ride's, or the way into or out of one: from her boarding until her follow camera has her picture again. */
  private firstRiding = false;
  private together: PerspectiveCamera | null = null;

  constructor(sessions: Sessions, actorAt: ActorAt, firstView: () => PerspectiveCamera | null, shapeOf: (index: number) => number, wholeShape: () => number) {
    this.sessions = sessions;
    this.actorAt = actorAt;
    this.firstView = firstView;
    this.shapeOf = shapeOf;
    this.wholeShape = wholeShape;
  }

  /**
   * Whether player one's own camera leaves the other child her half: it is a
   * ride's. Anything else that has her camera (a stall's close view, a story)
   * has the whole screen as before.
   */
  get halved(): boolean {
    return this.firstRiding;
  }

  /** The one picture of every child aboard the same vehicle, from outside; null while each has her own. */
  get shared(): PerspectiveCamera | null {
    return this.together;
  }

  /**
   * **Player one, sat in a vehicle the other child's ride is running**: what
   * her leave button ends (`Game.endableRide`), or null. The rides `Game`
   * shows her itself it asks by name.
   */
  get guest(): { endRide(): void } | null {
    const actor = this.actorAt(0);
    const now = actor ? aboard.of(actor) : null;
    if (!now?.passenger) return null;
    this.leaving.endRide = now.end;
    return this.leaving;
  }

  /** …and what a selfie from that seat is of, or null (`Game.selfieRide`): once her picture is the ride's. */
  get guestSeat(): { readonly kind: RideKind } | null {
    const session = this.sessions()[0];
    if (!this.guest || !session || this.seats[0]?.letGo === null) return null;
    const kind = seatKind(session);
    return kind && { kind };
  }

  private readonly leaving: { endRide(): void } = { endRide: () => {} };

  /** Whether `session`'s child is on a ride, as far as her screen knows. */
  riding(index: number): boolean {
    return (this.seats[index]?.shown ?? null) !== null;
  }

  update(_context: FrameContext): void {
    const all = this.sessions();
    if (all.length < 2) return;
    const follow = all[0]!.camera.camera;
    let vehicle: object | null = null;
    let same = true;
    // The ride's own outside view of everybody aboard, where it has one; else player one's follow camera.
    let outside = follow;
    for (let i = 0; i < all.length; i += 1) {
      const session = all[i]!;
      const actor = this.actorAt(i);
      const now = actor ? aboard.of(actor) : null;
      const seat = (this.seats[i] ??= { shown: null, changing: false, claim: { camera: follow, vehicle: this, outside: follow }, letGo: null });
      if (i === 0) this.showFirst(session, seat, now);
      else this.showOther(session, seat, now);
      const shown = seat.letGo ? seat.shown : null;
      if (!shown) same = false;
      else if (vehicle === null) vehicle = shown.vehicle;
      else if (vehicle !== shown.vehicle) same = false;
      if (shown?.outside && outside === follow) outside = shown.outside;
    }
    if (!same) outside = follow;
    this.together = same ? outside : null;
    // One of them is taking a photo from her seat: the two have a half each while it lasts, and the other's is the same view from outside.
    const photo = same && all.some((session, i) => session.screen.claim !== this.seats[i]!.claim);
    for (let i = 0; i < all.length; i += 1) {
      const seat = this.seats[i]!;
      seat.claim.outside = outside;
      if (!seat.shown || !seat.letGo) continue;
      const session = all[i]!;
      if (photo && i > 0) seat.claim.camera = outside === follow ? session.camera.camera : outside;
      const shape = same && !photo ? this.wholeShape() : this.shapeOf(i);
      // In the one picture from outside everybody aboard is drawn; through her own eyes she is not.
      // Nor is she hidden from a photo of her taken from her seat: its claim stands over the ride's.
      if (same || session.screen.claim !== seat.claim) session.player.group.visible = true;
      else if (i > 0 || seat.claim.camera === seat.shown.camera) session.player.group.visible = seat.shown.showsHer;
      if (seat.claim.camera !== session.camera.camera) fit(seat.claim.camera, shape, follow, seat.shown);
      else if (same && outside !== follow) fit(outside, shape, follow, seat.shown);
    }
  }

  /** Player one: the game shows her the ride; her claim says it is a ride, and which vehicle. */
  private showFirst(session: PlayerSession, seat: Seat, now: Boarding | null): void {
    const own = this.firstView();
    if (now) this.firstRiding = true;
    else if (own === null) this.firstRiding = false;
    seat.shown = now;
    if (!this.firstRiding) {
      seat.letGo?.();
      seat.letGo = null;
      return;
    }
    // In a seat of the other child's vehicle: the ride's view from outside, where it has one.
    seat.claim.camera = own ?? (now?.passenger ? now.camera : null) ?? session.camera.camera;
    // Off it and on the way back to her own camera: no vehicle is hers any more.
    seat.claim.vehicle = now?.vehicle ?? seat;
    seat.letGo ??= session.screen.claimCamera(seat.claim);
  }

  /** A child after the first: her own half's iris round each change of ride, and her leave button. */
  private showOther(session: PlayerSession, seat: Seat, now: Boarding | null): void {
    if (seat.shown !== now && !seat.changing) {
      seat.changing = true;
      session.tapNavigator.cancel();
      session.screen.wipe(() => {
        const actor = this.actorAt(session.index);
        const then = actor ? aboard.of(actor) : null;
        seat.shown = then;
        seat.changing = false;
        seat.letGo?.();
        seat.letGo = null;
        if (then) {
          this.aim(session, seat, then);
          seat.letGo = session.screen.claimCamera(seat.claim);
        } else {
          session.player.group.visible = true;
          session.camera.snapToPlayer(session.player.position);
        }
      });
    }
    const shown = seat.shown;
    if (!shown || !seat.letGo) return;
    // A cut mid-ride: the same claim, through the ride's next camera.
    this.aim(session, seat, shown);
    // "Let me off": her own Escape, Start or B. The frame's is player one's.
    if (now === shown && (session.input.justPressed('menu') || session.input.justPressed('cancel'))) shown.end();
  }

  private aim(session: PlayerSession, seat: Seat, shown: Boarding): void {
    seat.claim.camera = shown.camera ?? session.camera.camera;
    seat.claim.vehicle = shown.vehicle;
  }
}

/** What holds her, by the ride's own word for it, as the selfie names the moving rides. */
const SEATS: Readonly<Record<string, RideKind>> = {
  'the coaster': 'skyride',
  'the train': 'train',
  'a big ride': 'big',
  'the hot air balloon': 'balloon',
  'a parachute': 'parachute',
  'a slide': 'slide',
  'the log flume’s fall': 'slide',
  'the tortoise': 'tortoise',
  'the Rail Race': 'race',
};

/** Which ride has `session`'s child, for a selfie from her seat; null on her feet, and on one that is not for selfies. */
export function seatKind(session: PlayerSession): RideKind | null {
  return SEATS[session.player.rideHolder?.holding ?? ''] ?? null;
}

/** Fits a ride's camera to the shape of the picture it is drawn in. Never a follow camera: its own view fits it. */
function fit(camera: PerspectiveCamera, shape: number, follow: PerspectiveCamera, ride: Boarding): void {
  if (camera === follow || !(shape > 0) || Math.abs(camera.aspect - shape) < 1e-3) return;
  if (ride.fit && (ride.camera === camera || ride.outside === camera)) return ride.fit(shape);
  camera.aspect = shape;
  camera.updateProjectionMatrix();
}
