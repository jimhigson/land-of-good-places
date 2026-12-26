import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { PALETTE } from '../../../core/palette';
import { ART } from '../../../art/style/artPalette';
import { Rng, smoothstep } from '../../../core/mathUtils';
import { blob } from '../../../art/style/asset';
import { addOutline, decal, disposeTree, groundMaterial, toonMaterial } from '../../../art/style/materials';
import {
  AXOLOTL_GOLD,
  AXOLOTL_LILAC,
  AXOLOTL_PINK,
  AXOLOTL_WILD,
  createAxolotl,
  type AxolotlHandle,
} from '../../../art/models/axolotl';
import { seaweed } from '../dressing';
import { CueMarks, SubtitleRun, type CueMark, type TvCue, type TvShow } from './shows';
import { renderInked } from '../../../core/inkPass';
import { notToon } from '../../../art/style/notToon';

/**
 * **"Axolotls!" — the nature documentary** (Jim, 20 Dec 2026: *"a documentary
 * about axolotls"*).
 *
 * A pond bed under clear green-blue water: sand, pebbles, round moss balls,
 * swaying weed, sunbeams slanting down through the water and bubbles rising
 * through them — and three axolotls, pink, gold and lilac, swimming their
 * own loops through it. Each swims in its own band of depth (gold low, pink
 * in the middle, lilac high), so their paths can cross on screen and never
 * through each other.
 *
 * Filmed the way a nature programme is, **and narrated** (Jim, 20 Dec 2026:
 * *"narrator subtitles telling real, true facts about axolotls … scenes match
 * what the subtitle says"*). Every fact is true: they live in a lake in
 * Mexico; they come in pink, gold, lilac and the wild dark speckly colour;
 * those frilly bits are gills, and they breathe through them under water;
 * their mouths make them look like they are smiling; one can grow a whole
 * new leg; and they keep their baby frills all their lives. Each shot is
 * on what its line is about — the colour named, the gills close, the face,
 * the leg growing back with a sparkle — and is as long as its lines take to
 * read ({@link SubtitleRun}). The shots are framed on the animals wherever
 * they have got to rather than on fixed spots, so the film can never cut to
 * an empty bit of pond. Then round again.
 */

/** The water: a clear green-blue, between the park's pond water and its leaves. */
const WATER = new Color(PALETTE.waterDeep).lerp(new Color(PALETTE.leafBlue), 0.45).getHex();

/** One shot of the film: what is said over it, and where the camera stands each moment of it. */
interface Shot {
  /** The narrator's lines; the shot holds as long as they take to read. */
  readonly lines: SubtitleRun;
  readonly fov: number;
  /** `u` runs 0 to 1 through the shot. Writes the camera's position and aim. */
  frame(u: number, eye: Vector3, aim: Vector3): void;
  /** The pink star's face, while this shot holds. */
  readonly smile?: boolean;
  /** The gold one's leg, `seconds` into the shot: 0 a bud to 1 whole. Omitted: whole. */
  readonly regrow?: (seconds: number) => number;
}

/** One swimmer: its model and its loop. */
interface Swimmer {
  readonly model: AxolotlHandle;
  /** Where it is at time `t` — a gentle loop through its own band of depth. */
  path(t: number, out: Vector3): Vector3;
  readonly at: Vector3;
  readonly heading: Vector3;
}

/**
 * **What her pets do at each line** (`TvShow.takeCue`): a hop at the
 * documentary's big moments, a happy face at its gentle ones. A line not here
 * is watched quietly.
 */
const LINE_CUES: ReadonlyMap<string, TvCue> = new Map<string, TvCue>([
  ['Axolotls!', 'big'],
  ['Pink!', 'small'],
  ['Gold!', 'small'],
  ['Lilac!', 'small'],
  ['And wild ones, dark and speckly!', 'small'],
  ['She breathes through them, under water!', 'small'],
  ['Axolotls always look like they are smiling!', 'big'],
  ['...it grows a brand new one!', 'big'],
  ['Goodbye, axolotls!', 'small'],
]);

/** Where the gold one holds still while its leg grows back: the open middle of the pond, at its own depth, the moss balls all round and below. */
const LEG_SPOT = new Vector3(0, 1.0, 0); // flat-ok: a point in the documentary's own scene, rendered into the TV's picture, never in the park
const LEG_FACING = new Vector3(0.25, 0, 0);
const UP = new Vector3(0, 1, 0); // flat-ok: the documentary's own scene, rendered into the TV's picture — its floor is its y = 0 plane, not the planet

export function createAxolotlShow(): TvShow {
  const scene = new Scene();
  scene.background = new Color(WATER);
  scene.fog = new Fog(WATER, 9, 30);
  const camera = new PerspectiveCamera(45, 16 / 9, 0.1, 80);

  // Lit from the surface: a bright, slightly cool sky and the sand bouncing
  // warm light back up under the animals' chins.
  scene.add(new HemisphereLight(PALETTE.waterFoam, PALETTE.pathSand, 1.5));
  const sun = new DirectionalLight(PALETTE.sunDay, 2.0);
  sun.position.set(3, 10, 4);
  scene.add(sun);
  const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.5);
  fill.position.set(-4, 3, -3);
  scene.add(fill);

  // ------------------------------------------------------------ the pond
  const rng = new Rng(0xa201);
  const sand = new Mesh(new CircleGeometry(34, 48), groundMaterial(PALETTE.pathSand));
  sand.rotation.x = -Math.PI / 2; // flat-ok: the documentary's own flat scene, never in the park
  scene.add(sand);

  const scenery = new Group();
  scene.add(scenery);
  // Weed round the edge of where they swim, in a loose ring, taller further out.
  for (let i = 0; i < 11; i += 1) {
    const angle = (i / 11) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const radius = rng.range(7.5, 12);
    const weed = seaweed(0xa210 + i, rng.range(1.6, 2.4));
    weed.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    scenery.add(weed);
  }
  // Moss balls on the sand — the gold one's favourite place.
  const mossBalls: Vector3[] = [];
  for (let i = 0; i < 5; i += 1) {
    const r = rng.range(0.35, 0.55);
    const ball = blob(r, toonMaterial(i % 2 === 0 ? PALETTE.leafDeep : PALETTE.leafMid), [1, 0.92, 1], 16);
    const angle = rng.range(0, Math.PI * 2);
    const radius = rng.range(2.2, 4.6);
    ball.position.set(Math.cos(angle) * radius, r * 0.9, Math.sin(angle) * radius);
    addOutline(ball, 0.03);
    scenery.add(ball);
    mossBalls.push(ball.position.clone());
  }
  // Pebbles.
  const pebbleColours = [PALETTE.stoneGreyLight, PALETTE.stonePinkLight, PALETTE.stoneGrey, PALETTE.flowerViolet];
  for (let i = 0; i < 12; i += 1) {
    const r = rng.range(0.18, 0.42);
    const pebble = decal(blob(r, toonMaterial(rng.pick(pebbleColours)), [1.2, 0.5, 1], 12));
    const angle = rng.range(0, Math.PI * 2);
    const radius = rng.range(1.5, 9);
    pebble.position.set(Math.cos(angle) * radius, r * 0.25, Math.sin(angle) * radius);
    scenery.add(pebble);
  }

  // Sunbeams: tall pale cones slanting down from the surface.
  const beamMaterial = notToon('light', new MeshBasicMaterial({
    color: ART.cream,
    transparent: true,
    opacity: 0.09,
    blending: AdditiveBlending,
    depthWrite: false,
    fog: false,
  }));
  const beams: Mesh[] = [];
  for (let i = 0; i < 5; i += 1) {
    const beam = decal(new Mesh(new ConeGeometry(1.4, 22, 16, 1, true), beamMaterial));
    beam.position.set(-6 + i * 3 + rng.range(-1, 1), 11, rng.range(-5, 2));
    beam.rotation.z = 0.28;
    scene.add(beam);
    beams.push(beam);
  }

  // Bubbles, rising and wobbling, one instanced mesh for all of them.
  const BUBBLES = 36;
  const bubbleMaterial = toonMaterial(PALETTE.waterFoam, { transparent: true, depthWrite: true, opacity: 0.75, glow: 0.5 });
  const bubbles = new InstancedMesh(new SphereGeometry(0.09, 10, 8), bubbleMaterial, BUBBLES);
  bubbles.frustumCulled = false;
  scene.add(bubbles);
  const bubbleSeeds = Array.from({ length: BUBBLES }, () => ({
    x: rng.range(-7, 7),
    z: rng.range(-6, 4),
    speed: rng.range(0.7, 1.3),
    size: rng.range(0.5, 1.4),
    offset: rng.range(0, 12),
  }));
  const bubbleMatrix = new Matrix4();
  const bubbleTurn = new Quaternion();
  const bubbleAt = new Vector3();
  const bubbleSize = new Vector3();

  // ----------------------------------------------------------- the stars
  const swimmer = (model: AxolotlHandle, path: Swimmer['path']): Swimmer => {
    scene.add(model.root);
    return { model, path, at: new Vector3(), heading: new Vector3(0, 0, 1) };
  };
  const pink = swimmer(createAxolotl(AXOLOTL_PINK, 0), (t, out) =>
    out.set(5 * Math.sin(t * 0.13), 2.1 + 0.35 * Math.sin(t * 0.31), 3.2 * Math.sin(t * 0.26 + 0.6)),
  );
  const gold = swimmer(createAxolotl(AXOLOTL_GOLD, 1.3), (t, out) =>
    out.set(3.6 * Math.sin(t * 0.11 + 2), 1.0 + 0.15 * Math.sin(t * 0.5), 3.6 * Math.cos(t * 0.11 + 2)),
  );
  const lilac = swimmer(createAxolotl(AXOLOTL_LILAC, 2.6), (t, out) =>
    out.set(-1 + 5.5 * Math.sin(t * 0.09 + 4), 3.6 + 0.3 * Math.sin(t * 0.27), -1.5 + 2.5 * Math.sin(t * 0.18)),
  );
  // The wild one, highest, nearest the light — its own band again.
  const wild = swimmer(createAxolotl(AXOLOTL_WILD, 3.9), (t, out) =>
    out.set(-2 + 4.5 * Math.sin(t * 0.1 + 1), 4.85 + 0.15 * Math.sin(t * 0.4), 1 + 3 * Math.cos(t * 0.14 + 1)),
  );
  const swimmers = [pink, gold, lilac, wild];

  // The sparkle round the gold one's leg as it grows back: little stars circling it.
  const SPARKS = 9;
  // Bright pink: they read against the gold one and the sand both.
  const sparkMaterial = notToon('spark', new MeshBasicMaterial({ color: PALETTE.markerPink, fog: false }));
  const sparks = new InstancedMesh(new OctahedronGeometry(0.04, 0), sparkMaterial, SPARKS);
  sparks.frustumCulled = false;
  sparks.visible = false;
  scene.add(sparks);
  const sparkAt = new Vector3();
  const legAt = new Vector3();
  const sparkSize = new Vector3();
  const sparkTurn = new Quaternion();
  const sparkMatrix = new Matrix4();
  const ahead = new Vector3();
  const look = new Matrix4();

  // ------------------------------------------------------------ the film
  const right = new Vector3();
  const side = new Vector3();
  /** Beside `one`, `out` metres off on its +X side, a little above, looking at it. */
  const besideOf = (one: Swimmer, out: number, lift: number, eye: Vector3, aim: Vector3): void => {
    side.crossVectors(UP, one.heading).normalize();
    eye.copy(one.at).addScaledVector(side, out).addScaledVector(one.heading, 0.6).addScaledVector(UP, lift);
    aim.copy(one.at).addScaledVector(one.heading, 0.3);
  };
  const say = (...lines: string[]): SubtitleRun => new SubtitleRun(lines);
  const legShot = say('If one hurts its leg...', '...it grows a brand new one!');
  const shots: readonly Shot[] = [
    // The pond, wide, the camera drifting slowly across it.
    {
      lines: say('This is a lake in Mexico.', 'Some very special animals live here.'),
      fov: 50,
      frame: (u, eye, aim) => {
        eye.set(-3 + 6 * u, 3.4, 12);
        aim.set(0, 1.8, 0);
      },
    },
    // Alongside the pink one as she swims.
    {
      lines: say('Axolotls!', 'Say it like this: AX-oh-lot-ul.'),
      fov: 40,
      frame: (_u, eye, aim) => {
        right.crossVectors(pink.heading, UP).normalize();
        eye.copy(pink.at).addScaledVector(right, 4.6).addScaledVector(UP, 0.5);
        aim.copy(pink.at);
      },
    },
    // The colours, each on the one it names.
    { lines: say('Axolotls come in lots of colours.', 'Pink!'), fov: 40, frame: (_u, eye, aim) => besideOf(pink, 3.2, 0.6, eye, aim) },
    { lines: say('Gold!'), fov: 40, frame: (_u, eye, aim) => besideOf(gold, 3.0, 0.5, eye, aim) },
    { lines: say('Lilac!'), fov: 40, frame: (_u, eye, aim) => besideOf(lilac, 3.0, 0.5, eye, aim) },
    // The wild one from a little above, so its speckly back shows.
    { lines: say('And wild ones, dark and speckly!'), fov: 40, frame: (_u, eye, aim) => besideOf(wild, 2.4, 1.3, eye, aim) },
    // Her gills, close, from the front and to the side, coming slowly round.
    {
      lines: say('See the frilly bits on her head?', 'Those are her gills.', 'She breathes through them, under water!'),
      fov: 36,
      frame: (u, eye, aim) => {
        side.crossVectors(UP, pink.heading).normalize();
        eye.copy(pink.at).addScaledVector(pink.heading, 1.9).addScaledVector(side, 1.4 - u * 1.0).addScaledVector(UP, 0.55);
        aim.copy(pink.at).addScaledVector(pink.heading, 0.45).addScaledVector(UP, 0.08);
      },
    },
    // Her face, close: the camera backs away in front of her as she comes on.
    {
      lines: say('And look at that face!', 'Axolotls always look like they are smiling!'),
      fov: 38,
      smile: true,
      frame: (u, eye, aim) => {
        eye.copy(pink.at).addScaledVector(pink.heading, 2.7 - u * 0.4).addScaledVector(UP, 0.25);
        aim.copy(pink.at).addScaledVector(pink.heading, 0.55);
      },
    },
    // Down among the moss balls with the gold one, low, from behind and beside.
    {
      lines: say('Axolotls have a super power.'),
      fov: 44,
      frame: (_u, eye, aim) => {
        right.crossVectors(gold.heading, UP).normalize();
        eye.copy(gold.at).addScaledVector(gold.heading, -3.4).addScaledVector(right, -1.8);
        eye.y = 0.55;
        aim.copy(gold.at).addScaledVector(gold.heading, 1.2);
      },
    },
    // Close beside its back leg, a little above — the leg a little bud,
    // which grows back whole, sparkling, on the second line. It holds still
    // in open water for this ({@link LEG_SPOT}).
    {
      lines: legShot,
      fov: 36,
      regrow: (seconds) => smoothstep(legShot.startOf(1) + 0.4, legShot.startOf(1) + 4.2, seconds),
      frame: (_u, eye, aim) => {
        gold.model.root.updateMatrixWorld(true);
        gold.model.regrowingLeg.getWorldPosition(legAt);
        side.crossVectors(UP, gold.heading).normalize();
        eye.copy(legAt).addScaledVector(side, 1.0).addScaledVector(gold.heading, 0.25).addScaledVector(UP, 0.3);
        aim.copy(legAt).addScaledVector(UP, 0.06);
      },
    },
    // The wild one's frills, close: grown up, and still frilly.
    {
      lines: say('Axolotls keep their baby frills all their lives.'),
      fov: 36,
      frame: (u, eye, aim) => {
        side.crossVectors(UP, wild.heading).normalize();
        eye.copy(wild.at).addScaledVector(wild.heading, 1.8).addScaledVector(side, -1.2 + u * 0.8).addScaledVector(UP, 0.6);
        aim.copy(wild.at).addScaledVector(wild.heading, 0.45).addScaledVector(UP, 0.1);
      },
    },
    // All four, wide, pushing slowly in.
    {
      lines: say('Goodbye, axolotls!'),
      fov: 48,
      frame: (u, eye, aim) => {
        eye.set(1.5, 7.4 - u * 1.4, 11 - u * 2.5);
        aim.set(0, 2.6, 0);
      },
    },
  ];
  const loop = shots.reduce((sum, shot) => sum + shot.lines.seconds, 0);
  // Her pets' cues, on the lines that are the documentary's big moments.
  const marks: CueMark[] = [];
  let shotStart = 0;
  for (const shot of shots) {
    shot.lines.lines.forEach((line, index) => {
      const kind = LINE_CUES.get(line);
      if (kind) marks.push({ at: shotStart + shot.lines.startOf(index), kind });
    });
    shotStart += shot.lines.seconds;
  }
  const cues = new CueMarks(marks, loop);

  // Swimmers run on their own clock from the first frame; only the film loops.
  let clock = 0;
  let filmStart = 0;
  /** The film has run out since it was last rewound, and nobody has been told. */
  let finished = false;
  const eye = new Vector3();
  const aim = new Vector3();

  /** The shot on now, and how far into it. */
  const now = (): { shot: Shot | undefined; into: number } => {
    let into = (clock - filmStart) % loop;
    let shot = shots[0];
    for (const candidate of shots) {
      shot = candidate;
      if (into < candidate.lines.seconds) break;
      into -= candidate.lines.seconds;
    }
    return { shot, into };
  };

  const pose = (): void => {
    const { shot, into } = now();
    for (const one of swimmers) {
      if (one === gold && shot?.regrow) {
        // Holding still for its leg: in the open middle of the pond, in its
        // own band of depth, where no moss ball can come between.
        one.at.copy(LEG_SPOT);
        ahead.copy(LEG_SPOT).add(LEG_FACING);
      } else {
        one.path(clock, one.at);
        one.path(clock + 0.25, ahead);
      }
      one.heading.copy(ahead).sub(one.at);
      const speed = one.heading.length() / 0.25;
      if (speed > 1e-4) one.heading.divideScalar(speed * 0.25);
      one.model.root.position.copy(one.at);
      // Face the way it is going, nose tipped up or down with its climb.
      look.lookAt(ahead, one.at, UP);
      one.model.root.quaternion.setFromRotationMatrix(look);
    }
    if (!shot) return;
    // The leg first: the leg shot frames on it.
    gold.model.regrowLeg(shot.regrow ? shot.regrow(into) : 1);
    const growing = shot.regrow !== undefined && into > legShot.startOf(1) && into < legShot.startOf(1) + 5.5;
    sparks.visible = growing;
    if (growing) {
      gold.model.root.updateMatrixWorld(true);
      gold.model.regrowingLeg.getWorldPosition(legAt);
      // Up quickly, held while the leg grows, away at the end.
      const since = into - legShot.startOf(1);
      const swell = Math.min(1, since / 0.6, (5.5 - since) / 0.8);
      // Round the leg itself, out from the body on this side.
      side.crossVectors(UP, gold.heading).normalize();
      legAt.addScaledVector(side, 0.18).addScaledVector(UP, -0.1);
      for (let i = 0; i < SPARKS; i += 1) {
        const angle = clock * 2.4 + (i / SPARKS) * Math.PI * 2;
        sparkAt.set(Math.cos(angle) * 0.17, Math.sin(clock * 3 + i) * 0.08, Math.sin(angle) * 0.17).add(legAt);
        sparkSize.setScalar(swell * (0.7 + 0.3 * Math.sin(clock * 9 + i * 1.7)));
        sparkTurn.setFromAxisAngle(UP, clock * 3 + i);
        sparkMatrix.compose(sparkAt, sparkTurn, sparkSize);
        sparks.setMatrixAt(i, sparkMatrix);
      }
      sparks.instanceMatrix.needsUpdate = true;
    }
    shot.frame(Math.min(1, into / shot.lines.seconds), eye, aim);
    camera.position.copy(eye);
    camera.lookAt(aim);
    if (camera.fov !== shot.fov) {
      camera.fov = shot.fov;
      camera.updateProjectionMatrix();
    }
    pink.model.setExpression(shot.smile ? 'happy' : 'neutral');
  };

  const advance = (dt: number): void => {
    // The end of the film — "Goodbye, axolotls!" is over — reached by playing
    // it: every start (sitting down, picking the channel) rewinds it, so no
    // showing can be joined in the middle.
    if (clock + dt - filmStart >= loop) finished = true;
    cues.pass(clock - filmStart, clock + dt - filmStart);
    clock += dt;
    // Holding still for its leg, the gold one hovers, its legs out, paddling.
    const holding = now().shot?.regrow !== undefined;
    for (const one of swimmers) {
      one.path(clock, one.at);
      one.path(clock + 0.25, ahead);
      one.model.swim(dt, holding && one === gold ? 0 : Math.min(1, ahead.distanceTo(one.at) / 0.25 / 1.2));
    }
    for (const beam of beams) beam.rotation.z = 0.28 + Math.sin(clock * 0.3 + beam.position.x) * 0.04;
    for (let i = 0; i < BUBBLES; i += 1) {
      const seed = bubbleSeeds[i];
      if (!seed) continue;
      const rise = ((clock * seed.speed + seed.offset) % 12) - 0.5;
      bubbleAt.set(seed.x + Math.sin(clock * 2 + seed.offset) * 0.12, rise, seed.z);
      bubbleSize.setScalar(seed.size);
      bubbleMatrix.compose(bubbleAt, bubbleTurn, bubbleSize);
      bubbles.setMatrixAt(i, bubbleMatrix);
    }
    bubbles.instanceMatrix.needsUpdate = true;
  };
  advance(0);

  return {
    id: 'axolotls',
    advance,
    draw(renderer: WebGLRenderer, target: WebGLRenderTarget): void {
      pose();
      camera.aspect = target.width / Math.max(1, target.height);
      camera.updateProjectionMatrix();
      renderer.setRenderTarget(target);
      renderer.setClearColor(WATER, 1);
      renderer.clear(true, true, true);
      renderInked(renderer, scene, camera);
    },
    warm(renderer: WebGLRenderer, target: WebGLRenderTarget): Promise<void> {
      pose();
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      // The sparkle is hidden most of the film; its program is wanted all the same.
      const sparksShown = sparks.visible;
      sparks.visible = true;
      try {
        return renderer.compileAsync(scene, camera).then(() => undefined);
      } finally {
        sparks.visible = sparksShown;
        renderer.setRenderTarget(previous);
      }
    },
    rewind(): void {
      filmStart = clock;
      finished = false;
    },
    takeFinished(): boolean {
      const was = finished;
      finished = false;
      return was;
    },
    seekToEnd(secondsLeft: number): void {
      filmStart = clock - Math.max(0, loop - secondsLeft);
      finished = false;
    },
    subtitle(): string | null {
      const { shot, into } = now();
      return shot ? shot.lines.at(into) : null;
    },
    takeCue: () => cues.take(),
    dispose(): void {
      for (const one of swimmers) one.model.dispose();
      disposeTree(scenery);
      sand.geometry.dispose();
      (sand.material as { dispose(): void }).dispose();
      for (const beam of beams) beam.geometry.dispose();
      beamMaterial.dispose();
      bubbles.geometry.dispose();
      bubbleMaterial.dispose();
      bubbles.dispose();
      sparks.geometry.dispose();
      sparkMaterial.dispose();
      sparks.dispose();
    },
  };
}
