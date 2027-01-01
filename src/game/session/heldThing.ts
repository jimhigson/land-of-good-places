import type { FrameContext, GameSystem } from '../../core/types';
import { CarriedItem } from '../../entities/CarriedItem';
import type { Player } from '../../entities/Player';
import type { CharacterStore } from '../../state';

/**
 * **What a child after player one has in her hand**: the toy or the treat
 * her own saved character is carrying (`entities/CarriedItem.ts`), drawn in
 * her own fist from her own store.
 *
 * Player one's is `Shopping`'s, made where it always was; this is the same
 * thing for a child the shops were not built round, so that what she brought
 * with her, or is given, is seen. One of her session's own systems
 * (`PlayerSession.systems`), so with one player it is never made.
 */
export class HeldThing implements GameSystem {
  readonly name = 'heldThing';
  private readonly player: Player;
  private readonly carried: CarriedItem;

  constructor(player: Player, store: CharacterStore) {
    this.player = player;
    // A closure, not a captured group: her model may be rebuilt (`WornHat.ts` says why).
    this.carried = new CarriedItem(() => player.model.holdAnchor, store);
  }

  update({ dt, elapsed }: FrameContext): void {
    this.carried.update(dt, elapsed);
    // Worked out afresh each frame, as `Shopping.update` does: a munch or a snowball has her hand.
    this.carried.setVisible(!this.player.eating.active && !this.player.snowArm.taken);
  }

  dispose(): void {
    this.carried.dispose();
  }
}
