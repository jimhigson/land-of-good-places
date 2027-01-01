import { Vector3 } from 'three';
import type { Player } from '../entities/Player';
import { ACTION_PRIORITY, pressAction, type InteractZone } from './interact';
import type { Actor } from './players';
import type { Snowballs } from './snowballs/Snowballs';

/**
 * **"Pick up snow" and "Throw", on the action button** (Jim, 28 Dec 2026:
 * *"when snowing and walking on grass, show the low-priority action 'pick up
 * snow', and then when holding a snowball, an option to throw it"*).
 *
 * Both stand at her own feet, so both are ranked under everything she can
 * properly do something with; picking up is a low priority one besides, so a
 * pet she is looking at has the button before it.
 *
 * **One for each child playing.** Player one's is the game's (`Game`), made
 * with no `by`; a child after her has her own from `Snowballs.interactZones`,
 * made with who she is, and its zones say `everyone` so she is offered them:
 * the snow comes up into her own hand and is thrown from it.
 */
export class SnowPrompt {
  private readonly player: () => Player;
  private readonly snowballs: Snowballs;
  private readonly by: Actor | undefined;
  private readonly ahead = new Vector3();
  private readonly pickUp: ReturnType<typeof pressAction>;
  private readonly throwIt: ReturnType<typeof pressAction>;

  constructor(player: Player | (() => Player), snowballs: Snowballs, by?: Actor) {
    this.player = typeof player === 'function' ? player : () => player;
    this.snowballs = snowballs;
    this.by = by;
    this.pickUp = pressAction('Pick up snow', () => snowballs.scoop(by), 'snowball').map((action) => ({ ...action, priority: ACTION_PRIORITY.low }));
    this.throwIt = pressAction('Throw', () => snowballs.throwIt(by), 'snowball');
  }

  zones(): readonly InteractZone[] {
    if (this.snowballs.mayThrowFor(this.by)) return [this.zone('snow:throw', 'Throw', 1.5, this.throwIt)];
    if (this.snowballs.mayScoopFor(this.by)) return [this.zone('snow:pick-up', 'Snow', 0.8, this.pickUp)];
    return NOTHING;
  }

  private zone(id: string, label: string, ahead: number, actions: ReturnType<typeof pressAction>): InteractZone {
    const { position, group } = this.player();
    const { x, y, z } = this.ahead.set(0, 0, ahead).applyQuaternion(group.quaternion).add(position); // flat-ok: her model's own forward (+Z), turned by her pose
    const zone: InteractZone = { id, label, x, y, z, pickRadius: 0.4, standX: position.x, standZ: position.z, selectRank: -1, unringed: true, actions: () => actions };
    // A child after player one is offered only what says it is every child's: this one is her own.
    return this.by ? { ...zone, everyone: true } : zone;
  }
}

const NOTHING: readonly InteractZone[] = [];
