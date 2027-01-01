import type { Player } from '../entities/Player';
import { SpaceManager, type SpaceTransitionControls } from './SpaceManager';

/**
 * **Who is in a building, child by child.** A building used to keep one
 * `player`, one `inside` and one `SpaceManager`, so only player one's doors
 * opened. It keeps an {@link Occupancy} now: one {@link Visitor} for each
 * child in the park, player one first.
 *
 * Every loop over visitors is an index loop over {@link Occupancy.all}. With
 * one player that is one turn, which is what the building did before.
 */

/** One child, as one building knows her. */
export interface Visitor {
  /** Which local player: 0 is player one, and is the building's own `attachPlayer` ({@link Occupancy.setFirst}). */
  readonly index: number;
  readonly player: Player;
  /** Her own walk, camera and iris: what a change of space does to her and to nobody else. */
  readonly controls: SpaceTransitionControls;
  /** Her own changes of space: her iris and her 0.9 s cooldown never hold the other child's door. */
  readonly spaces: SpaceManager;
  /** She is in the building's own space. */
  inside: boolean;
  /** Its door refused her (the room could not be fetched), and waits for her to step away. */
  doorRefused: boolean;
}

export class Occupancy {
  /** Every child the building has been told of, player one first. */
  readonly all: Visitor[] = [];

  /** Player one, once the building has her. */
  get first(): Visitor | null {
    return this.all[0] ?? null;
  }

  /**
   * **Player one, as the building's own `attachPlayer` is told of her.** The
   * first time, she is visitor 0. Told again of a different body (the checks
   * attach a stand-in and then a real child), visitor 0 becomes that body
   * and keeps where she is and her door: the building had one `player` field
   * and one `inside`, and giving it a new player changed only the first.
   */
  setFirst(player: Player, controls: SpaceTransitionControls, beforeChange?: () => void): Visitor {
    const had = this.all[0];
    if (!had) return this.add(player, controls, beforeChange);
    // In place: a change of space already running holds this visitor.
    (had as { player: Player }).player = player;
    return had;
  }

  /**
   * A child who is not player one, whom the building now serves. `beforeChange` is her `SpaceManager`'s
   * (what the owner tears down before her iris closes). Asked again for a
   * child it already has, the answer is the visitor she has.
   */
  add(player: Player, controls: SpaceTransitionControls, beforeChange?: () => void): Visitor {
    const known = this.of(player);
    if (known) return known;
    const visitor: Visitor = {
      index: this.all.length,
      player,
      controls,
      spaces: new SpaceManager(controls, beforeChange),
      inside: false,
      doorRefused: false,
    };
    this.all.push(visitor);
    return visitor;
  }

  /** The visitor `player` is, or null for a child the building was never told of. */
  of(player: Player): Visitor | null {
    const { all } = this;
    for (let i = 0; i < all.length; i += 1) if (all[i]!.player === player) return all[i]!;
    return null;
  }

  /** Somebody is inside: the room is drawn and alive. */
  get any(): boolean {
    const { all } = this;
    for (let i = 0; i < all.length; i += 1) if (all[i]!.inside) return true;
    return false;
  }
}

/**
 * A building whose doors open for every child, not only player one.
 * `World.attachVisitor` tells each one of a second child, and
 * `World.visitorServedIn` asks whether she may be left in its rooms alone.
 */
export interface VisitorHost {
  /** A child who is not player one (`attachPlayer` is hers), with her own controls. */
  attachVisitor(player: Player, controls: SpaceTransitionControls): void;
  /** She has been taken somewhere else by something that is not one of its doors: she is no longer inside. */
  releaseVisitor(player: Player): void;
  readonly servesVisitors: true;
}
