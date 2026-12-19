import { Group, Vector3 } from 'three';
import type { Player } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import type { InteractZone } from '../interact';
import type { LiftDeps } from './Lift';
import { RideLift, type RideLiftSite } from './RideLift';
import { takesTheLift } from './wheelchair';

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
  private readonly deps: LiftDeps;
  /** Set by `Game` once its navigator exists. */
  walker: LiftWalker | null = null;
  private trip: LiftTrip | null = null;

  constructor(cancelWalk: () => void) {
    this.group.name = 'ride-lifts';
    this.deps = { player: () => this.player, cancelWalk };
  }

  /** Builds a lift at `site` (its solid owned by whatever owns the call), and keeps it. */
  build(physics: Physics, site: RideLiftSite): RideLift {
    const lift = new RideLift(physics, site, this.deps);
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

  update(dt: number): void {
    for (const lift of this.lifts) lift.update(dt);
    // Her trip by a lift: walked to its door, she is carried, then walked on.
    const trip = this.trip;
    const player = this.player;
    if (!trip || !player || player.riding || this.walker?.walking()) return;
    this.trip = null;
    const { x, y, z } = player.position;
    if (!trip.lift.isAtDoors(trip.from, x, y, z)) return;
    trip.lift.carry(trip.to, (arrived) => {
      if (arrived) this.walker?.walkTo(trip.then.x, trip.then.y, trip.then.z);
    });
  }

  /**
   * **Her way to `(x, y, z)` by a lift, if a lift is her way there** — for
   * her in her wheelchair (`wheelchair.ts`), where the walk is between a
   * ride's deck and the ground under it: the door to walk to instead, and the
   * lift carries her on (and her walk resumes from its other door). Null for
   * anybody who takes the stairs, and for any walk that stays on one level.
   * `TapNavigator.byLift` asks this of every tap and routed walk.
   */
  byLift(x: number, y: number, z: number): Vector3 | null {
    this.trip = null;
    const player = this.player;
    if (!player || !takesTheLift(player)) return null;
    const her = player.position;
    for (const lift of this.lifts) {
      const there = lift.site.isUp(x, y, z);
      if (there === lift.site.isUp(her.x, her.y, her.z)) continue;
      const from = there ? 0 : 1;
      this.trip = { lift, from, to: there ? 1 : 0, then: { x, y, z } };
      return lift.standAt(from, new Vector3());
    }
    return null;
  }

  interactZones(): InteractZone[] {
    return this.lifts.flatMap((lift) => lift.interactZones());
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
