import type { PerspectiveCamera, Vector3 } from 'three';
import type { Engine } from '../../core/Engine';
import { IsoCamera } from '../../core/IsoCamera';
import type { FrameContext } from '../../core/types';
import type { FramePath } from '../../entities/framePath';
import { RenderView } from './RenderView';
import { layoutViews, sameRequest, type ViewLayout, type ViewRequest } from './ViewLayout';

const ONE: ViewRequest = { kind: 'one' };
const TWO: ViewRequest = { kind: 'two' };
const MERGED: ViewRequest = { kind: 'merged' };

/** The second picture's zoom under `?views=2`: further out than her own, so the two are plainly different pictures. */
const SECOND_VIEW_ZOOM = 0.6;
/** The second follow camera is put straight on her when it is left this far behind, metres: she has gone through a door. */
const SECOND_VIEW_LOST = 12;

/**
 * **`?views=2`: two pictures of the one park, before there is a second
 * player.** A developer's link, like `/view` and `?perf=1`: it is how the cost
 * of a second picture is measured and how the split is looked at, and nothing
 * a child can press turns it on.
 */
export function viewsAsked(search: string = typeof location === 'undefined' ? '' : location.search): number {
  return new URLSearchParams(search).get('views') === '2' ? 2 : 1;
}

/**
 * **`?viewDetail=canvas`: the control for measuring what a smaller picture
 * saves.** Each view chooses how finely things are drawn by its own height
 * (`core/detail.ts`), so a half-height picture is drawn coarser. With this,
 * every view chooses by the whole canvas's height instead, as if it did not
 * know it was small: the same two pictures, and the difference in triangles
 * is what the level of detail is worth. A developer's link, like the one above.
 */
export function viewDetailByCanvas(search: string = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('viewDetail') === 'canvas';
}

/**
 * **The screen's pictures, and where each goes** (`ViewLayout.ts` has the
 * arithmetic). The one owner of how many pictures of the park the frame
 * draws: one for one player; two side by side, player one's first.
 *
 * Nothing here draws. The frame asks for its views in order
 * (`game/render/ParkRender.ts`) and draws each through {@link RenderView.camera}.
 */
export class GameViews {
  private readonly engine: Engine;
  /** Every view there is, player one's first. Only the first {@link count} are drawn. */
  private readonly views: RenderView[];
  private request: ViewRequest = ONE;
  private placed: ViewLayout;
  /** `?views=2`: a second picture of the one player, through a follow camera of its own. */
  private second: IsoCamera | null;
  /** Where each player's own part of the screen is, for what is laid over the pictures: {@link placed}, but a half each while two share one picture. */
  private parts: ViewLayout;
  /** How many pictures the frame draws. */
  count = 1;
  /** Goes up whenever {@link layout} changes: what is laid over the pictures (`PlayerPanes.ts`) is placed again only then. */
  revision = 0;
  /** Each view chooses its level of detail by its own height; false only under `?viewDetail=canvas`. */
  readonly detailByView = !viewDetailByCanvas();

  /**
   * `follow` is player one's follow camera, and `own` whatever has her
   * picture instead of it (a ride, a photo), or null.
   */
  constructor(engine: Engine, follow: IsoCamera, own: () => PerspectiveCamera | null, twoOfOne: boolean = viewsAsked() === 2) {
    this.engine = engine;
    this.views = [new RenderView(0, follow, own)];
    this.second = twoOfOne ? new IsoCamera() : null;
    if (this.second) {
      this.second.snapZoomTarget(SECOND_VIEW_ZOOM);
      this.views.push(new RenderView(1, this.second, () => null));
    }
    this.placed = layoutViews(engine.width, engine.height, ONE);
    this.parts = this.placed;
    this.lay();
  }

  /**
   * A second player's picture, through her own follow camera: drawn beside
   * player one's from now on. `?views=2`'s second picture of player one
   * gives way to it. `own`: whatever has her picture instead of her follow
   * camera (her own camera claim, `ActorScreen.claimCamera`), or null.
   */
  addPlayer(follow: IsoCamera, own: () => PerspectiveCamera | null = () => null): RenderView {
    const view = new RenderView(1, follow, own);
    this.views.length = 1;
    this.views.push(view);
    this.second = null;
    this.lay();
    return view;
  }

  /** Two pictures as asked for now: a half each, or a half divided again for whoever has her map open. */
  private two: ViewRequest = TWO;

  /**
   * Whose map is open, player one's then player two's: her own half is
   * divided again the other way, her picture first and her map second (Jim,
   * 1 Jan 2027). Asked every frame and free unless it has changed.
   */
  setMaps(first: boolean, second: boolean): void {
    const now = this.two.kind === 'two' ? this.two.maps : undefined;
    if ((now?.[0] ?? false) === first && (now?.[1] ?? false) === second) return;
    this.two = first || second ? { kind: 'two', maps: [first, second] } : TWO;
  }

  /** A child has her map open: the two are not one picture while she has. */
  get mapOpen(): boolean {
    return this.two !== TWO;
  }

  /**
   * **A child has something of her own open over her own half** (her
   * Cute-o-dex, its prize, her face paint picker): the two are not one picture while she has, or it
   * would lie over half of a picture both are in, and the other child could
   * be standing under it. Said every frame by whoever owns those
   * (`game/menus/PlayerMenus.ts`).
   */
  panelOpen = false;

  /** More than one picture is on the screen. */
  get split(): boolean {
    return this.count > 1;
  }

  /** The `index`th picture drawn, player one's being 0. */
  at(index: number): RenderView {
    return this.views[index]!;
  }

  /** Where everything is, for whoever else must agree with the drawing: a pointer, a HUD. */
  get layout(): ViewLayout {
    return this.placed;
  }

  /**
   * Two players are in one picture over the whole screen: close enough on
   * foot to share it (`Together.ts`). Not {@link split}, and not one picture
   * because something else has the screen.
   */
  get joined(): boolean {
    return this.request.kind === 'merged';
  }

  /**
   * Where each player's own part of the screen is, for her buttons and her
   * purse: {@link layout}, except that two players in one picture still have
   * a half of the screen each over it.
   */
  get panes(): ViewLayout {
    return this.parts;
  }

  /**
   * **Whose side of the screen a place is on**, in canvas pixels, while one
   * picture has the whole of it and there are two players: the half that
   * would be hers were it split. -1 where that is not so (one player, or the
   * screen is shared out already and {@link layout} says whose is whose).
   * A finger there is still that child's (`session/pointerViews.ts`).
   */
  sideAt(x: number, y: number): number {
    if (this.count !== 1 || this.views.length < 2 || this.second !== null) return -1;
    const sides = (this.sides ??= layoutViews(this.engine.width, this.engine.height, TWO)).views;
    for (let i = 0; i < sides.length; i += 1) {
      const rect = sides[i]!;
      if (x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height) return i;
    }
    return -1;
  }

  /** The two halves of the screen as it is now, whatever is drawn: made when first asked after a change of size. */
  private sides: ViewLayout | null = null;

  /** The canvas has changed size. */
  resize(): void {
    this.lay();
  }

  /**
   * What the screen is to show from now on. Asked every frame and free
   * unless the answer has changed. Two pictures need two views: until there
   * is a second player there is only `?views=2`'s.
   */
  show(request: ViewRequest): void {
    const wanted = request.kind === 'two' && this.views.length < 2 ? ONE : request;
    if (sameRequest(wanted, this.request)) return;
    this.request = wanted;
    this.lay();
  }

  /**
   * Each frame, before the cameras move, where there are two views (a second
   * player's, or `?views=2`'s): two pictures, unless something has the
   * `whole` screen — a ride's camera or a photo's, a curtain game, an open
   * book — or two players on foot are `joined` in one picture of them both
   * (`Together.ts` says when). None of the first knows of a half yet, and
   * each is one picture for everybody when it does.
   */
  arrange(whole: boolean, joined = false): void {
    if (this.views.length > 1) this.show(whole ? ONE : joined ? MERGED : this.two);
  }

  /** The second picture's camera follows her as her own does: straight after her own has moved. */
  follow(context: FrameContext, target: Vector3, velocity: Vector3, path: FramePath | undefined, height: number, flightHeight: number): void {
    const second = this.second;
    if (!second) return;
    if (second.focusPoint.distanceTo(target) > SECOND_VIEW_LOST) second.snapToPlayer(target);
    second.update(context, target, velocity, path, height, flightHeight);
  }

  private lay(): void {
    this.sides = null;
    this.placed = layoutViews(this.engine.width, this.engine.height, this.request);
    this.parts = this.request.kind === 'merged' ? layoutViews(this.engine.width, this.engine.height, TWO) : this.placed;
    this.count = this.placed.views.length;
    this.revision += 1;
    for (let i = 0; i < this.count; i += 1) this.views[i]!.place(this.placed.views[i]!);
  }
}
