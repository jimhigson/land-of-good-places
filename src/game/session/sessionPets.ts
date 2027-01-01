import type { ControlOwner, PlayerControls } from '../../core/input';
import type { FrameContext, GameSystem } from '../../core/types';
import { gameStore } from '../../state';
import type { Hud } from '../../ui/Hud';
import { PetMenu } from '../../ui/PetMenu';
import { queueIconWarm } from '../../ui/thingIcon';
import type { InteractClaim } from '../../world/InteractRouter';
import { companionThings } from '../../world/PetPrompt';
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
  /** The menu itself, once her half has a row of buttons for it ({@link mount}): none on a page with no HUD (a test's). */
  menu: PetMenu | null = null;
  private readonly session: PlayerSession;
  private claimed = false;

  constructor(session: PlayerSession) {
    this.session = session;
  }

  /** Makes it, with its button last in her own row of buttons, as player one's is in hers (`Hud.mountPetMenu`). */
  mount(hud: Hud): void {
    const { session } = this;
    this.menu ??= new PetMenu({
      bringOut: (uid) => session.parade.bringOut(uid),
      mayOpen: () => !gameStore.get().paused && !session.wiping && !session.unseen && !session.screen.controlsTaken,
      store: session.profile.store,
      // The mouse is player one's: a click is never this child's, so it must fall through to the park.
      shutByPressElsewhere: session.devices.mouse,
    });
    hud.mountPetMenu(this.menu.root);
    // The pictures of her own pets, made behind the cover she arrives under, as player one's are (`Game`): not the paw.
    queueIconWarm(companionThings(session.profile.store));
  }

  /** Her controls, just read: true while the menu has them, and then they are not her walk's. */
  control(input: PlayerControls, dt: number): boolean {
    return this.menu?.control(input, dt) ?? false;
  }

  update(_frame: FrameContext): void {
    const { menu } = this;
    if (!menu) return;
    // Her use button, once she has actions of her own (made after her session is).
    const { actions } = this.session;
    if (!this.claimed && actions) {
      this.claimed = true;
      const claim: InteractClaim = { name: 'petMenu', active: () => menu.isOpen, run: () => menu.pressChosen() };
      actions.claims.unshift(claim);
    }
    menu.update();
  }

  dispose(): void {
    this.menu?.dispose();
  }
}
