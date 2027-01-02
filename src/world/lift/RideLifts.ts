import { Group, Vector3 } from 'three';
import type { Player } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import type { InteractZone } from '../interact';
import type { Actor, ParkPlayers } from '../players';
import type { LiftDeps } from './Lift';
import { RideLift, type RideLiftSite } from './RideLift';
import { LiftPlate } from '../../ui/liftPlate';

/** Who walks her, for {@link RideLifts.byLift}: `Game`'s tap navigator. */
export interface LiftWalker {
  /** A routed walk to a point, as a tap makes. */
  walkTo(x: number, y: number, z: number): void;
  /** True while she is still walking somewhere she was sent. */
  walking(): boolean;
}

/** Her trip by a lift, under way: to its door at `from`, carried to `to`, then on to `then`. */
interface LiftTrip {
  readonly lift: RideLift;
  readonly from: 0 | 1;
  readonly to: 0 | 1;
  readonly then: { readonly x: number; readonly y: number; readonly z: number };
}

/**
 * **Every ride's lift in the park** — one per platform reached by stairs
 * (`RideLift`), built by World from each station's own sites and kept here, so
 * the game has one place to update them, draw them, offer their doors and
 * hand each its control panel (`Game`: one `LiftPanel` per lift, the same
 * panel the castle and the hotel use).
 */
export class RideLifts {
  /** Every lift, drawn in the park. */
  readonly group = new Group();
  private readonly lifts: RideLift[] = [];
  private player: Player | null = null;
  /** The park's list, for a lift that comes for whichever child calls it. */
  private players: ParkPlayers | null = null;
  /** With two playing: the child each lift is for now. */
  private readonly whose = new Map<RideLift, Actor>();
  private readonly cancelWalk: () => void;
  /** A child after the first's own plate for each lift (`ui/liftPlate.ts`): made when she first has one to see. */
  private readonly plates = new Map<RideLift, LiftPlate>();
  /** The child whose press is being answered, for the length of {@link callFor}. */
  private calling: Actor | null = null;
  /** Set by `Game` once its navigator exists. */
  walker: LiftWalker | null = null;
  private trip: LiftTrip | null = null;
  /** The lift has her, or is coming for her, on a trip that goes on from its other door. */
  private carrying = false;

  constructor(cancelWalk: () => void) {
    this.group.name = 'ride-lifts';
    this.cancelWalk = cancelWalk;
  }

  /**
   * **The child `lift` is for.** With one player, her. With two: whoever it
   * has, is coming for or is taking; else the first child standing at one of
   * its doors; else player one. One lift carries one child at a time, first
   * come, first served.
   */
  private riderOf(lift: RideLift): Actor | null {
    const players = this.players;
    if (!players?.shared) return null;
    const has = this.whose.get(lift);
    if (has && (lift.engaged || has === this.calling)) return has;
    for (const actor of players.all) {
      const { x, y, z } = actor.player.position;
      if (!actor.player.riding && (lift.isAtDoors(0, x, y, z) || lift.isAtDoors(1, x, y, z))) {
        this.whose.set(lift, actor);
        return actor;
      }
    }
    this.whose.delete(lift);
    return null;
  }

  /**
   * "Call the lift", pressed by `by`. Player one's call brings it and her
   * panel has its floors, as ever. Another child has no panel: a ride's lift
   * has two stops, so it takes her to the other one by itself.
   */
  private callFor(lift: RideLift, by?: Actor): void {
    if (!by || by.index === 0 || !this.players?.shared) return lift.call();
    if (lift.engaged) return;
    this.whose.set(lift, by);
    // Hers from the press, though the other child stands at its doors too.
    this.calling = by;
    const { x, y, z } = by.player.position;
    // With a screen of her own she has her own plate with its floors (`update`); without one (a check's stand-in) it takes her to the other stop by itself.
    if (by.screen) lift.call();
    else lift.carry(lift.isAtDoors(1, x, y, z) ? 0 : 1, () => {});
    this.calling = null;
  }

  /** Builds a lift at `site` (its solid owned by whatever owns the call), and keeps it. */
  build(physics: Physics, site: RideLiftSite): RideLift {
    const deps: LiftDeps = {
      player: () => this.riderOf(lift)?.player ?? this.player,
      // Player one's own walk is the game's to stop; another child pressed from where she stands.
      cancelWalk: () => {
        if ((this.riderOf(lift)?.index ?? 0) === 0) this.cancelWalk();
      },
    };
    const lift: RideLift = new RideLift(physics, site, deps);
    lift.onCall = (by) => this.callFor(lift, by);
    lift.panelHers = () => (this.riderOf(lift)?.index ?? 0) === 0;
    this.lifts.push(lift);
    this.group.add(lift.root);
    return lift;
  }

  get all(): readonly RideLift[] {
    return this.lifts;
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }

  update(dt: number): void {
    for (const lift of this.lifts) lift.update(dt);
    // A child after the first has her own plate with her floor choices, in her own pane, for the lift that is hers now.
    if (this.players?.shared) {
      for (const lift of this.lifts) {
        const rider = this.riderOf(lift);
        const hers = rider && rider.index !== 0 ? rider : null;
        let plate = this.plates.get(lift);
        if (!plate && hers) this.plates.set(lift, (plate = new LiftPlate(lift.plate)));
        plate?.update(hers, dt);
      }
    }
    // Her trip by a lift: walked to its door, she is carried, then walked on.
    const trip = this.trip;
    const player = this.player;
    if (!trip || !player || player.riding || this.walker?.walking()) return;
    this.trip = null;
    const { x, y, z } = player.position;
    if (!trip.lift.isAtDoors(trip.from, x, y, z)) return;
    this.carrying = true;
    const taken = trip.lift.carry(trip.to, (arrived) => {
      this.carrying = false;
      if (arrived) this.walker?.walkTo(trip.then.x, trip.then.y, trip.then.z);
    });
    if (!taken) this.carrying = false;
  }

  /**
   * **Is she part way through a trip by a lift?** Walked to its door, waiting
   * for it or in it: still on her way to where she was sent, though she is not
   * walking (`Selection.walking` — a press on a ride's platform from the ground
   * is kept until she is up there).
   */
  get onTrip(): boolean {
    return this.trip !== null || this.carrying;
  }

  /**
   * **Her way to `(x, y, z)` by a lift, if a lift is her way there** — for
   * her in her wheelchair (`Player.usesWheelchair`, the one owner), where the walk is between a
   * ride's deck and the ground under it: the door to walk to instead, and the
   * lift carries her on (and her walk resumes from its other door). Null for
   * anybody who takes the stairs, and for any walk that stays on one level.
   * A walk for somewhere on the stairs themselves is a walk to their other
   * end: it stops there.
   * `TapNavigator.byLift` asks this of every tap and routed walk.
   */
  byLift(x: number, y: number, z: number): Vector3 | null {
    this.trip = null;
    const player = this.player;
    if (!player || !player.usesWheelchair) return null;
    const her = player.position;
    for (const lift of this.lifts) {
      const up = lift.site.isUp(her.x, her.y, her.z);
      const stairs = lift.site.onStairs(x, y, z);
      const there = stairs ? !up : lift.site.isUp(x, y, z);
      if (there === up) continue;
      const board = there ? lift.site.boardAt?.() : null;
      if (board) return this.byLift(board.x, board.y, board.z);
      const from = there ? 0 : 1;
      const to = there ? 1 : 0;
      this.trip = { lift, from, to, then: stairs ? lift.standAt(to, new Vector3()) : { x, y, z } };
      return lift.standAt(from, new Vector3());
    }
    return null;
  }

  /**
   * `/skyride-lift` and `/rail-race-lift`: stood at a lift's bottom door,
   * facing it, where its call button is offered. `?wheelchair=1` sits her in
   * her wheelchair.
   */
  requestAtLift(lift: RideLift | undefined): boolean {
    const player = this.player;
    if (!player || !lift || player.riding) return false;
    const at = lift.standAt(0, new Vector3());
    player.teleportTo(at.x, at.y, at.z, lift.facingOutAt(0) + Math.PI);
    return true;
  }

  /** Every lift's doors, for `by`: not one that has, or is coming for, the other child. */
  interactZones(by?: Actor): InteractZone[] {
    const her = by?.index ?? 0;
    return this.lifts.flatMap((lift) => (lift.engaged && (this.riderOf(lift)?.index ?? 0) !== her ? [] : lift.interactZones()));
  }

  /**
   * **The lift and the stop whose doors are at `(x, y, z)`**, if any — what a
   * walk that has arrived at a lift asks to be carried by.
   */
  doorsAt(x: number, y: number, z: number): { readonly lift: RideLift; readonly index: 0 | 1 } | null {
    for (const lift of this.lifts) {
      for (const index of [0, 1] as const) {
        if (lift.isAtDoors(index, x, y, z)) return { lift, index };
      }
    }
    return null;
  }
}
