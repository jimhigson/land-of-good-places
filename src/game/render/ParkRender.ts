import { Vector2, type Camera, type PerspectiveCamera } from 'three';
import { VIEWMODEL_LAYER } from '../../core/constants';
import { setPictureHeight } from '../../core/detail';
import { inkPassOf, renderInked } from '../../core/inkPass';
import { drawing } from '../../core/pictureView';
import { standInFor } from '../../core/sceneStandIn';
import { shutIn } from '../../core/shutIn';
import type { ViewWarmup } from '../../core/viewWarmup';
import { skyViewFor } from '../../world/Sky';
import { spaceStem } from '../../world/occupied';
import { SPACE_GARDEN } from '../../world/spaces';
import type { RenderView } from '../views/RenderView';
import { addViewScope, enterViewScopes, leaveViewScopes } from '../views/viewScope';
import { pictureSpace, worldScope } from '../views/worldScope';
import { clearBlack } from './clearBlack';
import { RegionKeep } from './regionKeep';
import type { RenderHost } from './RenderHost';
import { noteView, noteViewThrough } from './viewNotes';
import { warmPasses } from './warmPasses';

/**
 * **How a frame is drawn**: the order of its passes, and whether it is drawn
 * at all. Moved out of `Game`, which says when; this says how.
 *
 * ## One picture, or one for each player
 *
 * With one view (`game/views/GameViews.ts`) the frame is one picture over the
 * whole canvas, drawn exactly as it always was: {@link render} takes the old
 * path and nothing below the line "more than one picture" runs.
 *
 * With more, each view is drawn in turn, whole, into its own rectangle of the
 * one canvas ({@link drawViews}). What is the frame's is done once: the hotel
 * telly's picture, before any view; the mist's flow, which steps by the clock
 * whichever view asks first; the culler's filing and its watch on the hinges.
 * Everything else in {@link park} is one view's and is done for each.
 */
export class ParkRender {
  private readonly host: RenderHost;
  /** A selfie's picture has only the middle of the screen, and it is black beside it ({@link drawBetweenBands}). */
  private banded = false;
  /** {@link band} has laid the sky out for one view's selfie since the last {@link leave}. */
  private skyBanded = false;
  /**
   * What each view of the last frame cost, in draw calls and triangles, by
   * its index: for `?perf=1`, whose probe is what stops the renderer
   * forgetting its counts at every pass. Nothing is counted without it, and
   * nothing with one view, whose cost is the frame's.
   */
  readonly viewCosts: { draws: number; triangles: number }[] = [];

  /** Two players' angled split: player two's part of the screen, kept while player one's picture is drawn over its own box (`regionKeep.ts`). Made on the first angled frame. */
  private keep: RegionKeep | null = null;

  private readonly part = new Float32Array(4);
  /** While one picture of an angled screen is drawn: the way across the line to the other child's side, the page's own axes. */
  private hidden: { x: number; y: number } | null = null;
  private readonly hiddenWay = { x: 0, y: 0 };

  /** {@link worldScope} has been added: on the first frame of more than one picture, and never with one. */
  private scoped = false;

  constructor(host: RenderHost) {
    this.host = host;
  }

  /**
   * The picture being drawn is lit differently from player one's, so the
   * renderer is handed the scene's stand-in for it and keeps that picture's
   * light counts apart from hers (`core/sceneStandIn.ts`).
   */
  private throughStandIn = false;

  /**
   * What makes the one scene each picture's own in turn (`views/worldScope.ts`),
   * added the first time there is more than one picture, and the stand-in the
   * renderer draws a differently lit picture through. Never with one player.
   */
  private scope(): void {
    if (this.scoped) return;
    this.scoped = true;
    addViewScope(worldScope(this.host));
    const { renderer, scene } = this.host.engine;
    const standIn = standInFor(scene);
    const draw = renderer.render;
    renderer.render = (what, camera) => draw.call(renderer, this.throughStandIn && what === scene ? standIn : what, camera);
  }

  /** A picture being taken, for this one draw ({@link picture}). */
  picturing: PerspectiveCamera | null = null;
  /** How tall that picture is, pixels. */
  pictureTall = 1;

  /**
   * **The park through `camera`, this once, as a picture of its own** `width`
   * by `height` pixels, `exposure` times as bright: a selfie's photo, a
   * T-shirt's portrait. `sameShadows`: with those of the last one.
   *
   * `index` is whose picture it is (`game/views/`). With one picture on the
   * screen it is drawn exactly as the screen is. With more, or for a child
   * who is not player one, it is drawn as her own half is: her own place,
   * lit as that is, with what is hers alone in it and nothing of the other
   * child's ({@link pictureAs}).
   */
  picture(camera: PerspectiveCamera, width: number, height: number, exposure: number, sameShadows = false, index = 0): HTMLCanvasElement {
    const { host } = this;
    const { renderer } = host.engine;
    const { autoUpdate } = renderer.shadowMap;
    const screen = renderer.getSize(new Vector2());
    const ratio = renderer.getPixelRatio();
    const before = this.picturing;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    this.picturing = camera;
    this.pictureTall = height;
    // The canvas's own pixels only, not its size on the page. The screen is
    // drawn again before the browser shows anything.
    renderer.setDrawingBufferSize(width, height, 1);
    const usual = renderer.toneMappingExposure;
    renderer.toneMappingExposure = usual * exposure;
    if (sameShadows) renderer.shadowMap.autoUpdate = false;
    try {
      host.sky.setAspect(width / height);
      host.sky.setPicture(1, 1);
      if (host.views.split || index > 0) this.pictureAs(index, camera, width, height);
      else {
        host.sky.setView(skyViewFor(camera, host.camera.forward));
        this.draw(host.miniGames.hidesPark ? camera : this.noteView());
      }
      canvas.getContext('2d')?.drawImage(renderer.domElement, 0, 0, width, height);
    } finally {
      renderer.shadowMap.autoUpdate = autoUpdate;
      renderer.toneMappingExposure = usual;
      renderer.setDrawingBufferSize(screen.x, screen.y, ratio);
      host.sky.setAspect(host.engine.aspect);
      this.picturing = before;
    }
    return canvas;
  }

  /** One picture through `camera` over the whole of a buffer `width` by `height`, drawn as picture `index` of the screen is. */
  private pictureAs(index: number, camera: PerspectiveCamera, width: number, height: number): void {
    const { host } = this;
    if (host.covered()) return;
    const view = host.views.at(Math.min(index, host.views.count - 1));
    const { renderer } = host.engine;
    this.scope();
    try {
      drawing.view = view.index;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
      setPictureHeight(height);
      const { follow } = view;
      host.sky.setParallax(follow.skyAnchor.x, follow.skyAnchor.y, follow.viewHalfHeight);
      host.sky.setView(skyViewFor(camera, follow.forward));
      host.world.dayNight.placeSkyDiscs();
      enterViewScopes(view);
      noteViewThrough(host, camera, height, index === 0, false, index, host.positionOf(index), pictureSpace(host, index) === SPACE_GARDEN);
      this.throughStandIn = this.litApart(index);
      this.park(camera, true, false, index);
    } finally {
      this.throughStandIn = false;
      this.leave();
    }
  }

  /** Whether picture `index` is of another building than player one's: another set of lights. */
  private litApart(index: number): boolean {
    const { host } = this;
    return index > 0 && spaceStem(pictureSpace(host, index)) !== spaceStem(pictureSpace(host, 0));
  }

  /** What the draw tells the simulation about the camera it is about to draw through (`viewNotes.ts`). */
  noteView(): PerspectiveCamera {
    return noteView(this.host);
  }

  /**
   * This frame's draw, through the game's `RevealHold`: drawn as ever, unless
   * a cover is up over a view that is not warm yet, in which case nothing is
   * drawn and the canvas keeps its last picture under the cover. The scene
   * and camera handed over are exactly the ones {@link draw} renders the park
   * with; a curtain game that hides the park has no park view to warm.
   */
  render(): void {
    const { host } = this;
    const parkDrawn = !host.miniGames.hidesPark;
    // More than one picture of the park: each in turn. (A curtain game that
    // hides the park is one picture of its own, whatever the park's are;
    // but with two players it is one child's, in her picture, and the park is the other's.)
    if ((parkDrawn || host.booths.each) && host.views.split) {
      host.revealHold.frame(this.warmViews, this.drawViews);
      return;
    }
    // The crowd is culled for this camera before the hold, so a warm-up
    // collects exactly the crowd the draw would draw (`noteView`).
    const camera = parkDrawn ? this.noteView() : host.view();
    // A curtain game that hides the park is the view behind its own cover.
    host.revealHold.frame(parkDrawn ? (warmup) => warmPasses(host, warmup, camera) : (warmup) => host.miniGames.warm(warmup), () => this.drawBetweenBands(camera));
  }

  /** {@link draw}, only as much of the screen as a selfie's picture has, and black on both sides of it. */
  drawBetweenBands(camera: Camera): void {
    const { renderer, width, height } = this.host.engine;
    const between = this.host.between();
    const across = Math.round(width * (between?.wide ?? 1));
    const tall = Math.round(height * (between?.tall ?? 1));
    if (across >= width && tall >= height) return this.draw(camera);
    renderer.setScissor(Math.round((width - across) / 2), Math.round((height - tall) / 2), across, tall);
    renderer.setScissorTest(true);
    this.banded = true;
    try {
      this.draw(camera);
    } finally {
      this.banded = false;
      renderer.setScissorTest(false);
    }
  }

  /**
   * The frame drawn again at once, outside the loop and whatever a cover is
   * doing: the canvas has just changed size, which cleared it.
   */
  redraw(): void {
    if (this.host.views.split) this.drawViews();
    else this.drawBetweenBands(this.noteView());
  }

  /** One picture over the whole canvas through `camera`, and whatever is over it. */
  draw(camera: Camera): void {
    // Covered from edge to edge: the canvas keeps its last picture.
    if (this.host.covered()) return;
    this.park(camera, true);
    this.over();
  }

  // --- more than one picture ------------------------------------------------

  /**
   * Every view, whole, each in its own rectangle. **Player one's is drawn
   * last**: what a draw chooses for its camera stays written in the scene
   * afterwards (who of the crowd is packed, the haze, the sun's shadow box,
   * what is shut out of a closed room), and the simulation between frames
   * finds there what it always has, hers.
   *
   * A class field, made once: the frame makes no closure to hand the hold.
   */
  private readonly drawViews = (): void => {
    const { host } = this;
    if (host.covered()) return;
    const { views } = host;
    // The telly's picture is the frame's, not a view's: once, into its own
    // target, and before any view has made its choices. Its park tour makes
    // choices of its own for its own camera.
    const { info } = host.engine.renderer;
    host.world.hotel.renderTv(host.engine.renderer);
    this.scope();
    let othersSeeOut = false;
    // An angled screen: each picture is drawn over the box round its child's part, and the boxes overlap.
    const angle = views.angled;
    const keep = angle ? (this.keep ??= new RegionKeep()) : null;
    // Whatever a picture's draw throws, the scene is left the frame's own: nothing between frames may find a picture's mask.
    try {
      for (let i = views.count - 1; i >= 0; i -= 1) {
        const view = views.at(i);
        const draws = info.render.calls;
        const triangles = info.render.triangles;
        this.enter(view);
        this.band(view, host.betweenOf?.(i) ?? null);
        noteViewThrough(host, view.camera, view.rect.height, i === 0, view.ownCamera === null, i, host.positionOf(i), pictureSpace(host, i) === SPACE_GARDEN);
        if (i > 0 && !shutIn.nothingOutside) othersSeeOut = true;
        // This child's curtain game, with two players: over her picture of the park, or in place of it.
        const booth = host.booths.each ? host.booths.at(i) : null;
        if (booth?.hidesPark) host.engine.renderer.clear(true, true, true);
        else {
          this.throughStandIn = this.litApart(i);
          if (angle) {
            // Player one's side is against the line's way, player two's along it: each picture shuts the other's.
            const to = i === 0 ? 1 : -1;
            this.hiddenWay.x = to * Math.cos(angle.angle);
            this.hiddenWay.y = to * Math.sin(angle.angle);
            this.hidden = this.hiddenWay;
          }
          this.park(view.camera, false, i !== views.count - 1, i);
          this.hidden = null;
          this.throughStandIn = false;
        }
        this.banded = false;
        booth?.render(host.engine.renderer, i === 0 ? host.photoView() : null);
        // Only while something keeps the counts from one pass to the next (`core/perfProbe.ts`).
        if (!info.autoReset) {
          const cost = (this.viewCosts[i] ??= { draws: 0, triangles: 0 });
          cost.draws = info.render.calls - draws;
          cost.triangles = info.render.triangles - triangles;
        }
        // Player two's is kept before player one's is drawn over its own box.
        if (keep && i === 1) keep.save(host.engine.renderer, view.clipBuffer);
      }
      // And her own side of the line put back, whatever player one's picture left there.
      if (keep && angle && views.count > 1) keep.restore(host.engine.renderer, views.at(1).clipBuffer, Math.cos(angle.angle), Math.sin(angle.angle));
    } finally {
      this.throughStandIn = false;
      this.hidden = null;
      this.banded = false;
      shutIn.othersSeeOut = othersSeeOut;
      this.leave();
    }
    this.over();
  };

  /**
   * A selfie in one child's own half: only the middle of her picture is
   * drawn, `between` of its width and height, and it is black beside it, as
   * {@link drawBetweenBands} does for the whole screen. Null: all of it.
   */
  private band(view: RenderView, between: { readonly wide: number; readonly tall: number } | null): void {
    const { host } = this;
    // Nothing of the sky's is touched in a frame with no selfie in any half.
    if (!between && !this.skyBanded) return;
    this.skyBanded = true;
    host.sky.setPicture(between?.wide ?? 1, between?.tall ?? 1);
    if (!between || (between.wide >= 1 && between.tall >= 1)) return;
    const { renderer, height } = host.engine;
    const { rect } = view;
    const across = Math.round(rect.width * between.wide);
    const tall = Math.round(rect.height * between.tall);
    renderer.setScissor(rect.x + Math.round((rect.width - across) / 2), height - rect.y - rect.height + Math.round((rect.height - tall) / 2), across, tall);
    this.banded = true;
  }

  /** Every view's passes, handed to a cover's warm-up: what {@link drawViews} is about to draw. */
  private readonly warmViews = (warmup: ViewWarmup): void => {
    const { host } = this;
    const { views } = host;
    this.scope();
    try {
      for (let i = views.count - 1; i >= 0; i -= 1) {
        const view = views.at(i);
        this.enter(view);
        // The crowd this view's camera sees, so the warm-up collects the crowd its draw will draw.
        noteViewThrough(host, view.camera, view.rect.height, i === 0, view.ownCamera === null, i, host.positionOf(i), pictureSpace(host, i) === SPACE_GARDEN);
        warmPasses(host, warmup, view.camera, i);
      }
    } finally {
      this.leave();
    }
  };

  /**
   * Everything that is one view's, set for `view` before anything is chosen
   * or drawn for it: its part of the canvas, which of each pass's own
   * pictures it has, how tall the picture is (things are drawn as finely as
   * they are big in *this* picture, `core/detail.ts`), and the sky as this
   * view sees it.
   */
  private enter(view: RenderView): void {
    const { host } = this;
    const { renderer, width, height } = host.engine;
    drawing.view = view.index;
    view.aim(renderer, width, height);
    // An angled screen's picture is drawn only over the box round its child's part: only what is in that box is chosen.
    const { clip, rect } = view;
    if (clip) {
      const part = this.part;
      part[0] = ((clip.x - rect.x) / rect.width) * 2 - 1;
      part[2] = ((clip.x + clip.width - rect.x) / rect.width) * 2 - 1;
      part[1] = 1 - ((clip.y + clip.height - rect.y) / rect.height) * 2;
      part[3] = 1 - ((clip.y - rect.y) / rect.height) * 2; // flat-ok: pixels on the screen.
      drawing.part = part;
    } else drawing.part = null;
    setPictureHeight(host.views.detailByView ? view.rect.height : height);
    host.sky.setAspect(view.rect.width / Math.max(1, view.rect.height));
    this.pointSky(view);
    // Whatever else is one view's (`views/viewScope.ts`), after everything above is this view's.
    enterViewScopes(view);
  }

  /** The whole canvas again, one picture, and the sky as player one sees it: as a frame with one view finds things. */
  private leave(): void {
    // First, while the renderer and the sky are still the last view's: each scope puts its own back.
    leaveViewScopes();
    const { host } = this;
    const { renderer, width, height, aspect } = host.engine;
    drawing.view = 0;
    drawing.part = null;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    setPictureHeight(height);
    host.sky.setAspect(aspect);
    if (this.skyBanded) {
      // As a frame with one picture left it: player one's selfie's, or the whole of it.
      this.skyBanded = false;
      const between = host.between();
      host.sky.setPicture(between?.wide ?? 1, between?.tall ?? 1);
    }
    this.pointSky(host.views.at(0));
  }

  /** The sky slides with where this view's camera stands and turns with where it points, and the sun and moon go where it sees them. */
  private pointSky(view: RenderView): void {
    const { sky, world } = this.host;
    const { follow } = view;
    sky.setParallax(follow.skyAnchor.x, follow.skyAnchor.y, follow.viewHalfHeight);
    sky.setView(skyViewFor(view.ownCamera, follow.forward));
    world.dayNight.placeSkyDiscs();
  }

  // --- one picture ----------------------------------------------------------

  /** What is drawn over the park and over every view of it: a curtain game or its curtain, and an open book. */
  private over(): void {
    const { host } = this;
    // Each child's own was drawn in her picture (`drawViews`).
    if (!(host.booths.each && host.views.split)) host.miniGames.render(host.engine.renderer, host.photoView());
    // A library book, open over everything else — its own scene and camera,
    // on a cleared depth buffer, in front of its own dim vignette.
    host.bookReader.render(host.engine.renderer);
  }

  /**
   * One picture of the park through `camera`, into whatever part of the
   * canvas the renderer is pointed at.
   *
   * `telly`: the hotel telly's picture is drawn here too, as it is with one
   * view. `again`: a view of this frame has been drawn already, so what is
   * the frame's own is not done twice (`ItemCull.apply`). `picture`: with
   * more than one picture on the screen, which this is; not given with one.
   */
  private park(camera: Camera, telly: boolean, again = false, picture = -1): void {
    const { host } = this;
    const { world } = host;
    // A curtain game has the screen in place of the park. Not one picture of several: a child's game is in her own (`drawViews`).
    const gameHasIt = host.miniGames.hidesPark && !(host.booths.each && picture >= 0);
    const { renderer, scene } = host.engine;
    // One picture: the park is under it while the park is drawn. One of several: while its own child is in the park.
    const ofPark = picture < 0 ? world.parkDrawn : pictureSpace(host, picture) === SPACE_GARDEN;
    // Not until the warm-up has readied it with the rest of the park.
    if (host.parkWarmup.ready && (picture < 0 || ofPark)) world.castleShow.showFor(camera, picture >= 0);
    // The suite telly's picture, into its own target, before anything is
    // drawn to the screen — so it is this frame's picture on the glass.
    if (telly && !gameHasIt) world.hotel.renderTv(renderer);
    // With the ink line on, clearing waits until its hidden picture is taken
    // (`InkPass.render`): nothing touches the screen before then. The sky is
    // drawn after everything solid, where that has left room.
    const inked = !gameHasIt;
    if (!inked) {
      if (this.banded) clearBlack(renderer);
      renderer.clear(true, true, true);
    }
    // A mini-game paints its own sky, so the park's passes are skipped entirely
    // while one is on screen — the frame costs no more than it would at home.
    if (!gameHasIt) {
      // Mist and rays go over the lines, from the same picture of how far
      // everything is; what they draw for themselves goes in before the screen.
      const pass = inkPassOf(renderer);
      const air = pass !== null && world.layAir(!shutIn.nothingOutside);
      if (pass) pass.keepFar = air;
      const backdrop = (): void => {
        world.water.beforeScreen(renderer, scene, camera);
        if (pass?.depth) world.ferrisWheel.beforeAir(renderer, camera as PerspectiveCamera, pass.depth);
        if (air && pass.depth) world.beforeAir(renderer, camera as PerspectiveCamera, pass.depth);
        if (inked) {
          // Behind shut doors it is dark: no sky, and none of the canvas's own colour in a crack.
          if (this.banded || shutIn.nothingOutside) clearBlack(renderer);
          renderer.clear(!shutIn.nothingOutside, true, true);
          // An angled screen: the other child's side of the line is shut to this picture (`regionKeep.ts`).
          const { hidden } = this;
          if (hidden) this.keep?.hide(renderer, hidden.x, hidden.y);
        }
      };
      const behind = (): void => {
        if (!shutIn.nothingOutside) host.sky.render(renderer, camera, !world.parkAway && ofPark);
      };
      // The crowd was culled for `camera` in `render`, before the hold; every
      // other item is culled here, and put back the moment the pass is drawn.
      const culler = host.itemCull();
      const itemCull = culler?.enabled ? culler : null;
      // The culler watches its hinges' world matrices for movement, so this
      // frame's are computed first — here rather than inside render, which is
      // told not to do it twice (`apply` turns the scene's auto-update off
      // for the pass and `restore` puts it back): the same work, done once.
      if (itemCull) scene.updateMatrixWorld();
      itemCull?.apply(scene, camera, renderer, again);
      try {
        renderInked(renderer, scene, camera, backdrop, behind);
      } finally {
        world.layAir(false);
        itemCull?.restore();
      }
      // The ferris wheel's car, drawn a second time over the finished frame.
      // The camera is bolted inside it, so nothing outside it should ever be in
      // front — but the ride flies through twelve-metre cloud puffs, and while
      // one is passing, parts of it really are nearer than parts of the car.
      // The depth buffer is right and the picture is wrong. So the car is a
      // viewmodel: clear the depth and put it back on top, where it still sorts
      // correctly against itself. See `FerrisWheelRide.drawsCarInFront`.
      const ride = host.rideView();
      if (world.ferrisWheel.drawsCarInFront && ride && camera === ride) {
        renderer.clearDepth();
        ride.layers.set(VIEWMODEL_LAYER);
        renderInked(renderer, scene, ride);
        ride.layers.set(0);
      }
    }
  }
}
