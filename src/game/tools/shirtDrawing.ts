import { OverlayPause } from '../../core/overlayPause';
import type { DrawShirt } from '../../drawShirt/DrawShirt';
import { openDrawShirt } from '../../drawShirt/openDrawShirt';
import { playerLook } from '../../world/FacePaintStall';
import type { Actor } from '../../world/players';
import { dressedAgain } from '../session/herWardrobe';
import type { PlayerSessions } from '../session/PlayerSessions';

/** What only `Game` can do for a T-shirt being drawn. */
export interface ShirtParts {
  /** The page's root: where it goes with one player. */
  readonly page: HTMLElement;
  /** Whether player one may start drawing now, where the asker gives no rule of its own. */
  mayDraw(): boolean;
  /** Player one's is open: her map, her pets' menu and her tapped walk give way. */
  opened(): void;
  /** Player one has her new shirt in her store: her model is made again, saved, and looked at close. */
  drawn(): void;
  /** The stall's keeper says something of a second child's, if she drew it there. */
  praise(by: Actor): void;
}

/**
 * **Drawing her own T-shirt, for whichever child asked** (`drawShirt/DrawShirt.ts`).
 *
 * - **One player**: over the whole screen, the park stopped under it and not
 *   drawn, exactly as it was.
 * - **Two players**: over her own half, from her own controls
 *   (`ActorScreen.buttons`), into her own store. The park goes on for the
 *   other child: only the real pause stops both. Both may draw at once.
 *
 * Done, she has it on: player one is looked at close (`world/shirtShot.ts`);
 * a second child turns about where she stands.
 */
export class ShirtDrawing {
  private readonly sessions: PlayerSessions;
  private readonly parts: ShirtParts;
  /** Each child's open screen, by her number. */
  private readonly screens: (DrawShirt | null)[] = [];
  /** Gives a second child's controls back to the park (`ActorScreen.takeControls`). */
  private readonly gives: ((() => void) | undefined)[] = [];
  /** With one player the park stands still under it (`core/overlayPause.ts`). */
  private readonly pause = new OverlayPause();

  constructor(sessions: PlayerSessions, parts: ShirtParts) {
    this.sessions = sessions;
    this.parts = parts;
  }

  /** Player one's screen is open: her controls and her picture's chips are its own. */
  get first(): boolean {
    return this.screens[0] != null;
  }

  /** Player one's has the whole screen (one player): the park is stopped under it and not drawn. */
  get covers(): boolean {
    return this.first && !this.sessions.shared;
  }

  /** Some child's is open. With two players it is over her own half, so the two are not one picture meanwhile. */
  get anyOpen(): boolean {
    for (const screen of this.screens) if (screen) return true;
    return false;
  }

  /** Whether the child of that number is drawing. */
  openFor(index: number): boolean {
    return this.screens[index] != null;
  }

  /** Every frame: the park stands still for exactly as long as one player's screen is up. */
  hold(): void {
    this.pause.sync(this.covers);
  }

  /**
   * Opens the drawing screen for `by` (player one where nobody is named);
   * done, she has the T-shirt on. False if anything has her or her screen.
   */
  open(by?: Actor, mayOpen?: () => boolean): boolean {
    const index = by?.index ?? 0;
    const session = this.sessions.at(index);
    if (!session || this.screens[index]) return false;
    const first = index === 0;
    const { shared } = this.sessions;
    const { store, screen, player } = session;
    const may = mayOpen ?? (first ? () => this.parts.mayDraw() : () => !player.riding && !screen.controlsTaken && !session.unseen);
    if (!may()) return false;
    const { outfitColour } = store.get().player;
    void openDrawShirt(shared ? screen.overlay() : this.parts.page, {
      cloth: outfitColour,
      look: () => playerLook(store),
      mayOpen: () => may() && !this.screens[index],
      store,
      ...(shared ? { on: screen.buttons } : {}),
      onDone: (cloth) => {
        this.screens[index] = null;
        this.gives[index]?.();
        this.gives[index] = undefined;
        if (first) this.pause.sync(false);
        store.setClothes({ shirtKind: 'mine', ...(cloth === outfitColour ? {} : { outfitColour: cloth, outfitArmsColour: cloth }) });
        if (first) return this.parts.drawn();
        // A model a ride has is not changed: she has it on the next time she is made.
        if (player.riding) return;
        dressedAgain(session);
        player.turnAbout();
        if (by) this.parts.praise(by);
      },
    }).then((drawing) => {
      if (!drawing?.isOpen) return;
      this.screens[index] = drawing;
      session.tapNavigator.cancel();
      if (first) {
        this.parts.opened();
        this.pause.sync(this.covers);
      } else {
        // Her buttons are the drawing's, and nothing in the park is hers to press, until it is done.
        this.gives[index] = screen.takeControls({ press: () => screen.buttons.press(), second: () => screen.buttons.pressSecond() });
      }
    });
    return true;
  }
}
