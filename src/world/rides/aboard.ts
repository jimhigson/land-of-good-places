import type { PerspectiveCamera } from 'three';
import type { RideCamera } from '../../core/RideCamera';
import type { Player } from '../../entities/Player';
import { ParkPlayers, type Actor } from '../players';

/**
 * **One child on one ride, as her screen needs to know it**: what her picture
 * is drawn through, which vehicle she is in, and how she asks to be let off.
 *
 * The ride owns it and changes it as the ride goes (a cut to another camera
 * is `camera = next`); whoever draws her picture reads it every frame
 * (`game/session/RideScreens.ts`). The ride never touches a screen.
 */
export interface Boarding {
  /**
   * What her picture is drawn through now, or null while her own follow
   * camera has it (getting in, a ride watched from outside).
   */
  camera: PerspectiveCamera | null;
  /**
   * The vehicle itself: **the same object for every child aboard the same
   * one** (this train, this car of the wheel, this basket). Jim, 1 Jan 2027:
   * both in the same vehicle is one full-screen outside view of both; in
   * different ones each keeps her half.
   */
  vehicle: object;
  /** Whether her own body is drawn through {@link camera}: not when the eye is in her head. */
  showsHer: boolean;
  /** "Let me off", at any time: her leave button (Escape, Start, B). The ride puts her down somewhere she can walk from. */
  end(): void;
  /**
   * The ride's own way to fit {@link camera} and {@link outside} to a picture
   * of this shape (width over height): a tall half opens its lens wider, as a
   * tall phone does, and where a rig stands may follow from it too. Without it
   * the camera's aspect alone is set.
   */
  fit?(shape: number): void;
  /**
   * The ride's own view of **everybody aboard {@link vehicle}, from outside**,
   * for the one picture two children in it share. Without one, player one's
   * follow camera is that picture.
   */
  outside?: PerspectiveCamera | undefined;
  /** She is in a seat of a vehicle another child's ride is running (`passenger.ts`): the game is not showing her this ride itself. */
  passenger?: true;
}

/**
 * **Who is on a ride, for every child in the park**: the one list the screen
 * asks. A ride says {@link board} when it takes a child and {@link leave}
 * when it puts her down; it needs nothing of the game to do either.
 *
 * Kept against the child's `Actor`, which is the same object for as long as
 * she plays.
 */
class RidesAboard {
  private readonly rides = new WeakMap<Actor, Boarding>();

  board(by: Actor, boarding: Boarding): Boarding {
    this.rides.set(by, boarding);
    return boarding;
  }

  /** She is off. With `boarding` given, only if that is still the ride she is on. */
  leave(by: Actor, boarding?: Boarding): void {
    if (boarding && this.rides.get(by) !== boarding) return;
    this.rides.delete(by);
  }

  of(by: Actor): Boarding | null {
    return this.rides.get(by) ?? null;
  }
}

export const aboard = new RidesAboard();

/**
 * **The park's list of players for a ride**, whichever way it was told who is
 * playing: `attachPlayers(players)` by the park, or `attachPlayer(player)`
 * alone by a check that stands one child in front of one ride. A ride keeps
 * one of these and asks it, so it has no `player` field of its own.
 */
export class Riders {
  private list: ParkPlayers | null = null;
  /** Made for a ride that was given one player and no list. */
  private own: ParkPlayers | null = null;

  /** `attachPlayers`: the park's own list. */
  attach(players: ParkPlayers): void {
    this.list = players;
  }

  /** `attachPlayer`: player one. Only matters where no list was given. */
  attachFirst(player: Player): void {
    if (this.list) return;
    (this.own ??= new ParkPlayers()).setFirst(player);
  }

  get players(): ParkPlayers | null {
    return this.list ?? this.own;
  }

  /** Every child, player one first; nobody in a park with no player. */
  get all(): readonly Actor[] {
    return this.players?.all ?? NOBODY;
  }

  /** Player one, or null in a park with no player. */
  get first(): Actor | null {
    const players = this.players;
    return players?.any ? players.first : null;
  }

  /** `by`, or player one where nobody was named; null in a park with no player. */
  or(by: Actor | undefined | null): Actor | null {
    return by ?? this.first;
  }

  /** Whether more than one child is playing. */
  get shared(): boolean {
    return this.players?.shared ?? false;
  }
}

const NOBODY: readonly Actor[] = [];

/**
 * A first-person ride view looks round with **its rider's own controls**
 * when two are playing: the other child's keys must not turn her head. With
 * one player it reads everything it always read.
 */
export function lookWith(view: RideCamera | null, by: Actor, shared: boolean): void {
  if (!view) return;
  view.steeredBy = shared ? by.controls : null;
  // The mouse is always player one's.
  view.mouse = !shared || by.index === 0;
}
