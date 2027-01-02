import type { InputSystem } from '../../core/input';
import type { PlayerHands } from '../../core/input/heldStick';
import type { IsoCamera } from '../../core/IsoCamera';
import type { FrameContext } from '../../core/types';
import type { Parade } from '../../entities/parade/Parade';
import type { Player } from '../../entities/Player';
import { gameStore, type CharacterStore } from '../../state/store';
import type { HintDevice } from '../../ui/useKey';
import type { Actor, ActorScreen } from './Actor';

/**
 * What a game puts round a child once she has a session
 * (`game/session/PlayerSession.ts` is one): read live, so a part made after
 * she was put in the park (her line of pets) is found when it exists.
 */
export interface ActorParts {
  readonly controls: InputSystem;
  readonly camera: IsoCamera;
  readonly parade: Parade;
  readonly store: CharacterStore;
  readonly frame: FrameContext;
  readonly screen: ActorScreen;
  readonly hint: HintDevice;
  readonly fingers: PlayerHands | null;
  walkTo(x: number, y: number, z: number): boolean;
}

/**
 * **Something in the park that is told who is playing** (`World.playerHosts`).
 * `attachPlayer` is the old way and means player one; `attachPlayers` is
 * handed the whole list, once, and is how a subsystem serves every child. One
 * may have both while only part of it is converted.
 */
export interface PlayerHost {
  attachPlayer?(player: Player): void;
  attachPlayers?(players: ParkPlayers): void;
}

/** One entry of {@link ParkPlayers}. The same object for as long as the child plays: state is kept against it (`PerPlayer`). */
class ParkPlayer implements Actor {
  readonly index: number;
  player: Player;
  parts: ActorParts | null = null;

  constructor(index: number, player: Player) {
    this.index = index;
    this.player = player;
  }

  get store(): CharacterStore {
    // A stand-in with no game round her is player one, whose store is the page's own.
    return this.parts?.store ?? gameStore;
  }

  get controls(): InputSystem | null {
    return this.parts?.controls ?? null;
  }

  get camera(): IsoCamera | null {
    return this.parts?.camera ?? null;
  }

  get parade(): Parade | null {
    return this.parts?.parade ?? null;
  }

  get frame(): FrameContext | null {
    return this.parts?.frame ?? null;
  }

  get screen(): ActorScreen | null {
    return this.parts?.screen ?? null;
  }

  get hint(): HintDevice | null {
    return this.parts?.hint ?? null;
  }

  get fingers(): PlayerHands | null {
    return this.parts?.fingers ?? null;
  }

  walkTo(x: number, y: number, z: number): boolean {
    return this.parts?.walkTo(x, y, z) ?? false;
  }
}

/**
 * **Every child in the park, player one first**: the one registry the world
 * keeps (`World.players`). A subsystem is handed it once (`attachPlayers`)
 * and from then on asks it, instead of keeping one `player` field:
 *
 * - "for each player": `for (const actor of players.all)`;
 * - "the player this is for": the {@link Actor} it was called with, or
 *   `players.or(by)` where the caller may not have passed one;
 * - "whichever player is nearest / any player within": {@link nearest},
 *   {@link anyWithin}.
 *
 * With one player `all` has one entry and every loop is one turn.
 */
export class ParkPlayers {
  /** Every child, player one first. The array itself never changes: keep it. */
  readonly all: Actor[] = [];
  private readonly entries: ParkPlayer[] = [];
  private readonly joined: ((actor: Actor) => void)[] = [];

  /** Player one. Throws before anybody is attached: ask {@link any} first where that can be. */
  get first(): Actor {
    const first = this.entries[0];
    if (!first) throw new Error('ParkPlayers.first: nobody has been put in the park yet (World.attachPlayer)');
    return first;
  }

  /** Whether anybody has been put in the park. */
  get any(): boolean {
    return this.entries.length > 0;
  }

  /** Whether more than one child is playing. */
  get shared(): boolean {
    return this.entries.length > 1;
  }

  /** `by`, or player one where nobody was named: what every converted subsystem's "who is this for" starts with. */
  or(by: Actor | undefined | null): Actor {
    return by ?? this.first;
  }

  /** The child whose body `player` is, or null. */
  of(player: Player): Actor | null {
    for (const entry of this.entries) if (entry.player === player) return entry;
    return null;
  }

  /** Player `index`, or null. */
  at(index: number): Actor | null {
    return this.entries[index] ?? null;
  }

  /**
   * Player one is `player` from now on (`World.attachPlayer`). Called again
   * with another body (a check's stand-in, then the real child) it gives the
   * same actor the new body, so state kept against her is still hers.
   */
  setFirst(player: Player): Actor {
    const first = this.entries[0];
    if (first) {
      first.player = player;
      return first;
    }
    return this.enter(new ParkPlayer(0, player));
  }

  /** Another child is put in the park (`World.attachVisitor`). The same body twice is the same child. */
  add(player: Player): Actor {
    return this.of(player) ?? this.enter(new ParkPlayer(this.entries.length, player));
  }

  /** What a game has put round `actor`: her controls, camera, store, line of pets and screen. */
  seat(actor: Actor, parts: ActorParts): void {
    (actor as ParkPlayer).parts = parts;
  }

  /**
   * `listener` is called for every child there is, and for each who joins
   * later: where a subsystem must do something once a child (give her a
   * sensor, a seat of her own).
   */
  forEachNowAndLater(listener: (actor: Actor) => void): void {
    for (const actor of this.entries) listener(actor);
    this.joined.push(listener);
  }

  /** The child nearest (x, z) over the ground, and no further than `within` metres; null for nobody. */
  nearest(x: number, z: number, within = Infinity): Actor | null {
    let best: Actor | null = null;
    let bestDistance = within;
    for (const actor of this.entries) {
      const { position } = actor.player;
      const distance = Math.hypot(position.x - x, position.z - z);
      if (distance <= bestDistance) {
        best = actor;
        bestDistance = distance;
      }
    }
    return best;
  }

  /** Whether any child is within `reach` metres of (x, z) over the ground. */
  anyWithin(x: number, z: number, reach: number): boolean {
    return this.nearest(x, z, reach) !== null;
  }

  private enter(entry: ParkPlayer): Actor {
    this.entries.push(entry);
    this.all.push(entry);
    for (const listener of this.joined) listener(entry);
    return entry;
  }
}
