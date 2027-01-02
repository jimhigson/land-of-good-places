import type { WebGLRenderer } from 'three';
import { LazyBookReader } from '../../world/library/reader/LazyBookReader';
import { markBookRead } from '../../world/library/readBooks';
import type { Actor } from '../../world/players';
import type { PlayerSession } from '../session/PlayerSession';
import type { PlayerSessions } from '../session/PlayerSessions';

/** What only `Game` can give the readers. */
export interface ReadersParts {
  readonly renderer: WebGLRenderer;
  /** Player one's reader: the game's own (`Game.bookReader`), made where it always was. */
  readonly bookReader: LazyBookReader;
  /** A second child's book has closed: her Cute-o-dex is read afresh, as player one's is. */
  bookClosed(index: number): void;
}

/**
 * **A book reader for each child** (`world/library/reader/BookReader.ts`):
 * a book off the library's shelves, the dragon's long book, and "Read it
 * again!" from her own Cute-o-dex.
 *
 * - **One player**: the game's own reader, over the whole screen, the park
 *   stopped under it. Nothing here is different.
 * - **Two players**: player one's is the game's own, moved into her own half
 *   and stopping nobody; a second child's is made the first time she opens a
 *   book, in her half, with her in its pictures, filed in her own things, and
 *   turned by her own controls. Both may read at once, the same book even.
 *   Only the real pause stops both.
 */
export class Readers {
  private readonly sessions: PlayerSessions;
  private readonly parts: ReadersParts;
  /** A second child's own reader, by her number. Empty with one player. */
  private readonly others: (LazyBookReader | undefined)[] = [];
  /** Gives a second child's controls back to the park (`ActorScreen.takeControls`), while she reads. */
  private readonly gives: ((() => void) | undefined)[] = [];

  constructor(sessions: PlayerSessions, parts: ReadersParts) {
    this.sessions = sessions;
    this.parts = parts;
    if (!sessions.shared) return;
    // Player one's own is in her half from here on. The browser's one focus is hers only if the keyboard is.
    const { first } = sessions;
    const { keyboard } = first.devices;
    parts.bookReader.inHalf(first.screen.overlay(), { store: first.store, index: 0, focus: keyboard, keys: keyboard });
  }

  /** The reader of the child of that number: player one's, or another child's once she has opened a book. */
  of(index: number): LazyBookReader | null {
    return index === 0 ? this.parts.bookReader : (this.others[index] ?? null);
  }

  /** Some child has a book open. */
  get anyOpen(): boolean {
    if (this.parts.bookReader.isOpen) return true;
    for (const reader of this.others) if (reader?.isOpen) return true;
    return false;
  }

  /** Opens `bookId` for `by` (player one where nobody is named), in her own part of the screen. False for what is not a book, or while something else has her screen. */
  open(bookId: string, by?: Actor): boolean {
    const index = by?.index ?? 0;
    if (index === 0) return this.parts.bookReader.openBook(bookId);
    const session = this.sessions.at(index);
    if (!session || session.unseen) return false;
    const reader = (this.others[index] ??= this.readerFor(session));
    // Her own book may be opened again over itself (her Cute-o-dex has just shut); nothing else of hers may be under it.
    if (!reader.isOpen && session.screen.controlsTaken) return false;
    if (!reader.openBook(bookId)) return false;
    session.tapNavigator.cancel();
    return true;
  }

  private readerFor(session: PlayerSession): LazyBookReader {
    const { index, store, screen, devices } = session;
    return new LazyBookReader({
      renderer: this.parts.renderer,
      container: screen.overlay(),
      onFinished: (book) => markBookRead(book, store),
      onClosed: () => this.parts.bookClosed(index),
      own: { store, index, focus: false, keys: devices.keyboard },
    });
  }

  /**
   * **Straight after every child's controls are read** (`Game.tick`), before
   * her menus hear them and before anybody walks: a second child's open book
   * has this frame's controls, as player one's has hers in `Game`'s own
   * chain. Left and right turn a page, her jump or her use button presses
   * what she is on, her pause or back button shuts it. Nothing with one player.
   */
  control(dt: number): void {
    const { all } = this.sessions;
    for (let i = 1; i < all.length; i += 1) {
      const reader = this.others[i];
      if (!reader) continue;
      const { input, screen } = all[i]!;
      if (reader.isOpen) {
        // Her use button is the book's, and nothing in the park is hers to press, until it is shut.
        this.gives[i] ??= screen.takeControls({ press: () => reader.pressFocused() });
        if (input.justPressed('menu') || input.justPressed('cancel')) reader.leave();
        else {
          reader.steer(input.moveX, input.moveY);
          if (input.justPressed('jump')) reader.pressFocused();
        }
        input.silence();
      } else if (this.gives[i]) {
        this.gives[i]!();
        this.gives[i] = undefined;
      }
      // Its pages turn by the real clock, like player one's.
      reader.update(dt);
    }
  }

  /** Every open book, each over its own child's part of the screen, once the park's pictures are drawn. */
  render(renderer: WebGLRenderer): void {
    this.parts.bookReader.render(renderer);
    for (const reader of this.others) reader?.render(renderer);
  }

  dispose(): void {
    for (const reader of this.others) reader?.dispose();
    this.others.length = 0;
    for (const give of this.gives) give?.();
    this.gives.length = 0;
  }
}
