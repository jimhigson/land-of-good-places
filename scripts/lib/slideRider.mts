/**
 * **`check:slide-rider`, as a function** — one owner, asked by the script
 * (which prints it and fails on every clause) and by the root acceptance loop
 * (`scripts/park-attempt.mts`), which asks only what the park's slide decides:
 * her body reads on its trackside cameras, and nothing stands between those
 * eyes and her. What every clause asks, and why, is the script's header.
 *
 * It builds **its own World** (with live interior controls, because it rides),
 * in the same process — over the plan that process already solved. Asked for
 * decisions only, it rasters the trackside shots alone and skips the trough
 * clause's per-vertex sweep: those feed only the rig's and the pose's clauses,
 * which are code, and they are most of the cost.
 */
import '../headless-dom.mjs';
import { Vector3 } from 'three';

export interface SlideRiderFindings {
  readonly voids: readonly string[];
  readonly decisions: readonly string[];
  readonly code: readonly string[];
  readonly notes: readonly string[];
}

export async function slideRider(
  options: { readonly quiet?: boolean; readonly clauses?: 'all' | 'decisions' } = {},
): Promise<SlideRiderFindings> {
  const quiet = options.quiet ?? false;
  const all = (options.clauses ?? 'all') === 'all';
  let lastError = '';
  const notes: string[] = [];
  const log = (...parts: unknown[]): void => {
    if (!quiet) console.log(...parts);
  };
  const err = (...parts: unknown[]): void => {
    lastError = parts.map(String).join(' ');
    if (!quiet) console.error(...parts);
  };
  const write = (text: string): void => {
    if (!quiet) process.stderr.write(text);
  };
  await import('../headless-canvas.mjs');
  const { Scene } = await import('three');
  // Every lazy room furnished up front, as the browser does on the way in.
  await import('./eagerInteriors.mts');
  const { World } = await import('../../src/world/World.ts');
  const { Sky } = await import('../../src/world/Sky.ts');
  const { Player } = await import('../../src/entities/Player.ts');
  const { CHUTE_ENVELOPE, SlideFrame, troughClearance } = await import(
    '../../src/world/building/SlideRide.ts'
  );
  const { PLAYER_RADIUS } = await import('../../src/core/constants.ts');
  const { upFor } = await import('../../src/world/up.ts');
  const { IsoCamera } = await import('../../src/core/IsoCamera.ts');
  const { Raycaster, Box3, Quaternion } = await import('three');
  type InteriorControls = import('../../src/world/building/Building.ts').InteriorControls;

  // **Not `park-harness`'s `inertInteriorControls`.** That one throws on every
  // method, because nothing should drive the player while a park is merely being
  // *built* — and it is right to. This check does the opposite: it rides. So it
  // needs controls that actually work, and in particular an `iris` that runs its
  // midpoint, because boarding the slide is a change of space and the ride does
  // not start until the midpoint fires.
  const liveControls: InteriorControls = {
    cancelWalk: () => {},
    iris: (midpoint) => midpoint(),
    flash: () => {},
    snapCamera: () => {},
  };

  const scene = new Scene();
  const world = new World(scene, new Sky(), liveControls, new IsoCamera());
  const building = world.building;
  const slide = building.ginormousSlide;

  slide.group.updateMatrixWorld(true);
  if (slide.group.parent) slide.group.parent.updateMatrixWorld(true);

  const camera = new IsoCamera();
  const player = new Player(world.physics, camera, new Vector3(0, 0, 0));
  scene.add(player.group);
  building.attachPlayer(player);

  // **Dressed for the clause that measures her against the trough.** The default
  // look wears no hat, and the deepest point of her in the reviewer's ride of
  // #680 was a party hat's tip — so a bare-headed rider would pass a clause the
  // child in the game fails. Worn the way `WornHat` wears one: on `hatAnchor`.
  // `HAT_TO_WEAR` is overridable so every hat can be put through it by hand.
  const { HAT_KINDS } = await import('../../src/art/models/hats.ts');
  const { anyHat } = await import('./lateModels.mts');
  const HAT_TO_WEAR = (process.env['SLIDE_RIDER_HAT'] ?? 'party') as (typeof HAT_KINDS)[number];
  if (!HAT_KINDS.includes(HAT_TO_WEAR)) throw new Error(`no hat called ${HAT_TO_WEAR}`);
  player.model.hatAnchor.add(anyHat(HAT_TO_WEAR).root);

  // The chase camera decides whether she is drawn, so ask the ride the same
  // question `Game.ts` asks and apply the same rule — rather than hard-coding
  // `true` here, which would stop testing the thing that decides it.
  let ridingNow = false;
  /** Frames of the ride after the mouth, her body in the air over the ball pit. */
  let flightFrames = 0;
  building.onRideChange = (riding) => {
    ridingNow = riding;
    player.group.visible = !riding || building.playerStaysVisible;
  };

  /** Nearest distance from a world point to the chute's centre line, as drawn. */
  const probe = new Vector3();
  const chute: Vector3[] = [];
  {
    const steps = Math.max(400, Math.round(slide.length / 0.2));
    for (let i = 0; i <= steps; i += 1) {
      slide.pointAt(i / steps, probe);
      chute.push(slide.group.localToWorld(probe.clone()));
    }
  }
  function distanceToChute(point: Vector3): number {
    let best = Infinity;
    for (const sample of chute) {
      const d = point.distanceTo(sample);
      if (d < best) best = d;
    }
    return best;
  }

  /** Which `t` along the chute a world point is nearest, from the same samples. */
  function nearestT(point: Vector3): number {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < chute.length; i += 1) {
      const d = point.distanceToSquared(chute[i]!);
      if (d < bestD) {
        bestD = d;
        best = i / (chute.length - 1);
      }
    }
    return best;
  }

  /**
   * **The deepest any drawn vertex of `root` reaches into the trough**, in metres
   * above the drawn surface (negative = inside the slide), and which mesh it was.
   *
   * Each vertex is put into the chute's own cross-section at **its own** place
   * along the chute — a few Newton steps along the tangent from `seedT` — rather
   * than at the rider's, because a body 1.3 m long on a bending chute is not in
   * one cross-section. Then `troughClearance`, the drawn profile, decides.
   *
   * Every vertex, no striding: a stride is how a hat brim slips between samples.
   */
  const vertexProbe = new Vector3();
  const vertexOffset = new Vector3();
  const vertexFrame = new SlideFrame();
  function deepestVertex(
    root: { traverseVisible(fn: (o: unknown) => void): void; updateMatrixWorld(force: boolean): void },
    seedT: number,
  ): { clearance: number; part: string } {
    root.updateMatrixWorld(true);
    let clearance = Infinity;
    let part = '';
    root.traverseVisible((node) => {
      const mesh = node as {
        isMesh?: boolean;
        isInstancedMesh?: boolean;
        name: string;
        parent: { name: string } | null;
        matrixWorld: import('three').Matrix4;
        geometry?: { attributes: { position?: import('three').BufferAttribute } };
      };
      if (!mesh.isMesh || mesh.isInstancedMesh) return;
      const position = mesh.geometry?.attributes.position;
      if (!position) return;
      for (let i = 0; i < position.count; i += 1) {
        vertexProbe.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        slide.group.worldToLocal(vertexProbe);
        let t = seedT;
        for (let step = 0; step < 4; step += 1) {
          slide.frameAt(t, vertexFrame);
          vertexOffset.subVectors(vertexProbe, vertexFrame.position);
          t = Math.min(1, Math.max(0, t + vertexOffset.dot(vertexFrame.tangent) / slide.length));
        }
        slide.frameAt(t, vertexFrame);
        vertexOffset.subVectors(vertexProbe, vertexFrame.position);
        const c = troughClearance(vertexOffset.dot(vertexFrame.right), vertexOffset.dot(vertexFrame.up));
        if (c < clearance) {
          clearance = c;
          part = mesh.name || mesh.parent?.name || 'unnamed mesh';
        }
      }
    });
    return { clearance, part };
  }

  function median(values: readonly number[]): number {
    if (values.length === 0) return NaN;
    const sorted = [...values].sort((x, y) => x - y);
    return sorted[Math.floor(sorted.length / 2)]!;
  }

  function drawn(object: { visible: boolean; parent: unknown } | null): boolean {
    let node = object;
    while (node) {
      if (!node.visible) return false;
      node = node.parent as typeof node;
    }
    return true;
  }

  /**
   * The parts that have to be on screen for her to read as a **child** rather
   * than as a head.
   *
   * **This list is the whole point, and the first version of this check did not
   * have it.** It asked `drawn(player.group)`, which walks *upwards* — group,
   * then its parents — and so answers "is her hierarchy visible", not "is she".
   * Every part of her can be switched off underneath a perfectly visible group,
   * and the check goes on reporting 686/686 green while Jim looks at a floating
   * head. It did exactly that.
   *
   * That is the same shape as the two faults already found on this ride — the
   * rider 26.65 m off a chute behind a check that looked fine, and the pose never
   * exercised because the harness did not drive `Player.update`. A guard that
   * asks about a container instead of about the thing is not a guard.
   *
   * `TreeClimbing.hidePlayerBody` used to hide *every child of `model.body` except
   * the head*, so the arms and legs were precisely what went missing. It has since
   * been deleted outright — it was the only thing in the game that hid part of
   * her, and it could hide her permanently — but this list stays, because the next
   * such mechanism should be caught by a test rather than by Jim.
   */
  /** Is `node` `part`, or somewhere underneath it? */
  function isDescendantOf(node: unknown, part: unknown): boolean {
    let walk = node as { parent: unknown } | null;
    while (walk) {
      if (walk === part) return true;
      walk = walk.parent as typeof walk;
    }
    return false;
  }

  /**
   * **How much of her the chase camera can actually see, in pixels.**
   *
   * Jim, on the build where the raycast below reported every part "unobstructed":
   * *"still can't see a body, maybe it is hidden behind the head anyway?"*. He was
   * right and the raycast was answering the wrong question — it asked whether a
   * ray reached the *centre* of each part, and a part whose centre is visible can
   * still be four pixels of shoulder behind a skull. **Unoccluded is not the same
   * as legible**, and only an area measurement can tell them apart.
   *
   * The geometry is against a camera sitting directly behind her: she lies on her
   * back **feet first**, so her feet point down the slide and her head points back
   * up it, straight into the lens. Her own head is between the camera and the rest
   * of her by construction.
   *
   * So this shoots a grid of rays through the **live** ride camera — the real
   * `PerspectiveCamera` from the running ride, via `setFromCamera`, so its fov,
   * aspect and world matrix are the ones the game is using rather than a
   * reconstruction — and counts which of her each pixel lands on. Borrowed from
   * `check-climb-wave.mts`, which measures a climbing child the same way and for
   * the same complaint.
   */
  interface Shot {
    readonly kind: 'chase' | 'trackside';
    /** Which beat of the shot plan this was taken during. */
    readonly beat: number;
    /** Which ridden frame it was taken on. */
    readonly frame: number;
    readonly headPixels: number;
    readonly bodyPixels: number;
    readonly framePixels: number;
  }

  const SHOT_W = 240;
  const SHOT_H = 135;

  /**
   * The pixel rectangle her bounding box projects into — or the whole frame where
   * the projection cannot be trusted, or `null` if she is off screen entirely.
   *
   * A corner at or behind the near plane projects with a negative `w`, which
   * flips it to the far side of the screen and would silently shrink the search
   * to a rectangle she is *not* in — a measurement quietly reporting 0 px about
   * the wrong part of the frame, which is this project's signature bug. So that
   * case rasters everything: slower, and never wrong.
   */
  function searchWindow(
    camera: { matrixWorldInverse: unknown; near: number },
    root: unknown,
  ): { x0: number; x1: number; y0: number; y1: number } | null {
    // `precise` — from vertices, not from each part's axis-aligned box. She is
    // lying down, so the loose version unions thirty *rotated* boxes and comes out
    // 2.46 m across for a 1.1 m child, tripling the rays for the same answer.
    const box = new Box3().setFromObject(root as never, true);
    if (box.isEmpty()) return null;

    const whole = { x0: 0, x1: SHOT_W - 1, y0: 0, y1: SHOT_H - 1 };
    const corner = new Vector3();
    const view = new Vector3();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 8; i += 1) {
      corner.set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      );
      // Camera space first, so "is this behind the lens" is a plain sign test
      // rather than something inferred after the divide has already gone wrong.
      view.copy(corner).applyMatrix4((camera as { matrixWorldInverse: never }).matrixWorldInverse);
      if (view.z > -camera.near) return whole;
      corner.project(camera as never);
      minX = Math.min(minX, corner.x);
      maxX = Math.max(maxX, corner.x);
      minY = Math.min(minY, corner.y);
      maxY = Math.max(maxY, corner.y);
    }

    // A pixel of slack each way, so a silhouette grazing the box's edge is
    // clipped by the geometry rather than by the search.
    const toX = (ndc: number): number => Math.round(((ndc + 1) / 2) * SHOT_W - 0.5);
    const toY = (ndc: number): number => Math.round(((1 - ndc) / 2) * SHOT_H - 0.5);
    const x0 = Math.max(0, toX(minX) - 1);
    const x1 = Math.min(SHOT_W - 1, toX(maxX) + 1);
    const y0 = Math.max(0, toY(maxY) - 1);
    const y1 = Math.min(SHOT_H - 1, toY(minY) + 1);
    if (x1 < x0 || y1 < y0) return null; // off screen — 0 px, which is the truth
    return { x0, x1, y0, y1 };
  }

  function shoot(
    camera: never,
    targets: readonly unknown[],
    model: { root: unknown; head: unknown },
  ): { headPixels: number; bodyPixels: number; framePixels: number; headRows: number; headColumns: number } {
    const caster = new Raycaster();
    let headPixels = 0;
    let bodyPixels = 0;
    const framePixels = SHOT_W * SHOT_H;
    // How many rows and columns of the frame her head (and whatever she wears
    // on it) reaches across — what "her head fills the frame" means.
    let top = Infinity;
    let bottom = -Infinity;
    let left = Infinity;
    let right = -Infinity;
    const window = searchWindow(camera as never, model.root);
    if (window === null) return { headPixels: 0, bodyPixels: 0, framePixels, headRows: 0, headColumns: 0 };
    for (let iy = window.y0; iy <= window.y1; iy += 1) {
      const ndcY = 1 - (2 * (iy + 0.5)) / SHOT_H;
      for (let ix = window.x0; ix <= window.x1; ix += 1) {
        const ndcX = (2 * (ix + 0.5)) / SHOT_W - 1;
        caster.setFromCamera({ x: ndcX, y: ndcY } as never, camera);
        const hit = caster.intersectObjects(targets as never[], true)[0];
        if (!hit) continue;
        if (!isDescendantOf(hit.object, model.root)) continue;
        if (isDescendantOf(hit.object, model.head)) {
          headPixels += 1;
          top = Math.min(top, iy);
          bottom = Math.max(bottom, iy);
          left = Math.min(left, ix);
          right = Math.max(right, ix);
        } else bodyPixels += 1;
      }
    }
    const headRows = headPixels > 0 ? bottom - top + 1 : 0;
    const headColumns = headPixels > 0 ? right - left + 1 : 0;
    return { headPixels, bodyPixels, framePixels, headRows, headColumns };
  }

  function bodyParts(model: {
    body: unknown;
    head: unknown;
    leftArm: unknown;
    rightArm: unknown;
    leftLeg: unknown;
    rightLeg: unknown;
  }): readonly (readonly [string, unknown])[] {
    return [
      ['body', model.body],
      ['head', model.head],
      ['left arm', model.leftArm],
      ['right arm', model.rightArm],
      ['left leg', model.leftLeg],
      ['right leg', model.rightLeg],
    ];
  }

  const boarded = building.requestBoardSlide(false);
  if (!boarded) {
    err('check:slide-rider FAILED — could not board the ginormous slide at all');
    return { voids: [lastError], decisions: [], code: [], notes };
  }

  // The ride starts behind an iris; `liveControls.iris` runs the midpoint straight
  // away, so the ride is live on the next update.
  const dt = 1 / 60;
  let elapsed = 0;
  let frames = 0;
  let ridingFrames = 0;
  let worstOffChute = 0;
  let worstOffChuteAt = -1;
  let hiddenFrames = 0;
  const hiddenPartNames = new Set<string>();
  const shots: Shot[] = [];
  // Headless never resizes a window, so the slide's cameras would keep whatever
  // aspect they were constructed with. Through the ride's **own** resize path
  // rather than by poking `aspect`: that path is what the game runs, and it is
  // where the portrait field-of-view rule lives.
  building.resizeRideCameras(SHOT_W, SHOT_H);

  /**
   * What can stand between a camera and the child.
   *
   * The chute she is lying in, **the castle the chute wraps round**, and her own
   * model. The castle is new with the trackside cameras: the old list was the
   * chute alone, so an eye that ended up behind a tower would have measured a
   * perfectly clear shot. Her own model has to be here because self-occlusion is
   * the entire reason the chase camera cannot show a body.
   */
  const occluders = [slide.group, building.gardenRoot, player.model.root];

  /** Which beats were ever live, and which were ever measured. */
  const beatsLive = new Set<number>();
  const beatsSampled = new Set<number>();
  /** The beat live this frame, and how many frames it has been live in a row. */
  let beatNow = -1;
  let framesIntoBeat = 0;
  /**
   * **A beat not yet sampled is sampled this many frames in**, a third of a
   * second — so every beat is measured at least once however short the ride and
   * however coarse {@link PIXEL_EVERY}. At six beats, every 60 frames gave each
   * beat two samples; at eight (#891) a 504-frame ride gives 63-frame beats, one
   * sample each, and a shorter one could give a beat none, which would refuse a
   * park for a limit of this instrument rather than for anything in it.
   */
  const FIRST_LOOK = 20;
  let framesWithNoCamera = 0;
  const framesByKind = { chase: 0, trackside: 0 };

  /**
   * **Is anything between the trackside eye and the child — on every frame, not
   * just the sampled ones?**
   *
   * The pixel measurement is the legibility test and it is expensive, so it runs
   * about twice per beat. That is not enough on its own, and this was **proved**
   * rather than supposed: dropping the trackside elevation to 40°, where the
   * placement sweep says the near hand-rail cuts her out for roughly half of every
   * beat, left every pixel sample above the floor and the check green. The samples
   * had simply landed in the visible half.
   *
   * So the two tests divide the job:
   *
   * - the **pixel** samples ask *is she big enough to see*, at a few moments;
   * - this asks *is she behind something*, on **every single frame** she is on a
   *   trackside camera — one ray, so it costs nothing next to a raster.
   *
   * A hit on her own model does not count. Self-occlusion is a legibility
   * question and the pixels own it; what this is for is the chute's trough wall
   * and the castle, which are the things that put her behind scenery entirely.
   */
  const eyeAt = new Vector3();
  const bodyAt = new Vector3();
  const sightLine = new Raycaster();
  let tracksideFrames = 0;
  let tracksideBlockedFrames = 0;
  let firstBlockedFrame = -1;

  /**
   * **How much of the landing shot her head may reach across: three fifths of
   * its height or its width.** More than that is her face or her hat filling
   * the picture.
   *
   * The last trackside eye is not cut away from at the mouth; it holds on her
   * while she ploughs into the balls and comes to rest. Since the chute ran
   * out onto the pit's floor she stops within a few metres of the mouth, and
   * an eye stood for the chute alone was right over her: on park 2 her face
   * filled the frame and the shot then looked down on her hat from about 3 m,
   * with no pit in it (`slide/cameras.ts`, `LANDING_EYE_CLEARANCE`). Counted
   * in the raster's own pixels — the rows and columns her head and party hat
   * (2.4 m chin to bobble) reach across ({@link shoot}) — every
   * {@link LANDING_EVERY} frames from the mouth to the hand-back.
   *
   * Measured, 15 December 2026, on the run-out as graded (`LAID_GRADE`): that
   * eye gave 94% on park 2 (3.20 m from her head) and 62% on the default park
   * (5.10 m). Kept 10 m off her, the sixteen parks give 24-40%, the most park
   * 15 (9.30 m) and the nearest eye park 9's (37%, 8.51 m), which on a
   * production build is her head and hat a quarter to a third of the frame's
   * height with the balls all round her; the default park gives 26% (13.12 m).
   */
  const LANDING_HEAD_SPAN = 3 / 5;
  /** How often the landing is rastered, in frames: a tenth of a second. */
  const LANDING_EVERY = 6;
  let landingFrames = 0;
  let landingWorstShare = 0;
  let landingWorstReach = Infinity;
  let landingWorstFrame = -1;
  let worstSeatGap = 0;
  let uprightFrames = 0;
  let headForwardFrames = 0;
  let worstHeadRise = 0;
  let worstAlong = -1;
  let worstHeadOffChute = 0;
  /** Deepest any part of her reaches into the trough, in the chute's own frame. */
  let deepestInTrough = Infinity;
  let deepestPart = '';
  let deepestFrame = -1;
  /** Ridden frames with any vertex of her inside the trough, and each frame's worst. */
  let framesInside = 0;
  const perFrameDeepest: number[] = [];
  /** The shot, frame by frame, so motion can be asked about rather than assumed. */
  const shotEye: Vector3[] = [];
  const shotAim: Vector3[] = [];
  const shotBeat: number[] = [];
  const shotIsTrackside: boolean[] = [];
  /** The live camera's world turn, frame by frame — what the lean clause reads. */
  const shotTurn: import('three').Quaternion[] = [];

  /**
   * **How long the ride is followed before this gives up on it ending: a
   * minute.** It was 20 s ("the slide is ~65-75 m at 6.5 m/s"), and the loop
   * simply stopped there, so a longer ride passed with its end never measured:
   * on seed 12 (restart 5, #891) she was still in the last beat at frame 1200
   * and the check said nothing. The chutes have since grown to 8.4-12.9 s at
   * the plan's speed, and she rides slower than the plan. A ride still going
   * at a minute has stopped her somewhere, and is a complaint below rather
   * than a silent cut.
   */
  const MAX_FRAMES = 60 * 60;
  /** Ridden frames between two pixel samples. See the note where they are taken. */
  const PIXEL_EVERY = Number(process.env['SLIDE_RIDER_EVERY'] ?? 60);
  // `CHUTE_ENVELOPE` is the trough she sits in; her own width is what can stick
  // out of it sideways. Taken from the game, never from the generator's
  // `CORRIDOR_RADIUS`, which is the wider margin the search steers by.
  const ON_CHUTE = Math.hypot(CHUTE_ENVELOPE.halfWidth, CHUTE_ENVELOPE.above) + PLAYER_RADIUS;
  /**
   * How far along the chute a reclining rider must point, as a dot product.
   *
   * Her body axis (feet to head) against the direction she is travelling. **−1**
   * is flat on her back with her head straight back down the slide; **0** is
   * sitting bolt upright out of it; positive would be head-first or face-down.
   *
   * Measured on the built rig rather than chosen: at `RIDE_RECLINE` this sits at
   * about −0.97, and upright is around −0.2. −0.6 is far from both, so it tells
   * lying down from sitting up without pinning the exact angle — which is Jim's
   * to tune, and he will.
   */
  const RECLINED_ALONG_CHUTE = -0.6;

  /**
   * How much of the frame the child's **body** must fill on a trackside camera,
   * as a fraction of the whole raster.
   *
   * Deliberately not "more than zero" — see the note at the top on legibility
   * versus occlusion. Read off the built ride rather than picked in the abstract:
   * sampling the canonical seed's ride every 40 frames, the three trackside
   * cameras measure **0.92% to 2.57%** of frame — worst at the very end of the
   * last beat, where she is furthest from that eye. 0.40% sits below that with room for the route to come
   * out a different shape on another seed, and two orders of magnitude above the
   * **0.00%** the chase camera scores — so it cannot be satisfied by accident,
   * and moving the trackside placement badly turns it red.
   *
   * **This clause on its own is not enough, and that was measured, not guessed.**
   * Dropping the elevation in `slide/cameras.ts` from 55° to 40° — where the
   * placement sweep says the near hand-rail cuts her out for about half of every
   * beat — left the worst sample at **0.77%**, still over this floor, and the
   * check stayed green: eleven samples had all landed in the visible half. What
   * turns that red is the continuous sight line beside it, which reported 98 of
   * 342 trackside frames blocked. Legibility and occlusion are two questions and
   * they need two tests.
   */
  // One owner: the trackside score the placement search ranks eyes by is
  // calibrated in this unit and held to this number (`slide/cameras.ts`).
  const { TRACKSIDE_BODY_FLOOR } = await import('../../src/world/slide/cameras.ts');

  /**
   * **How far a trackside eye may drift within its own beat, in metres.**
   *
   * Zero, to floating-point noise — and that is not a strict tolerance, it is the
   * definition of the shot. A trackside camera is *bolted to the ground*
   * (`slide/cameras.ts`: "the trackside eye is … bolted to the ground"), so it
   * moves exactly once, on the cut. Anything that re-solves its position while a
   * beat is live is a camera that swims, and the clause below is how that becomes
   * visible instead of merely unpleasant.
   *
   * Measured across all 363 trackside frames of the canonical ride: **0.000**.
   */
  const TRACKSIDE_DRIFT = 1e-6;

  /**
   * **How far the camera's horizon may lean, in degrees — a tenth.** The slide's
   * cameras never roll: Jim asked for them to "look up and down and left and
   * right, only", so both lenses are gimbals about the park's own up at the eye
   * (`upFor`), and the picture's horizontal — the camera's right vector — stays
   * square to that up on every trackside and chase frame. A tenth of a degree is
   * float noise with room to spare; any roll a child could see is whole degrees.
   *
   * Replaces a clause that held the picture's *turn per frame* to 0.5° (#680),
   * which guarded roll under the old camera, whose trackside lens panned about
   * the chute's fan. Under the gimbal a pan turns the picture about its centre
   * by design (by the pan times how steeply it looks down), so that clause
   * measured the pan, not a roll. Lean is the roll.
   */
  const HORIZON_LEAN = 0.1;

  /**
   * **How hard the shot may change its turn rate, in degrees per frame squared.**
   *
   * Not how fast it turns — a trackside camera whipping to follow a child at
   * 6.5 m/s is the shot working — but how abruptly that rate *changes*, which is
   * what reads as judder rather than as speed.
   *
   * Taken **within a beat only**. The cut between beats is a deliberate hard cut
   * with no blend (`slide/cameras.ts` gives three reasons), and it measures 128
   * degrees in one frame; asserting against it would be asserting against the
   * feature.
   *
   * One degree is roughly fifty times the canonical ride's worst — measured
   * 0.021 deg/frame^2 — and that headroom is the point rather than an
   * embarrassment: this is a guard against a *class* (a camera that snaps,
   * swims, or fights between two candidate shots frame to frame), not a tuning
   * knob, and a snap is tens of degrees, not hundredths. Proved capable of
   * failing rather than trusted: see the transcript on the PR.
   */
  const SHOT_TURN_ACCELERATION = 1;

  /**
   * **How far above the drawn trough surface every vertex of her must stay, in
   * metres: zero — no part of her inside the slide.**
   *
   * The surface is `troughClearance`, read off the chute's own drawn `PROFILE`,
   * so this is the geometry a child can see rather than a number anybody chose.
   *
   * This clause exists because the one above it could never have caught the
   * defect Jim found by riding. `ON_CHUTE` measures her distance to the chute's
   * **centre line** and allows 1.90 m of it, which is frame-blind: it reported a
   * comfortable "worst 0.26 m off the chute" while her **head was 0.62 m below
   * the floor** because she was leant onto the sphere inside a trough swept about
   * world up. A distance to a line cannot see which side of a surface you are on.
   * Its successor measured each body part's *origin* and was blind the same way
   * one level down — see the note where it is measured. This asks the child's
   * question instead — *is any of me inside the slide?* — of every drawn vertex.
   */
  const TROUGH_CLEARANCE_FLOOR = 0;

  /**
   * **How far her head may move in one frame as the ride lets her go, and
   * while she gets up**, metres at {@link dt}: a tenth of a metre, six metres a
   * second. Jim, riding #909's landing, 14 December 2026: *"she just appears
   * at the bottom of the slide, not like a real physics model slowed down by
   * the balls"* — the ride handed her back moving, and stood her up in one
   * frame behind a wipe: her head jumped from lying in the balls to standing,
   * measured 0.6–0.9 m in a frame. She now comes to rest lying and rises from
   * there (`Player.getUpFrom`), her head at most a few centimetres a frame.
   */
  const HAND_BACK_STEP = 0.1;
  /** How far round she may turn while she gets up, degrees: as good as none. She spun 168° on seed 5 (Dec 2026). */
  const GET_UP_TURN = 20;
  /** Her drawn head at the end of this frame and the one before: the hand-back is measured across them. */
  const headNow = new Vector3();
  const headWas = new Vector3();

  while (frames < MAX_FRAMES) {
    const context = {
      dt,
      elapsed,
      input: { justPressed: () => false, isDown: () => false } as never,
      playerPosition: player.position,
      cameraForward: new Vector3(0, 0, 1),
      frame: frames,
    } as never;
    // **The player is updated too, and that is not incidental.** Her riding pose
    // is applied in `Player.update`, so a loop that only drove the building would
    // leave her in her default standing pose and the recline clauses below would
    // be measuring nothing. Caught by this check failing on its own first run
    // with "sitting up for 686 of 686 frames" while the pose code was correct —
    // the harness was the thing that was wrong, which is the same class of bug as
    // the one it exists to catch.
    //
    // **And in the game's order: her, then the castle.** `Game.tick` updates her
    // first (`FrameStrides`) and the world after, so the ride lays her where her
    // body on the slide is, legs and head bent as its pieces are, after her own
    // pose for the frame. Driven the other way round, her pose code wrote over
    // the bend and put a foot 7 cm into the trough that the game never draws.
    player.update(context);
    building.update(context);
    // And the physics step, as `Game.tick` ends every frame: she slides down the
    // ginormous slide as a body the physics moves.
    world.physics.step(dt);
    elapsed += dt;
    frames += 1;

    headWas.copy(headNow);
    player.model.head.getWorldPosition(headNow);
    if (!ridingNow) {
      if (ridingFrames > 0) break; // the ride has finished
      continue;
    }

    // **Out of the mouth she is flying, not riding.** Her body has left the
    // chute for the ball pit (`SlideBody.out`) and lands in the balls as the
    // physics throws her; every clause below is about her on the chute.
    if ((building as unknown as { slideBody: { out: boolean } }).slideBody.out) {
      flightFrames += 1;
      // Except one: how big her head is on the shot that holds on her landing.
      const landingShot = building.slideShots.liveShot;
      const landingLens = building.rideCameraNow;
      if (landingShot?.kind === 'trackside' && landingLens && flightFrames % LANDING_EVERY === 1) {
        scene.updateMatrixWorld(true);
        (landingLens as { updateMatrixWorld(force: boolean): void }).updateMatrixWorld(true);
        const pixels = shoot(landingLens as never, occluders, player.model as never);
        const share = Math.max(pixels.headRows / SHOT_H, pixels.headColumns / SHOT_W);
        landingFrames += 1;
        if (share > landingWorstShare) {
          landingWorstShare = share;
          (landingLens as { getWorldPosition(v: Vector3): Vector3 }).getWorldPosition(eyeAt);
          landingWorstReach = eyeAt.distanceTo(headNow);
          landingWorstFrame = flightFrames;
        }
      }
      continue;
    }

    ridingFrames += 1;

    // Her whole self, part by part — not just the group she hangs off.
    for (const [name, part] of bodyParts(player.model as never)) {
      if (!drawn(part as never)) {
        hiddenFrames += 1;
        hiddenPartNames.add(name);
      }
    }

    // **Is any part of her inside the chute she is riding?** Asked of every
    // vertex of every visible mesh she is drawn with — hair, hat, backpack and
    // all — in the trough's own cross-section *at that vertex's own place along
    // the chute*, against the drawn profile (`troughClearance`).
    //
    // **Vertices, not part origins.** The first version of this clause measured
    // `getWorldPosition` of each body part, which is the part's *origin*: the
    // head's is at her neck, so a skull reaching 0.6 m below it and a party hat
    // below that were invisible to it, and it reported +0.237 m while the
    // reviewer measured the hat 0.72 m through the floor on 743 of 743 frames.
    // A point that stands for a body is the "distance to a line" mistake one
    // level down; the only honest question is about the surface she is drawn
    // with.
    // The trough clause is code (the rider's pose against the chute's profile),
    // and the costliest thing here; asked only when every clause is.
    if (all) {
      const seedT = nearestT(player.position);
      const worst = deepestVertex(player.group, seedT);
      if (worst.clearance < deepestInTrough) {
        deepestInTrough = worst.clearance;
        deepestPart = worst.part;
        deepestFrame = ridingFrames;
      }
      if (worst.clearance < 0) framesInside += 1;
      perFrameDeepest.push(worst.clearance);
    }

    const off = distanceToChute(player.position);
    if (off > worstOffChute) {
      worstOffChute = off;
      worstOffChuteAt = ridingFrames;
    }

    // **Which shot is the game rendering with, this frame?**
    //
    // Asked of the ride, never reconstructed: `rideCameraNow` is the very getter
    // `Game.ts` reads, and `liveShot` is the plan's own answer. A check that
    // recomputed the beat from `t` would agree with itself while the game
    // disagreed with both — which is the shape of all three faults this ride has
    // already produced.
    const liveShot = building.slideShots.liveShot;
    const liveCamera = building.rideCameraNow;
    const beat = liveShot ? building.slideShots.shots.indexOf(liveShot) : -1;
    if (!liveShot || !liveCamera || beat < 0) {
      framesWithNoCamera += 1;
    } else {
      beatsLive.add(beat);
      framesByKind[liveShot.kind] += 1;
    }
    framesIntoBeat = beat === beatNow ? framesIntoBeat + 1 : 1;
    beatNow = beat;

    // The continuous sight line — see the note where `tracksideBlockedFrames` is
    // declared for why this exists beside the pixel samples rather than instead of
    // them. Her model's matrices are current: `Building.cutTheSlideShot` refreshes
    // them every frame in order to aim at her.
    if (liveShot?.kind === 'trackside' && liveCamera) {
      tracksideFrames += 1;
      (liveCamera as { updateMatrixWorld(force: boolean): void }).updateMatrixWorld(true);
      (liveCamera as { getWorldPosition(v: Vector3): Vector3 }).getWorldPosition(eyeAt);
      player.model.body.getWorldPosition(bodyAt);
      const toBody = bodyAt.clone().sub(eyeAt);
      const reach = toBody.length();
      if (reach > 1e-4) {
        sightLine.set(eyeAt, toBody.normalize());
        sightLine.far = reach;
        const hit = sightLine.intersectObjects(occluders, true)[0];
        // Blocked only by something that is **not her**. Her own arm in front of
        // her torso is a legibility question, and the pixel samples own that.
        if (hit && !isDescendantOf(hit.object, player.model.root)) {
          tracksideBlockedFrames += 1;
          if (firstBlockedFrame < 0) firstBlockedFrame = ridingFrames;
        }
      }
    }

    // Sampled rather than every frame: even restricted to her own bounding box
    // (`SLIDE_RIDER_EVERY=5` for a dense run: the measurements the trackside
    // score in `slide/cameras.ts` was calibrated against were taken that way)
    // this is thousands of intersection tests, and the shot does not change
    // materially between neighbouring frames. Every 60, plus {@link FIRST_LOOK}
    // frames into any beat not yet sampled, and `beatsSampled` below still fails
    // outright if a beat goes unmeasured rather than letting it pass.
    const sampleNow = ridingFrames % PIXEL_EVERY === 0 || (framesIntoBeat === FIRST_LOOK && !beatsSampled.has(beat));
    if (liveShot && liveCamera && beat >= 0 && sampleNow && (all || liveShot.kind === 'trackside')) {
      // **From the scene root, not from the camera.** `updateMatrixWorld` composes
      // an object's world matrix from its *parent's current* one and refreshes its
      // descendants — it does not walk up. The chase camera hangs off `eyeMount`
      // off `rideMount`, so updating the camera alone leaves it reading whatever
      // those two happened to hold, and `setFromCamera` then shoots from a stale
      // pose. This is why the first run of this measurement reported 0 px of her:
      // not because she was invisible, but because the rays were fired from the
      // wrong place. Exactly the "measured or reconstructed rather than live"
      // trap.
      scene.updateMatrixWorld(true);
      // The trackside camera is deliberately unparented (see `Building`), so the
      // sweep above does not reach it. It keeps its own matrix current on every
      // aim; this asks again rather than assuming so.
      (liveCamera as { updateMatrixWorld(force: boolean): void }).updateMatrixWorld(true);
      const pixels = shoot(liveCamera as never, occluders, player.model as never);
      shots.push({ kind: liveShot.kind, beat, frame: ridingFrames, ...pixels });
      beatsSampled.add(beat);
    }

    if (liveCamera) {
      const eye = new Vector3();
      (liveCamera as { getWorldPosition(v: Vector3): Vector3 }).getWorldPosition(eye);
      shotEye.push(eye);
      shotAim.push(
        new Vector3(0, 0, -1).applyQuaternion((liveCamera as { quaternion: never }).quaternion),
      );
      shotTurn.push(
        (liveCamera as { getWorldQuaternion(q: import('three').Quaternion): import('three').Quaternion })
          .getWorldQuaternion(new Quaternion()),
      );
      shotBeat.push(beat);
      shotIsTrackside.push(liveShot?.kind === 'trackside');
    }

    const seat = building.rideSeatWorldPosition(new Vector3());
    const seatGap = seat.distanceTo(player.position);
    if (seatGap > worstSeatGap) worstSeatGap = seatGap;

    // **Is she actually lying down?** A check that only asked "is a ride running"
    // would have been true for every frame of the months she rode this slide bolt
    // upright, which is the bug Jim found by eye. So the question asked is about
    // her body: which way does she point, from her feet to her head.
    //
    // Measured **against the chute, not against world vertical.** The first
    // version of this compared her head's height to her feet's and went red on
    // frames 406-409 — the steepest part of the ride — while the pose was
    // perfectly correct. She lies along a slide that is itself tilted, so on a
    // steep pitch her up-slope body axis genuinely rises in world Y. The
    // threshold was not too tight; it was the wrong quantity. Raising it would
    // have buried a real measurement under a fudge factor.
    const head = player.model.head.getWorldPosition(new Vector3());

    // The way she is travelling, reconstructed from the rotation the ride itself
    // set (`YXZ`: yaw then slope), so this asks about the pose actually applied
    // rather than re-sampling the curve and hoping the two agree.
    // Her own forward, off the quaternion the renderer uses — not rebuilt from
    // `rotation.y`/`.x`, which is a decomposition and only means yaw and pitch in
    // one euler order.
    const travel = new Vector3(0, 0, 1).applyQuaternion(player.group.quaternion);
    const bodyAxis = head.clone().sub(player.position);
    const rise = bodyAxis.y;
    if (rise > worstHeadRise) worstHeadRise = rise;
    if (bodyAxis.lengthSq() < 1e-6) {
      headForwardFrames += 1;
    } else {
      // -1 is lying flat with her head straight back down the slide; 0 is sitting
      // bolt upright out of it. Reclined feet-first sits near -0.97.
      const along = bodyAxis.normalize().dot(travel);
      if (along > worstAlong) worstAlong = along;
      if (along > RECLINED_ALONG_CHUTE) uprightFrames += 1;
    }

    // Her head is the far end of her, so it is the part that leaves the trough
    // first if she is lying across the chute rather than along it.
    const headOff = distanceToChute(head);
    if (headOff > worstHeadOffChute) worstHeadOffChute = headOff;
  }

  // **The hand-back, and her getting up.** The frame the ride let her go is
  // the one the loop stopped on; then on, frame by frame, until she is up.
  const handBackStep = ridingNow ? Number.NaN : headNow.distanceTo(headWas);
  let worstGetUpStep = 0;
  let getUpFrames = 0;
  const upright = new Vector3();
  // Which way she faces lying there, and once she is up: she sits up, she does not spin.
  const layFacing = new Vector3(0, 0, 1).applyQuaternion(player.group.quaternion);
  const stoodFacing = new Vector3();
  if (!ridingNow) {
    for (let i = 0; i < Math.ceil(1.5 / dt); i += 1) {
      const context = {
        dt,
        elapsed,
        input: { justPressed: () => false, isDown: () => false } as never,
        playerPosition: player.position,
        cameraForward: new Vector3(0, 0, 1),
        frame: frames,
      } as never;
      player.update(context);
      building.update(context);
      world.physics.step(dt);
      elapsed += dt;
      frames += 1;
      headWas.copy(headNow);
      player.model.head.getWorldPosition(headNow);
      worstGetUpStep = Math.max(worstGetUpStep, headNow.distanceTo(headWas));
      getUpFrames += 1;
    }
    upright.set(0, 1, 0).applyQuaternion(player.group.quaternion); // flat-ok: her own up, turned as she is drawn
    stoodFacing.set(0, 0, 1).applyQuaternion(player.group.quaternion);
  }
  const turnedGettingUp = layFacing.setY(0).angleTo(stoodFacing.setY(0)) * (180 / Math.PI); // flat-ok: which way round she turned, seen from above her own spot
  const standsUp = upright.dot(upFor(player.position.x, player.position.y, player.position.z));
  write(
    `  handed back: her head moved ${handBackStep.toFixed(3)} m the frame the ride let her go, ` +
      `${worstGetUpStep.toFixed(3)} m a frame at most over the ${getUpFrames} frames after ` +
      `(${HAND_BACK_STEP} m allowed); standing ${(Math.acos(Math.min(1, standsUp)) * (180 / Math.PI)).toFixed(1)}° off upright at the end, turned ${turnedGettingUp.toFixed(0)}° from how she lay (${GET_UP_TURN}° allowed)\n`,
  );

  const plan = building.slideShots.shots;
  log(`  the cut: ${plan.length} beats — ${plan.map((s) => s.kind).join(' | ')}`);
  log(
    `  ${framesByKind.chase} frames on the chase, ${framesByKind.trackside} trackside, ` +
      `${framesWithNoCamera} with no camera at all`,
  );
  log('  the shot, sampled down the ride (240x135 rays through the live camera):');
  for (const shot of shots) {
    const pct = ((shot.bodyPixels / shot.framePixels) * 100).toFixed(2);
    log(
      `    beat ${shot.beat} ${shot.kind.padEnd(9)} frame ${String(shot.frame).padStart(3)}  ` +
        `head ${String(shot.headPixels).padStart(5)} px   ` +
        `body ${String(shot.bodyPixels).padStart(5)} px   ` +
        `body is ${pct.padStart(5)}% of frame`,
    );
  }

  const trackside = shots.filter((s) => s.kind === 'trackside');
  const chase = shots.filter((s) => s.kind === 'chase');

  const complaints: string[] = [];
  /**
   * The clauses a park's own decisions set — where the slide runs and so where
   * its trackside eyes stand — kept apart from the rest (the rig, the pose, the
   * rider's frame), which are code and the same on every park. Under the
   * acceptance scope (`lib/checkScope.mts`) only these fail the run.
   */
  const decisions: string[] = [];
  /** The instrument measured nothing it could judge by — a void, never a restart. */
  const voids: string[] = [];

  process.stderr.write(
    `  flying from the mouth into the ball pit: ${flightFrames} frames, not measured by the chute clauses\n` +
      `  the landing: ${landingFrames} of them rastered on the trackside eye, her head across at most ` +
      `${(landingWorstShare * 100).toFixed(0)}% of the frame (eye ${landingWorstReach.toFixed(2)} m from it)\n`,
  );
  // Coverage first: a sweep that did nothing must not pass.
  if (ridingFrames < 60) {
    complaints.push(
      `the ride only ran for ${ridingFrames} frames — nothing below was actually exercised`,
    );
  }
  if (ridingNow) {
    complaints.push(
      `she was still riding when this stopped following her, ${(MAX_FRAMES / 60).toFixed(0)} s in ` +
        `(${ridingFrames} frames ridden) — the end of the ride was never measured, and a slide ` +
        'that long has stopped her somewhere on the way down',
    );
  }
  if (hiddenPartNames.size > 0) {
    complaints.push(
      `the child was missing her ${[...hiddenPartNames].sort().join(', ')} during the ride ` +
        `(${hiddenFrames} part-frames hidden of ${ridingFrames} frames) — she is meant to go ` +
        'down the slide as a whole child, not as a floating head',
    );
  }
  if (worstOffChute > ON_CHUTE) {
    complaints.push(
      `the child rode ${worstOffChute.toFixed(2)} m off the chute (frame ${worstOffChuteAt} of ` +
        `${ridingFrames}), against ${ON_CHUTE.toFixed(2)} m of trough — she is beside the ` +
        'slide, not on it',
    );
  }
  // **Is she inside the slide?** The clause above measures her distance to the
  // chute's centre LINE and allows 1.90 m of it, which cannot tell one side of a
  // surface from the other: it reported a comfortable 0.26 m while her head was
  // 0.62 m below the trough floor. This asks the child's question, in the
  // trough's own cross-section.
  if (!Number.isFinite(deepestInTrough)) {
    complaints.push(
      'no part of the child was ever measured against the trough, so nothing below ' +
        'proves she was in it rather than through it',
    );
  } else if (deepestInTrough < TROUGH_CLEARANCE_FLOOR) {
    complaints.push(
      `the child's ${deepestPart} reached ${(-deepestInTrough).toFixed(3)} m inside the drawn ` +
        `trough on ridden frame ${deepestFrame} of ${ridingFrames}, and ${framesInside} of ` +
        `${ridingFrames} frames had some vertex of her inside it (median frame's deepest ` +
        `${median(perFrameDeepest).toFixed(3)} m) — that is drawn geometry a child can see her ` +
        'through. `Building.advanceRide` lifts her by `SlideRide.restLift` over her ' +
        '`Player.restingUnderside`, measured off her own posed vertices against the same profile; if this fires, the lift and her body ' +
        'disagree, or `SlideRide.frameAt` has stopped being the one owner of the cross-section',
    );
  }

  // --------------------------------------------------- how the shot MOVES
  //
  // **Every clause above samples the shot; none of them watches it move.** A
  // camera that snaps, swims, or fights between two candidates frame to frame
  // scores perfectly on "how big is she in this frame" and is horrible to ride —
  // which is exactly what came back from a real play-test while this check was
  // green. Motion is its own question and needs its own measurement.
  {
    let worstDrift = 0;
    let worstDriftAt = -1;
    let worstTurnAccel = 0;
    let worstTurnAccelAt = -1;
    // **Lean, on every frame**, cut frames included: a camera rolled on the
    // frame it cuts in is rolled all the same.
    let worstTracksideLean = 0;
    let worstTracksideLeanAt = -1;
    let worstChaseLean = 0;
    let worstChaseLeanAt = -1;
    const leanRight = new Vector3();
    const leanUp = new Vector3();
    for (let i = 0; i < shotEye.length; i += 1) {
      const eye = shotEye[i]!;
      leanRight.set(1, 0, 0).applyQuaternion(shotTurn[i]!);
      upFor(eye.x, eye.y, eye.z, leanUp);
      const lean = (Math.asin(Math.min(1, Math.abs(leanRight.dot(leanUp)))) * 180) / Math.PI;
      if (shotIsTrackside[i] === true) {
        if (lean > worstTracksideLean) {
          worstTracksideLean = lean;
          worstTracksideLeanAt = i;
        }
      } else if (lean > worstChaseLean) {
        worstChaseLean = lean;
        worstChaseLeanAt = i;
      }
    }
    let withinBeat = 0;
    for (let i = 1; i < shotEye.length; i += 1) {
      // Within a beat only. The cut BETWEEN beats is a deliberate hard cut with
      // no blend — 128 degrees in one frame, three documented reasons — so
      // measuring across it would be asserting against the feature.
      if (shotBeat[i] !== shotBeat[i - 1]) continue;
      withinBeat += 1;
      if (shotIsTrackside[i] === true) {
        // Bolted to the ground: it may not move at all while its beat is live.
        const drift = shotEye[i]!.distanceTo(shotEye[i - 1]!);
        if (drift > worstDrift) {
          worstDrift = drift;
          worstDriftAt = i;
        }
      }
      if (i >= 2 && shotBeat[i - 1] === shotBeat[i - 2]) {
        const turn = Math.acos(Math.max(-1, Math.min(1, shotAim[i]!.dot(shotAim[i - 1]!))));
        const before = Math.acos(Math.max(-1, Math.min(1, shotAim[i - 1]!.dot(shotAim[i - 2]!))));
        const accel = (Math.abs(turn - before) * 180) / Math.PI;
        if (accel > worstTurnAccel) {
          worstTurnAccel = accel;
          worstTurnAccelAt = i;
        }
      }
    }

    if (withinBeat < 60) {
      complaints.push(
        `only ${withinBeat} frame pairs fell inside a single beat, so the shot's motion was ` +
          'never really measured',
      );
    }
    if (worstDrift > TRACKSIDE_DRIFT) {
      complaints.push(
        `a trackside camera moved ${worstDrift.toFixed(4)} m in one frame (frame ` +
          `${worstDriftAt}) without the beat changing — it is meant to be bolted to the ` +
          'ground and to move only on a cut, so this is a shot that swims',
      );
    }
    if (worstTurnAccel > SHOT_TURN_ACCELERATION) {
      complaints.push(
        `the shot's turn rate changed by ${worstTurnAccel.toFixed(2)} deg/frame^2 within one ` +
          `beat (frame ${worstTurnAccelAt}), against ${SHOT_TURN_ACCELERATION} allowed — the ` +
          'camera is juddering rather than panning, which no still frame can show',
      );
    }
    if (shotEye.length === 0) {
      complaints.push('no frame of the ride had a live camera, so nothing measured whether a slide camera rolls');
    }
    if (worstTracksideLean > HORIZON_LEAN || worstChaseLean > HORIZON_LEAN) {
      complaints.push(
        `a slide camera's horizon leaned off the park's up: trackside worst ${worstTracksideLean.toFixed(3)}° ` +
          `(frame ${worstTracksideLeanAt}), chase worst ${worstChaseLean.toFixed(3)}° (frame ` +
          `${worstChaseLeanAt}), against ${HORIZON_LEAN}° allowed — the camera is rolling, and ` +
          'the slide\'s cameras only pan and tilt. Both lenses take `upFor` at the eye as their up ' +
          '(`SlideShotDirector.update`, `Building.levelTheChaseLens`)',
      );
    }
    write(
      `  the shot's lean: trackside worst ${worstTracksideLean.toFixed(4)}°, chase worst ` +
        `${worstChaseLean.toFixed(4)}° over ${shotEye.length} frames (allowed ${HORIZON_LEAN})\n`,
    );
    write(
      `  the shot, in motion: ${withinBeat} frame pairs inside a beat; worst trackside drift ` +
        `${worstDrift.toFixed(6)} m (allowed ${TRACKSIDE_DRIFT}); worst change in turn rate ` +
        `${worstTurnAccel.toFixed(3)} deg/frame^2 (allowed ${SHOT_TURN_ACCELERATION})\n`,
    );
    write(
      `  her drawn vertices against the drawn trough: nearest ${deepestInTrough.toFixed(3)} m ` +
        `(${deepestPart}, frame ${deepestFrame}), median frame's nearest ` +
        `${median(perFrameDeepest).toFixed(3)} m, ${framesInside} of ${ridingFrames} frames with ` +
        `any vertex inside (allowed ${TROUGH_CLEARANCE_FLOOR} m)\n`,
    );
  }

  // --------------------------------------------------- the cut, camera by camera
  //
  // **Every ridden frame has a camera.** A stretch of chute the plan does not
  // cover is a stretch the game renders through whatever was last set, and nobody
  // would find it until a child rode it.
  if (framesWithNoCamera > 0) {
    complaints.push(
      `${framesWithNoCamera} of ${ridingFrames} ridden frames had no live shot, or no camera ` +
        'to render one with — part of the ride is covered by neither the chase nor a ' +
        'trackside camera',
    );
  }

  // **Every camera in the plan is cut to.** One that is planned, placed and never
  // used is one nobody has ever looked through.
  const neverLive = plan.map((_, i) => i).filter((i) => !beatsLive.has(i));
  if (neverLive.length > 0) {
    complaints.push(
      `beats ${neverLive.join(', ')} of ${plan.length} were never live — they are in the shot ` +
        'plan but the ride never cuts to them',
    );
  }

  // **…and every one is measured.** Without this a beat could pass by never having
  // been sampled, which is a green light for a shot nothing ever looked at — the
  // exact failure this file's own first version shipped.
  const neverSampled = plan.map((_, i) => i).filter((i) => !beatsSampled.has(i));
  if (neverSampled.length > 0) {
    complaints.push(
      `beats ${neverSampled.join(', ')} were never sampled, so nothing below proves anything ` +
        'about them — the sampling interval has grown too coarse for the beats',
    );
  }

  // **Her body must read on a trackside camera.** This is the clause Jim's ruling
  // buys: the chase is allowed to be all head *because* these carry her body.
  if (trackside.length === 0) {
    voids.push('no trackside shot was measured at all, so her body was never checked');
  } else {
    const tooSmall = trackside.filter((s) => s.bodyPixels / s.framePixels < TRACKSIDE_BODY_FLOOR);
    if (tooSmall.length > 0) {
      const worst = tooSmall.reduce((a, b) => (b.bodyPixels < a.bodyPixels ? b : a));
      decisions.push(
        `the child's body is ${((worst.bodyPixels / worst.framePixels) * 100).toFixed(2)}% of the ` +
          `frame on beat ${worst.beat}'s trackside camera (ridden frame ${worst.frame}), against ` +
          `${(TRACKSIDE_BODY_FLOOR * 100).toFixed(2)}% required — ${tooSmall.length} of ` +
          `${trackside.length} trackside samples are under it. The trackside camera is the one ` +
          'that has to show her whole self; if it cannot, nothing in this ride does',
      );
    }
  }

  // **Nothing stands between a trackside eye and her, on any frame.** The clause
  // that actually catches a badly-placed camera: the pixel samples above are too
  // sparse to, as 40° of elevation proved by staying green.
  if (tracksideFrames === 0) {
    voids.push('no frame was ever on a trackside camera, so its sight line was never tested');
  } else if (tracksideBlockedFrames > 0) {
    decisions.push(
      `the chute or the castle stands between a trackside camera and the child on ` +
        `${tracksideBlockedFrames} of ${tracksideFrames} trackside frames (first at ridden ` +
        `frame ${firstBlockedFrame}) — she disappears behind scenery mid-shot. If this is the ` +
        'near hand-rail, the trackside elevation in `slide/cameras.ts` is too shallow; the ' +
        'sweep recorded there puts the threshold at 50°',
    );
  }

  // **She comes off the end into the balls in a shot of the pit, not of her
  // hat.** See LANDING_HEAD_SPAN.
  if (landingFrames === 0) {
    voids.push('no frame after the mouth was rastered on a trackside camera, so the landing shot was never measured');
  } else if (landingWorstShare > LANDING_HEAD_SPAN) {
    decisions.push(
      `her head reaches across ${(landingWorstShare * 100).toFixed(0)}% of the landing shot ` +
        `${landingWorstFrame} frames after she left the mouth — the trackside eye is ` +
        `${landingWorstReach.toFixed(2)} m from it, against at most ` +
        `${(LANDING_HEAD_SPAN * 100).toFixed(0)}% (${landingFrames} frames rastered). The eye that ` +
        'holds on her landing is stood over where she stops: `LANDING_EYE_CLEARANCE` in `slide/cameras.ts`',
    );
  }

  // **The chase is held to a different question, on purpose.** It may be all head
  // — that is the shape of a rider lying feet-first with a lens behind her, and
  // demanding body pixels here would fail correct behaviour. What it may not be
  // is *empty*: that is the state she was in for the whole ride at 26.65 m off
  // the chute, and it is what this file was written for.
  if (chase.length === 0) {
    // Rastered only when every clause is asked: the chase is code's question.
    if (all) voids.push('no chase shot was measured at all, so the chase camera was never checked');
  } else {
    const empty = chase.filter((s) => s.headPixels + s.bodyPixels === 0);
    if (empty.length > 0) {
      complaints.push(
        `the child is not on screen at all on ${empty.length} of ${chase.length} chase samples ` +
          `(first at ridden frame ${empty[0]?.frame}) — 0 px of her, head or body. She is ` +
          'allowed to be all head on this camera; she is not allowed to be absent from it',
      );
    }
  }
  if (uprightFrames > 0) {
    complaints.push(
      `the child rode sitting up for ${uprightFrames} of ${ridingFrames} frames — her body ` +
        `pointed ${worstAlong.toFixed(2)} along the chute at worst, against ` +
        `${RECLINED_ALONG_CHUTE} required (-1 is flat on her back, 0 is bolt upright); ` +
        'she is meant to be lying on her back, feet first',
    );
  }
  if (headForwardFrames > 0) {
    complaints.push(
      `the child had no measurable body axis for ${headForwardFrames} of ${ridingFrames} ` +
        'frames — her head and her feet were in the same place, so nothing was proved',
    );
  }
  if (worstHeadOffChute > ON_CHUTE) {
    complaints.push(
      `the child's head reached ${worstHeadOffChute.toFixed(2)} m from the chute against ` +
        `${ON_CHUTE.toFixed(2)} m of trough — she is lying across the slide, not along it`,
    );
  }
  if (!ridingNow && !(handBackStep <= HAND_BACK_STEP && worstGetUpStep <= HAND_BACK_STEP)) {
    complaints.push(
      `her head moved ${handBackStep.toFixed(3)} m the frame the slide let her go and up to ` +
        `${worstGetUpStep.toFixed(3)} m a frame while she got up, against ${HAND_BACK_STEP} m — she ` +
        'is snapped to her feet rather than getting up from where she lay in the balls (Jim: ' +
        '"she just appears at the bottom of the slide")',
    );
  }
  if (!ridingNow && !(turnedGettingUp <= GET_UP_TURN)) {
    complaints.push(`she turned ${turnedGettingUp.toFixed(0)}° as she got up out of the balls, against ${GET_UP_TURN}° — she spins round instead of sitting up the way she lies`);
  }
  if (!ridingNow && !(standsUp > Math.cos((5 * Math.PI) / 180))) {
    complaints.push(
      `${(1.5).toFixed(1)} s after the slide let her go she is ` +
        `${(Math.acos(Math.max(-1, Math.min(1, standsUp))) * (180 / Math.PI)).toFixed(1)}° off upright — ` +
        'she never finished getting up',
    );
  }
  if (worstSeatGap > ON_CHUTE) {
    complaints.push(
      `the camera's seat and the child are ${worstSeatGap.toFixed(2)} m apart at worst — ` +
        'the view and the rider are in different coordinate frames, which is exactly the ' +
        'bug this check exists for',
    );
  }

  if (trackside.length > 0 && chase.length > 0) {
    const worstTrackside = trackside.reduce((a, b) => (b.bodyPixels < a.bodyPixels ? b : a));
    const bestChaseBody = Math.max(...chase.map((s) => s.bodyPixels));
    notes.push(
      `check:slide-rider ok — ${ridingFrames} frames ridden, drawn throughout, ` +
        `worst ${worstOffChute.toFixed(2)} m off the chute (trough allows ${ON_CHUTE.toFixed(2)} m), ` +
        `seat within ${worstSeatGap.toFixed(2)} m, ` +
        `reclined throughout (body at most ${worstAlong.toFixed(2)} along the chute, ` +
        `head at most ${worstHeadRise.toFixed(2)} m over her feet and ` +
        `${worstHeadOffChute.toFixed(2)} m from the chute).\n` +
        `  All ${plan.length} beats live and sampled, every frame covered. Her body fills at least ` +
        `${((worstTrackside.bodyPixels / worstTrackside.framePixels) * 100).toFixed(2)}% of the ` +
        `frame on a trackside camera (floor ${(TRACKSIDE_BODY_FLOOR * 100).toFixed(2)}%), with ` +
        `nothing between the lens and her on any of ${tracksideFrames} trackside frames, and she ` +
        `is on screen on every chase sample — where she is allowed to be all head, and manages ` +
        `${bestChaseBody} px of body at best.`,
    );
  }
  return { voids, decisions, code: complaints, notes };

}
