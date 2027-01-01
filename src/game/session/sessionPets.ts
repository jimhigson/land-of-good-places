import type { ControlOwner, PlayerControls } from '../../core/input';
import type { FrameContext, GameSystem } from '../../core/types';
import { gameStore } from '../../state';
import type { Hud } from '../../ui/Hud';
import { PetMenu } from '../../ui/PetMenu';
import type { InteractClaim } from '../../world/InteractRouter';
import type { PlayerSession } from './PlayerSession';

/**
 * **A child after player one's own pets menu** (`ui/PetMenu.ts`): the pets in
 * *her* backpack, at the top of her own half, opened by her own key (B, or the
 * right stick pressed in) and brought out into her own line.
 *
 * Player one's is the game's, made where it always was. This is the same
 * menu again over her own store, with the three things the game does for
 * player one's done for hers:
 *
 * - **her controls are the menu's while it is open** ({@link control}, asked
 *   by her session straight after her controls are read, as
 *   `core/input/Controls.ts` asks player one's owners): up and down choose,
 *   and she stands still;
 * - **her use button is the menu's** (an `InteractClaim` on her own actions);
 * - **it shuts** when her half is not hers to press in: the real pause, her
 *   iris, a panel of hers, or her picture off the screen.
 *
 * One of her session's own systems, so with one player it is never made.
 */
export class SessionPetMenu implements GameSystem, ControlOwner {
  readonly name = 'sessionPetMenu';
  readonly menu: PetMenu;
  private readonly session: PlayerSession;
  private claimed = false;

  constructor(session: PlayerSession) {
    this.session = session;
    this.menu = new PetMenu({
      bringOut: (uid) => session.parade.bringOut(uid),
      mayOpen: () => !gameStore.get().paused && !session.wiping && !session.unseen && !session.screen.controlsTaken,
      store: session.profile.store,
    });
  }

  /** Puts its button last in her own row of buttons, as player one's is in hers (`Hud.mountPetMenu`). */
  mount(hud: Hud): void {
    hud.mountPetMenu(this.menu.root);
  }

  /** Her controls, just read: true while the menu has them, and then they are not her walk's. */
  control(input: PlayerControls, dt: number): boolean {
    return this.menu.control(input, dt);
  }

  update(_frame: FrameContext): void {
    // Her use button, once she has actions of her own (made after her session is).
    const { actions } = this.session;
    if (!this.claimed && actions) {
      this.claimed = true;
      const claim: InteractClaim = { name: 'petMenu', active: () => this.menu.isOpen, run: () => this.menu.pressChosen() };
      actions.claims.unshift(claim);
    }
    this.menu.update();
  }

  dispose(): void {
    this.menu.dispose();
  }
}
