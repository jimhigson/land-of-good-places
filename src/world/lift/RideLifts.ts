import { Group } from 'three';
import type { Player } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import type { InteractZone } from '../interact';
import type { LiftDeps } from './Lift';
import { RideLift, type RideLiftSite } from './RideLift';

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
