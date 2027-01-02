import { Screens } from '../../core/input/Screens';
import { DressUpScene, type DressingSpot } from '../../ui/DressUpScene';
import { StepOut } from '../../ui/StepOut';
import type { ClothesChoice } from '../../state';
import type { Actor } from '../../world/players';
import type { World } from '../../world/World';
import type { PlayerSession } from './PlayerSession';

/**
 * **A second child as her own store has her now**, and everything that hangs
 * off her model told: what `Game.rebuildPlayer` does for player one. After
 * her wardrobe, and after she has drawn a T-shirt (`game/tools/shirtDrawing.ts`).
 */
export function dressedAgain(session: PlayerSession): void {
  session.player.replaceModel(session.store.get().player);
  session.wornFlower.rebind();
  session.wornHat.rebind();
  session.wornJetpack.rebind();
  session.parade.rebindPlayerModel();
}

/** Seconds she takes to walk out of it when she is done: `Game`'s own for player one. */
const STEP_OUT_SECONDS = 1.5;

/**
 * **A second child's own wardrobe**: walking into it in the suite opens her
 * clothes, as it does for player one (`Game.openWardrobe`), in her own half.
 *
 * - The hotel says she walked in (`Hotel.onWardrobeOf`) and where she is
 *   dressed (`Hotel.dressingSpot`, which is nobody's while the other child is
 *   in there: one wardrobe, first come, first served).
 * - `DressUpScene` holds her there and has her picture through her own
 *   screen's claim; its buttons are in her pane, show **her own** saved
 *   character and are worked by {@link screens}, which only her controls
 *   drive: her stick or keys move along them, her use button or jump presses,
 *   her "back" is "All done!".
 * - Done, her clothes are written to her own store and put on her, and
 *   everything that hangs off her model is told, as `Game.rebuildPlayer`
 *   tells player one's.
 *
 * Made with her actions (`SessionActions`), so with one player none of this
 * exists.
 */
export class HerWardrobe {
  private readonly session: PlayerSession;
  private readonly actor: Actor;
  private readonly world: World;
  /** Her own screens of buttons: no browser focus, which is the page's. */
  private readonly screens = new Screens({ focus: false });
  private readonly owner = this.screens.owner(false);
  private scene: DressUpScene | null = null;
  private giveButtons: (() => void) | null = null;
  private steppingOut: StepOut | null = null;
  /** Her clothes were open last frame. */
  private wasOpen = false;

  constructor(session: PlayerSession, actor: Actor, world: World) {
    this.session = session;
    this.actor = actor;
    this.world = world;
    world.hotel.onWardrobeOf = (by) => {
      if (by === actor) this.open();
    };
  }

  /** True while her clothes are open. */
  get isOpen(): boolean {
    return this.scene !== null;
  }

  private open(): void {
    const { player } = this.session;
    const { screen } = this.actor;
    if (this.scene || this.steppingOut || player.riding || !screen) return;
    const spot = this.world.hotel.dressingSpot(player);
    const parent = player.group.parent;
    if (!spot || !parent) return;
    // A tap that walked her in must not walk her on afterwards.
    this.session.tapNavigator.cancel();
    const scene = new DressUpScene({
      uiRoot: screen.overlay(),
      screen,
      world: parent,
      player,
      spot,
      hers: { store: this.actor.store, screens: this.screens },
      onDone: (choice, taken) => this.close(choice, taken ? null : spot),
    });
    this.scene = scene;
    this.giveButtons = screen.takeControls({ press: () => this.screens.press() });
    scene.update(0);
  }

  /** Once a frame, on her own frame: the buttons by her controls, her on the stage, and her walk out. */
  update(dt: number): void {
    if (this.scene || this.wasOpen) {
      // The frame after it shuts as well, so her screens let go of its buttons.
      this.wasOpen = this.scene !== null;
      this.owner.control(this.session.input, dt);
      // "All done!" may have closed it in that call.
      this.scene?.update(dt);
    }
    if (this.steppingOut) {
      this.steppingOut.update(dt);
      if (this.steppingOut.done) this.steppingOut = null;
    }
  }

  private close(choice: ClothesChoice, walksFrom: DressingSpot | null): void {
    const { scene, session } = this;
    if (!scene) return;
    this.scene = null;
    const { player } = session;
    // Back on her own feet and drawn as herself, then dressed for real: a model a ride has is not changed.
    scene.release();
    try {
      if (!player.riding) {
        this.actor.store.changeClothes(choice);
        dressedAgain(session);
      }
    } finally {
      // Unfailingly, or her half stays on a wardrobe she has left.
      scene.dispose();
      this.giveButtons?.();
      this.giveButtons = null;
      if (walksFrom) this.steppingOut = new StepOut(player, walksFrom, STEP_OUT_SECONDS);
    }
  }

  dispose(): void {
    this.world.hotel.onWardrobeOf = null;
    this.scene?.finish();
  }
}
