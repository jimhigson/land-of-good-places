import type { PerspectiveCamera, Vector3 } from 'three';
import type { Engine } from '../../core/Engine';
import { IsoCamera } from '../../core/IsoCamera';
import type { FrameContext } from '../../core/types';
import type { FramePath } from '../../entities/framePath';
import { AngledSplit, splitAsked } from './AngledSplit';
import { straightFlipped } from './angledRule';
import { RenderView } from './RenderView';
import { layoutViews, sameRequest, splitAxis, type ViewLayout, type ViewRect, type ViewRequest } from './ViewLayout';

const ONE: ViewRequest = { kind: 'one' };
const TWO: ViewRequest = { kind: 'two' };
const TWO_FLIPPED: ViewRequest = { kind: 'two', flipped: true };
const MERGED: ViewRequest = { kind: 'merged' };
const ANGLED: ViewRequest = { kind: 'angled' };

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
  addPlayer(follow: IsoCamera, own: () => PerspectiveCamera | null = () => null, split: 'straight' | 'angled' = splitAsked()): RenderView {
    const view = new RenderView(1, follow, own);
    this.views.length = 1;
    this.views.push(view);
    this.second = null;
    this.angle = split === 'angled' ? new AngledSplit() : null;
    this.lay();
    return view;
  }

  /**
   * **The angled split** (Jim, 1 Jan 2027: the line *"perpendicular to the
   * direction between the players"*), or null: one player, `?views=2`, or
   * `?split=straight`. `Together.ts` turns it each frame ({@link turn}).
   */
  angle: AngledSplit | null = null;

  /**
   * **A frame of the angled split's line**, before {@link arrange}: see
   * `AngledSplit.turn`. `rect` also when something here needs a rectangle
   * ({@link mapOpen}, {@link panelOpen}, {@link rectWanted}).
   */
  turn(wayX: number, wayY: number, known: boolean, rect: boolean, seen: boolean, fixed: boolean, dt: number): void {
    this.angle?.turn(this.engine.width, this.engine.height, wayX, wayY, known, rect || this.mapOpen || this.panelOpen || this.rectWanted, seen, fixed, dt);
  }

  /**
   * **Something of a child's needs her part of the screen to be a
   * rectangle** and is not one of the others said here ({@link mapOpen},
   * {@link panelOpen}): a selfie in her own half. The angled line turns
   * straight while it is. Said every frame by whoever owns those
   * (`game/menus/PlayerMenus.ts`).
   */
  rectWanted = false;

  /** The angled split while the screen is laid out by it: not while the line lies straight, nor in one picture. */
  get angled(): AngledSplit | null {
    return this.request.kind === 'angled' ? this.angle : null;
  }

  /** Whose part of the screen a place is in while the angled split is up, page pixels from the canvas's top-left corner; -1 when it is not (ask the rectangles). */
  angledOwner(x: number, y: number): number {
    return this.angle && this.request.kind === 'angled' ? this.angle.ownerAt(x, y) : -1;
  }

  /** Whether a place in picture `index`, in that picture's own pixels, is in its child's own part of the screen: always, but across the line of an angled split. */
  holds(index: number, x: number, y: number): boolean {
    const owner = this.angledOwner(x, y);
    return owner < 0 || owner === index;
  }

  /** The layout a straight split would have with these maps open, as the line lies now: for whoever must know where a map is about to go. */
  straightWith(maps: readonly [boolean, boolean]): ViewLayout {
    const { width, height } = this.engine;
    // Still turning straight: on the side it is turning to.
    return layoutViews(width, height, { kind: 'two', maps, flipped: this.angle !== null && straightFlipped(splitAxis(width, height), this.angle.angle) });
  }

  /** Two pictures as asked for now: a half each, or a half divided again for whoever has her map open. */
  private two: ViewRequest = TWO;
  /** {@link two} with the halves the other way round, made when it is first wanted. */
  private twoFlipped: ViewRequest | null = TWO_FLIPPED;

  /**
   * Whose map is open, player one's then player two's: her own half is
   * divided again the other way, her picture first and her map second (Jim,
   * 1 Jan 2027). Asked every frame and free unless it has changed.
   */
  setMaps(first: boolean, second: boolean): void {
    const now = this.two.kind === 'two' ? this.two.maps : undefined;
    if ((now?.[0] ?? false) === first && (now?.[1] ?? false) === second) return;
    this.two = first || second ? { kind: 'two', maps: [first, second] } : TWO;
    this.twoFlipped = first || second ? null : TWO_FLIPPED;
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
    if (this.views.length < 2) return;
    const { angle } = this;
    this.show(whole ? ONE : joined ? MERGED : angle && !angle.straight ? ANGLED : angle?.flipped ? this.flippedTwo() : this.two);
    if (angle && this.request.kind === 'angled') this.frameAngled(angle);
  }

  private flippedTwo(): ViewRequest {
    const maps = this.two.kind === 'two' ? this.two.maps : undefined;
    return (this.twoFlipped ??= maps ? { kind: 'two', maps, flipped: true } : TWO_FLIPPED);
  }

  /** Each picture of an angled screen, this frame: the box it is drawn in, and its child in the middle of her own part. */
  private frameAngled(angle: AngledSplit): void {
    const { width, height } = this.engine;
    angle.place(width, height);
    if (angle.revision !== this.angledAt) {
      this.angledAt = angle.revision;
      this.revision += 1;
    }
    for (let i = 0; i < 2; i += 1) {
      const { middle } = angle.regions[i]!;
      const weight = angle.weights[i]!;
      this.views[i]!.follow.homeFrame(((middle.x - width / 2) / (width / 2)) * weight, ((height / 2 - middle.y) / (height / 2)) * weight);
    }
  }
  private angledAt = -1;

  /** The second picture's camera follows her as her own does: straight after her own has moved. */
  follow(context: FrameContext, target: Vector3, velocity: Vector3, path: FramePath | undefined, height: number, flightHeight: number): void {
    const second = this.second;
    if (!second) return;
    if (second.focusPoint.distanceTo(target) > SECOND_VIEW_LOST) second.snapToPlayer(target);
    second.update(context, target, velocity, path, height, flightHeight);
  }

  private lay(): void {
    const { width, height } = this.engine;
    const { angle } = this;
    const angled = angle !== null && this.request.kind === 'angled';
    this.placed = layoutViews(width, height, this.request);
    if (angled) {
      // Each child's pane is the rectangle in her own corner: written over as the line turns, so one layout for as long as the screen is angled.
      angle.place(width, height);
      const whole: ViewRect = this.placed.views[0]!;
      this.parts = { views: [angle.regions[0].pane, angle.regions[1].pane], maps: [null, null], split: splitAxis(width, height), screen: whole };
    } else if (this.request.kind === 'merged') {
      this.parts = layoutViews(width, height, TWO);
    } else this.parts = this.placed;
    this.count = this.placed.views.length;
    this.revision += 1;
    const times = angled ? AngledSplit.frameTimes(width, height) : 1;
    for (let i = 0; i < this.views.length; i += 1) {
      const view = this.views[i]!;
      if (i < this.count) view.place(this.placed.views[i]!, times);
      view.clip = angled ? angle.regions[i]!.box : null;
      if (angle && !angled) view.follow.homeFrame(0, 0);
    }
  }
}
