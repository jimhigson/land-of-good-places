import type { Player } from '../../../entities/Player';
import { TvSubtitles } from '../../../ui/TvSubtitles';
import type { Actor, ActorScreen, OwnSweep } from '../../players';
import type { SuiteTv, TvWatch } from './SuiteTv';

/** One child on the sofa: her picture, her buttons and the way her view gets there and home. */
interface Viewer {
  readonly actor: Actor;
  readonly screen: ActorScreen;
  readonly sweep: OwnSweep;
  /** The telly has her picture, once her view has got there. */
  letGoCamera: (() => void) | null;
  readonly giveButtons: () => void;
}

/**
 * **The telly, watched by children who share a screen.** With one player the
 * watch is the whole screen's and `Game`'s (`onTvWatch`: the sweep into her
 * eyes, the subtitles over the page, Escape). With two it took the whole
 * screen too, and the other child was not drawn and could use nothing until
 * it was over (watched, 1 Jan 2027). So with two players this has it, for
 * whichever child sat down, player one included:
 *
 * - her view goes in to the telly in her own half ({@link OwnSweep}), and the
 *   telly and the remote are fitted to her half;
 * - the subtitles are in her pane;
 * - her use button presses the lit button on the remote (`takeControls`), her
 *   stick or keys move the light and her jump presses it (`SuiteTv.update`,
 *   given her controls), a push sideways or her "back" gets her up;
 * - a click or tap in her half is the remote's (`Hotel.tvWatchOf`).
 *
 * **Both on the sofa: one picture of the one telly, the whole screen**, as
 * two in one vehicle have (`views/screenClaims.ts`), and the remote answers
 * to either of them. One getting up leaves the other to it, in her half.
 *
 * Her body is put away for the watch, since the view is from her eyes. That
 * is in both pictures: the other child sees an empty sofa.
 */
export class TvInPane {
  readonly watch: TvWatch;
  private readonly tv: SuiteTv;
  private readonly sweepOf: (actor: Actor) => OwnSweep;
  /** The window, as `Game` last said: what one picture for both is fitted to. */
  private readonly whole: { readonly width: number; readonly height: number };
  private readonly viewers: Viewer[] = [];
  private subtitles: TvSubtitles | null = null;
  /** What the telly is fitted to: her pane, or the page with both watching. */
  private container: HTMLElement | null = null;
  private width = 0;
  private height = 0;

  constructor(watch: TvWatch, tv: SuiteTv, whole: { readonly width: number; readonly height: number }, sweepOf: (actor: Actor) => OwnSweep) {
    this.watch = watch;
    this.tv = tv;
    this.whole = whole;
    this.sweepOf = sweepOf;
    tv.inHerHalf = true;
  }

  /** She has sat down. */
  join(actor: Actor, screen: ActorScreen): void {
    const { watch } = this;
    const viewer: Viewer = { actor, screen, sweep: this.sweepOf(actor), letGoCamera: null, giveButtons: screen.takeControls({ press: () => watch.pressFocused(actor.player) }) };
    this.viewers.push(viewer);
    // Fitted first, so that the view sets off for the telly as it will be.
    this.fit();
    viewer.sweep.into(watch.camera, () => {
      viewer.letGoCamera = screen.claimCamera({ camera: watch.camera, vehicle: this.tv });
    });
    this.update();
  }

  /** She has got up: her picture, her buttons and her body are her own again. */
  leave(actor: Actor): void {
    const at = this.viewers.findIndex((viewer) => viewer.actor === actor);
    if (at < 0) return;
    const [viewer] = this.viewers.splice(at, 1);
    viewer!.sweep.outOf(this.watch.camera);
    viewer!.letGoCamera?.();
    viewer!.giveButtons();
    if (this.viewers.length > 0) this.update();
  }

  /** Whether `player` is one of those watching. */
  has(player: Player): boolean {
    return this.viewers.some((viewer) => viewer.actor.player === player);
  }

  /** The window has changed size: fitted again on the next frame. */
  stale(): void {
    this.width = 0;
  }

  /** Each frame: the telly fitted to her half as it is now, or to the window while both watch, and what is being said. */
  update(): void {
    this.fit();
    this.watch.viewArrived(this.viewers.some((viewer) => viewer.letGoCamera !== null));
    this.subtitles?.update(true);
  }

  private fit(): void {
    const first = this.viewers[0];
    if (!first) return;
    const pane = first.screen.overlay();
    // One picture for both once both views are there: until then the one who was watching has her half as it was.
    const both = this.viewers.length > 1 && this.viewers.every((viewer) => viewer.letGoCamera !== null);
    const container = both ? (pane.parentElement ?? pane) : pane;
    if (container !== this.container) {
      this.container = container;
      this.subtitles?.dispose();
      this.subtitles = new TvSubtitles(container);
      this.subtitles.open(this.watch.subtitles);
      this.width = 0;
    }
    const width = both ? this.whole.width : pane.clientWidth;
    const height = both ? this.whole.height : pane.clientHeight;
    if (width <= 0 || height <= 0 || (width === this.width && height === this.height)) return;
    this.width = width;
    this.height = height;
    this.tv.resize(width, height);
    this.watch.frameIn(this.subtitles!.layout());
  }

  /** Nobody is watching: the telly is fitted to the window again. */
  end(): void {
    for (const { actor } of [...this.viewers]) this.leave(actor);
    this.subtitles?.dispose();
    this.subtitles = null;
    this.tv.inHerHalf = false;
    this.tv.resize(this.whole.width, this.whole.height);
  }
}
