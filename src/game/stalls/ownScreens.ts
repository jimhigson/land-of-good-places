import { Screens } from '../../core/input/Screens';
import type { OpenStallView } from '../../world/StallView';
import { stallViewOf } from '../../world/stallViews';
import type { Actor } from '../../world/players';
import type { World } from '../../world/World';
import type { PlayerSession } from '../session/PlayerSession';
import { stallScreen } from './stallScreen';

/**
 * **A second child's own screens**: what player one has from the page's
 * `screens` and from `Game.tick`'s camera claims, for a child who is not
 * player one. Made the first frame she has her own actions; with one player
 * there is none.
 *
 * - **Her panels** (`ActorScreen.buttons`): a shop's list or the face paint
 *   picker made for her is moved about by her own stick or keys, and closed
 *   by her own back button. While one is up she does not walk.
 * - **A stall she is looking into** (`world/StallView.ts`): her directions
 *   choose among its things, her back button closes it, and her own camera
 *   has its shot: what `Game.tick` does for player one's, done here for hers.
 */
export class OwnScreens {
  private readonly screens = new Screens({ focus: false });
  private readonly owner = this.screens.owner(false);
  private readonly session: PlayerSession;
  private readonly actor: Actor;
  private readonly world: World;
  /** The stall she was looking into a frame ago. */
  private stallWas: OpenStallView | null = null;
  /** Her zoom before a stall's shot took it, given back as she leaves. */
  private zoomBefore = 1;

  constructor(session: PlayerSession, actor: Actor, world: World) {
    this.session = session;
    this.actor = actor;
    this.world = world;
    session.screen.buttons = this.screens;
    const stall = (): OpenStallView | null => stallViewOf(world, actor);
    this.screens.add(stallScreen(session.screen.overlay(), stall, () => session.selection));
    // Her use and second-action buttons are her open screen's before they are the park's.
    session.actions?.claims.unshift({
      name: 'ownScreen',
      active: () => this.screens.anyOpen,
      run: () => this.screens.press(),
      second: () => this.screens.pressSecond(),
    });
  }

  /**
   * Straight after her controls are read, before she walks and before any
   * camera moves: an open screen of hers has this frame's controls, and she
   * does not walk with them; and her camera has the shot of a stall she is
   * looking into, as player one's is given it in `Game.tick`.
   */
  control(dt: number): void {
    const { input } = this.session;
    if (this.owner.control(input, dt)) input.silence();
    // The letters a stall has for its things are not her walking keys: as of her next read.
    this.screens.claimKeys(input);
    this.look(dt);
  }

  /**
   * Once she has walked this frame (which sizes her name afresh): she knows
   * who she is, and her name is in the way of what she is choosing.
   */
  afterWalk(): void {
    if (this.stallWas) this.session.player.label.withhold();
  }

  /** Her camera, her line and her chips, for a stall she is looking into. */
  private look(dt: number): void {
    const { session } = this;
    const { camera, parade, input } = session;
    const stall = stallViewOf(this.world, this.actor);
    const was = this.stallWas;
    if (stall && !was) this.zoomBefore = camera.targetZoom;
    if (!stall && was) {
      camera.setZoomTarget(this.zoomBefore);
      if (was.looks) camera.clearPoseOverride();
      camera.clearFocusOverride();
      parade.group.visible = true;
    }
    this.stallWas = stall;
    // Her picture is her own while she looks in, however close the other child stands.
    if ((stall !== null) !== (was !== null)) session.screen.ownShot = stall !== null;
    const chips = session.actions?.chips;
    if (chips) {
      chips.footIsTheirs = stall?.looks != null;
      chips.pictureStill = stall?.looks?.arrived === true;
    }
    if (!stall) return;
    // None of her line between the camera and a counter it is that close to.
    if (stall.looks) parade.group.visible = false;
    if (stall.looks) {
      const focus = stall.drive(camera, dt, input.keyboardInUse ? 'keys' : input.lastDevice === 'gamepad' ? 'pad' : null);
      if (focus) camera.setFocusOverride(focus);
    } else {
      camera.setZoomTarget(stall.viewZoom(camera));
      camera.setFocusOverride(stall.viewFocus);
    }
  }
}
