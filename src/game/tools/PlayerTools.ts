import type { Shopping } from '../../Shopping';
import type { CuteODex } from '../../ui/CuteODex';
import type { World } from '../../world/World';
import type { PlayerSessions } from '../session/PlayerSessions';
import type { GameViews } from '../views/GameViews';
import type { Booths } from '../stalls/booths';
import { KeebCabinet, type CabinetParts } from './keebCabinet';
import { Readers, type ReadersParts } from './readers';
import { ShirtDrawing, type ShirtParts } from './shirtDrawing';
import { StoryCameras } from './storyCameras';

/** What of the game the tools are opened in. `Game` is one. */
export interface ToolsHost {
  readonly views: GameViews;
  readonly shopping: Shopping;
  readonly sessions: PlayerSessions;
  readonly world: World;
  readonly booths: Booths;
  readonly cuteODex: CuteODex;
}

/** What `Game` alone can do for them. */
export type ToolsParts = ShirtParts &
  Omit<CabinetParts, 'reading'> &
  Omit<ReadersParts, 'bookClosed'> & {
    /** The Cute-o-dex of a child who is not player one, or null (`game/menus/PlayerMenus.ts`). */
    dexOf(index: number): CuteODex | null;
  };

/**
 * **A child's own tools, in her own half** (Jim, 1 Jan 2027: *"both players
 * should be able to do everything in their split"*, and what one child opens
 * never stops the other): a shop's list, a book, the T-shirt she draws.
 *
 * Each tool is its own owner's; this is where the game is told about them
 * together. While any is open the two children are not one picture
 * (`GameViews.toolOpen`, asked by `views/Together.ts`): it is over her own
 * half, and the other child must not be standing under it.
 */
export class PlayerTools {
  /** Drawing her own T-shirt: at the shirt stall, from her wardrobe. */
  readonly shirt: ShirtDrawing;

  /** Each child's own book reader. */
  readonly books: Readers;
  /** The arcade's Keeb-Kerb cabinet, and each child's keychain from it. */
  readonly cabinet: KeebCabinet;
  /** A second child's own story camera; null with one player. */
  private readonly stories: StoryCameras | null;

  constructor(host: ToolsHost, parts: ToolsParts) {
    const { sessions, world, views } = host;
    this.shirt = new ShirtDrawing(sessions, parts);
    this.books = new Readers(sessions, { ...parts, bookClosed: (index) => parts.dexOf(index)?.refresh() });
    // "Read it again!" in a second child's own Cute-o-dex opens her own reader, and its prize waits for her own book.
    for (let i = 1; i < sessions.all.length; i += 1) {
      parts.dexOf(i)?.setBookReader({ open: (bookId) => this.books.open(bookId, world.players.at(i) ?? undefined), isOpen: () => this.books.of(i)?.isOpen ?? false });
    }
    this.cabinet = new KeebCabinet(host, { ...parts, reading: (index) => this.books.of(index)?.isOpen ?? false });
    this.stories = sessions.shared ? new StoryCameras(sessions, world.players, world.library, world.physics) : null;
    views.tools.push(() => host.shopping.listOpen);
    views.tools.push(() => this.shirt.anyOpen);
    views.tools.push(() => this.books.anyOpen);
  }

  /**
   * **Straight after every child's controls are read** (`Game.tick`), before
   * her menus hear them and before anybody walks: what a second child has
   * open has this frame's controls. Nothing with one player.
   */
  control(dt: number): void {
    if (!this.stories) return;
    this.books.control(dt);
    this.stories.update(dt);
  }

  dispose(): void {
    this.books.dispose();
  }
}
