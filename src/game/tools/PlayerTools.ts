import type { Shopping } from '../../Shopping';
import type { PlayerSessions } from '../session/PlayerSessions';
import type { GameViews } from '../views/GameViews';
import { ShirtDrawing, type ShirtParts } from './shirtDrawing';

/** What of the game the tools are opened in. `Game` is one. */
export interface ToolsHost {
  readonly views: GameViews;
  readonly shopping: Shopping;
  readonly sessions: PlayerSessions;
}

/** What `Game` alone can do for them. */
export type ToolsParts = ShirtParts;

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

  constructor(host: ToolsHost, parts: ToolsParts) {
    this.shirt = new ShirtDrawing(host.sessions, parts);
    host.views.tools.push(() => host.shopping.listOpen);
    host.views.tools.push(() => this.shirt.anyOpen);
  }
}
