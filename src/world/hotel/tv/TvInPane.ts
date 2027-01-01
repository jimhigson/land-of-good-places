import { TvSubtitles } from '../../../ui/TvSubtitles';
import type { Actor, ActorScreen } from '../../players';
import type { SuiteTv, TvWatch } from './SuiteTv';

/**
 * **The telly, watched in one child's own half of a shared screen.** With one
 * player the watch is the whole screen's and `Game`'s (`onTvWatch`: the sweep
 * into her eyes, the subtitles over the page, Escape). With two it took the
 * whole screen too, and the other child was not drawn and could use nothing
 * until it was over (watched, 1 Jan 2027). So with two players this has it,
 * for whichever child sat down, player one included:
 *
 * - her picture is the telly's view through her own screen's claim, as wide
 *   as her half is, and the telly and the remote are fitted to her half;
 * - the subtitles are in her pane;
 * - her use button presses the lit button on the remote (`takeControls`), her
 *   stick or keys move the light and her jump presses it (`SuiteTv.update`,
 *   given her controls), a push sideways or her "back" gets her up;
 * - a click or tap in her half is the remote's (`Hotel.tvWatchOf`).
 *
 * It cuts to the view: there is no sweep in a half. Her body is put away for
 * the watch, since the view is from her eyes. That is in both pictures: the
 * other child sees an empty sofa.
 */
export class TvInPane {
  readonly actor: Actor;
  readonly watch: TvWatch;
  private readonly tv: SuiteTv;
  private readonly pane: HTMLElement;
  private readonly subtitles: TvSubtitles;
  private readonly letGoCamera: () => void;
  private readonly giveButtons: () => void;
  private width = 0;
  private height = 0;

  constructor(actor: Actor, screen: ActorScreen, watch: TvWatch, tv: SuiteTv) {
    this.actor = actor;
    this.watch = watch;
    this.tv = tv;
    this.pane = screen.overlay();
    this.subtitles = new TvSubtitles(this.pane);
    this.subtitles.open(watch.subtitles);
    this.letGoCamera = screen.claimCamera({ camera: watch.camera });
    this.giveButtons = screen.takeControls({ press: () => watch.pressFocused() });
    actor.player.group.visible = false;
    tv.inHerHalf = true;
    this.update();
  }

  /** The window has changed size: fitted again on the next frame. */
  stale(): void {
    this.width = 0;
  }

  /** Each frame: the telly fitted to her half as it is now, and what is being said. */
  update(): void {
    const width = this.pane.clientWidth;
    const height = this.pane.clientHeight;
    if (width > 0 && height > 0 && (width !== this.width || height !== this.height)) {
      this.width = width;
      this.height = height;
      this.tv.resize(width, height);
      this.watch.frameIn(this.subtitles.layout());
    }
    this.watch.viewArrived(true);
    this.subtitles.update(true);
  }

  /** She has got up: her picture, her buttons and her body are her own again, and the telly is fitted to `whole`, the window. */
  end(whole: { readonly width: number; readonly height: number }): void {
    this.subtitles.dispose();
    this.letGoCamera();
    this.giveButtons();
    this.actor.player.group.visible = true;
    this.tv.inHerHalf = false;
    this.tv.resize(whole.width, whole.height);
  }
}
