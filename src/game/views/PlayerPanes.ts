import '../../ui/playerPane.css';
import { playerColourCss } from '../session/playerColours';
import type { GameViews } from './GameViews';
import { paneBoxes, type PaneBox } from './paneBoxes';
import type { ViewRect } from './ViewLayout';

const NOWHERE: ViewRect = { x: 0, y: 0, width: 0, height: 0 };

/**
 * **A pane of the page over each player's own picture**, for what is hers
 * alone on the screen: her iris, her hop button, her purse, the badge that
 * points the way to the other child.
 *
 * Made only with two players. Each is a child of `#ui-root`, put where
 * `GameViews.layout` puts her picture and moved only when that changes
 * (`GameViews.revision`): nothing is written in a frame that has not changed
 * the layout. While one picture has the whole screen (a ride, a photo)
 * player one's pane is the whole screen and the others are put away. Two
 * children close enough to share one picture of the park, or aboard one
 * vehicle (`Together.ts`), keep a half each over it, so each child's buttons stay on her own side.
 *
 * Nothing that was on the screen with one player is moved into a pane:
 * `#ui-root` and all that is in it stay as they are.
 */
export class PlayerPanes {
  /** One for each player, player one's first. */
  readonly panes: readonly HTMLElement[];
  private boxes: readonly PaneBox[] = [];
  private placedAt = -1;

  constructor(root: HTMLElement, players: number) {
    const panes: HTMLElement[] = [];
    for (let index = 0; index < players; index += 1) {
      const pane = document.createElement('div');
      pane.className = 'player-pane';
      pane.dataset.player = String(index);
      pane.style.setProperty('--pane-colour', playerColourCss(index));
      pane.hidden = true;
      root.append(pane);
      panes.push(pane);
    }
    this.panes = panes;
  }

  /** Each frame: every pane where its picture is. Free unless the layout has changed since the last call. */
  place(views: GameViews): void {
    if (views.revision === this.placedAt) return;
    this.placedAt = views.revision;
    this.boxes = paneBoxes(views.panes);
    for (let index = 0; index < this.panes.length; index += 1) {
      const pane = this.panes[index]!;
      const box = this.boxes[index];
      pane.hidden = box === undefined;
      if (!box) continue;
      const { style, dataset } = pane;
      style.left = `${box.rect.x}px`;
      style.top = `${box.rect.y}px`;
      style.width = `${box.rect.width}px`;
      style.height = `${box.rect.height}px`;
      // Taller than it is wide: what is laid out by the page's shape is laid out by hers (`.player-pane[data-tall]`).
      dataset.tall = String(box.rect.height > box.rect.width);
      dataset.edgeTop = String(box.top);
      dataset.edgeRight = String(box.right);
      dataset.edgeBottom = String(box.bottom);
      dataset.edgeLeft = String(box.left);
    }
  }

  /** Whether player `index`'s pane is on the screen: not while another picture has the whole of it. */
  shown(index: number): boolean {
    return this.boxes[index] !== undefined;
  }

  /** Where player `index`'s pane is, page pixels from the canvas's top-left corner; nowhere while it is put away. */
  rect(index: number): ViewRect {
    return this.boxes[index]?.rect ?? NOWHERE;
  }

  dispose(): void {
    for (const pane of this.panes) pane.remove();
  }
}
