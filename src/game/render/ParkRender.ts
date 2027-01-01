import type { Camera, PerspectiveCamera } from 'three';
import { VIEWMODEL_LAYER } from '../../core/constants';
import { inkPassOf, renderInked } from '../../core/inkPass';
import { shutIn } from '../../core/shutIn';
import { clearBlack } from './clearBlack';
import type { RenderHost } from './RenderHost';
import { noteView } from './viewNotes';
import { warmPasses } from './warmPasses';

/**
 * **How a frame is drawn**: the order of its passes, and whether it is drawn
 * at all. Moved out of `Game`, which says when; this says how.
 */
export class ParkRender {
  private readonly host: RenderHost;

  constructor(host: RenderHost) {
    this.host = host;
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
    try {
      this.draw(camera);
    } finally {
      renderer.setScissorTest(false);
    }
  }

  draw(camera: Camera): void {
    const { host } = this;
    // Covered from edge to edge: the canvas keeps its last picture.
    if (host.covered()) return;
    const { world, miniGames } = host;
    const { renderer, scene } = host.engine;
    // Not until the warm-up has readied it with the rest of the park.
    if (host.parkWarmup.ready) world.castleShow.showFor(camera);
    // The suite telly's picture, into its own target, before anything is
    // drawn to the screen — so it is this frame's picture on the glass.
    if (!miniGames.hidesPark) world.hotel.renderTv(renderer);
    // With the ink line on, clearing waits until its hidden picture is taken
    // (`InkPass.render`): nothing touches the screen before then. The sky is
    // drawn after everything solid, where that has left room.
    const inked = !miniGames.hidesPark;
    if (!inked) {
      if (renderer.getScissorTest()) clearBlack(renderer);
      renderer.clear(true, true, true);
    }
    // A mini-game paints its own sky, so the park's passes are skipped entirely
    // while one is on screen — the frame costs no more than it would at home.
    if (!miniGames.hidesPark) {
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
          if (renderer.getScissorTest() || shutIn.nothingOutside) clearBlack(renderer);
          renderer.clear(!shutIn.nothingOutside, true, true);
        }
      };
      const behind = (): void => {
        if (!shutIn.nothingOutside) host.sky.render(renderer, camera, !world.parkAway && world.parkDrawn);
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
      itemCull?.apply(scene, camera, renderer);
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
    miniGames.render(renderer, host.photoView());
    // A library book, open over everything else — its own scene and camera,
    // on a cleared depth buffer, in front of its own dim vignette.
    host.bookReader.render(renderer);
  }
}
