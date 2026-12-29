import { Vector3 } from 'three';
import type { Player } from '../entities/Player';
import { ACTION_PRIORITY, pressAction, type InteractZone } from './interact';
import type { Snowballs } from './snowballs/Snowballs';

/**
 * **"Pick up snow" and "Throw", on the action button** (Jim, 28 Dec 2026:
 * *"when snowing and walking on grass, show the low-priority action 'pick up
 * snow', and then when holding a snowball, an option to throw it"*).
 *
 * Both stand at her own feet, so both are ranked under everything she can
 * properly do something with; picking up is a low priority one besides, so a
 * pet she is looking at has the button before it.
 */
export class SnowPrompt {
  private readonly player: Player;
  private readonly snowballs: Snowballs;
  private readonly ahead = new Vector3();
  private readonly pickUp: ReturnType<typeof pressAction>;
  private readonly throwIt: ReturnType<typeof pressAction>;

  constructor(player: Player, snowballs: Snowballs) {
    this.player = player;
    this.snowballs = snowballs;
    this.pickUp = pressAction('Pick up snow', () => snowballs.scoop(), 'snowball').map((action) => ({ ...action, priority: ACTION_PRIORITY.low }));
    this.throwIt = pressAction('Throw', () => snowballs.throwIt(), 'snowball');
  }

  zones(): readonly InteractZone[] {
    if (this.snowballs.mayThrow) return [this.zone('snow:throw', 'Throw', 1.5, this.throwIt)];
    if (this.snowballs.mayScoop) return [this.zone('snow:pick-up', 'Snow', 0.8, this.pickUp)];
    return NOTHING;
  }

  private zone(id: string, label: string, ahead: number, actions: ReturnType<typeof pressAction>): InteractZone {
    const { position, group } = this.player;
    const { x, y, z } = this.ahead.set(0, 0, ahead).applyQuaternion(group.quaternion).add(position); // flat-ok: her model's own forward (+Z), turned by her pose
    return { id, label, x, y, z, pickRadius: 0.4, standX: position.x, standZ: position.z, selectRank: -1, unringed: true, actions: () => actions };
  }
}

const NOTHING: readonly InteractZone[] = [];
