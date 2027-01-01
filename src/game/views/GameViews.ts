import type { PerspectiveCamera, Vector3 } from 'three';
import type { Engine } from '../../core/Engine';
import { IsoCamera } from '../../core/IsoCamera';
import type { FrameContext } from '../../core/types';
import type { FramePath } from '../../entities/framePath';
import { RenderView } from './RenderView';
import { layoutViews, sameRequest, type ViewLayout, type ViewRequest } from './ViewLayout';

const ONE: ViewRequest = { kind: 'one' };
const TWO: ViewRequest = { kind: 'two' };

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
 * **What two players' screen does when the cat bus has let them off**: each
 * her own half at once (`'split'`), or one picture of both until they walk
 * apart (`'together'`). The arrival itself is always one picture. Jim is
 * being asked which (1 Jan 2027); {@link AFTER_ARRIVAL} is the answer until
 * he says, and `?afterArrival=together` on any link shows the other.
 */
export type AfterArrival = 'split' | 'together';
export const AFTER_ARRIVAL: AfterArrival = 'split';

/** `?afterArrival=split|together`: a developer's link, to look at each. {@link AFTER_ARRIVAL} without it. */
export function afterArrivalAsked(search: string = typeof location === 'undefined' ? '' : location.search): AfterArrival {
  const asked = new URLSearchParams(search).get('afterArrival');
  return asked === 'split' || asked === 'together' ? asked : AFTER_ARRIVAL;
}

/** How far apart two children let off together may walk before `'together'` gives each her own half, metres. */
export const TOGETHER_WITHIN = 7;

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
  /** Asked each frame while two players share one picture after their arrival: whether they are still close. Null otherwise. */
  private together: (() => boolean) | null = null;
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
    this.lay();
  }

  /**
   * A second player's picture, through her own follow camera: drawn beside
   * player one's from now on. `?views=2`'s second picture of player one
   * gives way to it.
   */
  addPlayer(follow: IsoCamera): RenderView {
    const view = new RenderView(1, follow, () => null);
    this.views.length = 1;
    this.views.push(view);
    this.second = null;
    this.lay();
    return view;
  }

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
   * book. None of those knows of a half yet, and each is one picture for
   * everybody when it does.
   */
  arrange(whole: boolean): void {
    if (this.together && !this.together()) this.together = null;
    if (this.views.length > 1) this.show(whole || this.together ? ONE : TWO);
  }

  /**
   * **The arrival two players rode in on has let them off.** Until now it
   * had the whole screen ({@link arrange}); from now on the screen is theirs:
   * a half each at once (`'split'`), or the one picture, through player one's
   * camera, for as long as `close` says they are near each other and split
   * for good once they are not (`'together'`).
   */
  afterArrival(mode: AfterArrival, close: () => boolean): void {
    this.together = mode === 'together' ? close : null;
  }

  /** The second picture's camera follows her as her own does: straight after her own has moved. */
  follow(context: FrameContext, target: Vector3, velocity: Vector3, path: FramePath | undefined, height: number, flightHeight: number): void {
    const second = this.second;
    if (!second) return;
    if (second.focusPoint.distanceTo(target) > SECOND_VIEW_LOST) second.snapToPlayer(target);
    second.update(context, target, velocity, path, height, flightHeight);
  }

  private lay(): void {
    this.placed = layoutViews(this.engine.width, this.engine.height, this.request);
    this.count = this.placed.views.length;
    this.revision += 1;
    for (let i = 0; i < this.count; i += 1) this.views[i]!.place(this.placed.views[i]!);
  }
}
