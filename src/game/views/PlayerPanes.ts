import '../../ui/playerPane.css';
import { playerColourCss } from '../session/playerColours';
import { buttonsAcross, CORNERS, hopPlace } from './angledRule';
import type { GameViews } from './GameViews';
import { paneBoxes, type PaneBox } from './paneBoxes';
import type { ViewRect } from './ViewLayout';

const NOWHERE: ViewRect = { x: 0, y: 0, width: 0, height: 0 };
/** How long a pane takes to go to another corner of the display, milliseconds: `ui/playerPane.css` moves it in the same time. */
const HOP_MS = 320;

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
 * children close enough to share one picture of the park (`Together.ts`)
 * keep a half each over it, so each child's buttons stay on her own side.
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
      this.shape(pane, views, index, box.rect);
    }
  }

  /**
   * On an angled screen (`AngledSplit.ts`) her pane is the rectangle in her
   * own corner of the display, and her part of the screen is more than
   * that: what must cover all of her picture (her iris) is told where her
   * part is, from her pane's own corner (`ui/playerPane.css`).
   */
  private shape(pane: HTMLElement, views: GameViews, index: number, rect: ViewRect): void {
    const angle = views.angled;
    const { style, dataset } = pane;
    if (!angle) {
      if (dataset.angled) {
        delete dataset.angled;
        delete dataset.moving;
        delete dataset.cornerRight;
        delete dataset.cornerDown;
        delete dataset.across;
        delete dataset.hop;
        style.removeProperty('--region-left');
        style.removeProperty('--region-top');
        style.removeProperty('--region-width');
        style.removeProperty('--region-height');
        style.removeProperty('--region-clip');
      }
      this.hops = -1;
      return;
    }
    const region = angle.regions[index];
    if (!region) return;
    // To another corner of the display: eased there, and only then (while the line turns the pane keeps up with it).
    if (dataset.angled && this.hops >= 0 && angle.hops !== this.hops) {
      dataset.moving = 'true';
      clearTimeout(this.settles[index]);
      this.settles[index] = setTimeout(() => delete pane.dataset.moving, HOP_MS);
    }
    if (index === this.panes.length - 1) this.hops = angle.hops;
    dataset.angled = 'true';
    // Which corner of the display it is in: her purse and her row go to that corner of it (`ui/playerPane.css`).
    const [across, down] = CORNERS[Math.max(0, region.corner)]!;
    dataset.cornerRight = String(across === 1);
    dataset.cornerDown = String(down === 1);
    // And how many of her buttons go side by side there, and which side her hop button is.
    dataset.across = String(buttonsAcross(rect.width, down === 1));
    dataset.hop = hopPlace(region.corner, rect);
    const { box, points, count } = region;
    style.setProperty('--region-left', `${box.x - rect.x}px`);
    style.setProperty('--region-top', `${box.y - rect.y}px`); // flat-ok: pixels on the screen.
    style.setProperty('--region-width', `${box.width}px`);
    style.setProperty('--region-height', `${box.height}px`);
    let clip = 'polygon(';
    for (let i = 0; i < count; i += 1) clip += `${i ? ', ' : ''}${(points[2 * i]! - box.x).toFixed(1)}px ${(points[2 * i + 1]! - box.y).toFixed(1)}px`;
    style.setProperty('--region-clip', `${clip})`);
  }
  private hops = -1;
  private readonly settles: (ReturnType<typeof setTimeout> | undefined)[] = [];

  /** Whether player `index`'s pane is on the screen: not while another picture has the whole of it. */
  shown(index: number): boolean {
    return this.boxes[index] !== undefined;
  }

  /** Where player `index`'s pane is, page pixels from the canvas's top-left corner; nowhere while it is put away. */
  rect(index: number): ViewRect {
    return this.boxes[index]?.rect ?? NOWHERE;
  }

  dispose(): void {
    for (const timer of this.settles) clearTimeout(timer);
    for (const pane of this.panes) pane.remove();
  }
}
