import {
  CanvasTexture,
  Color,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { PALETTE } from '../../../core/palette';
import { ART } from '../../../art/style/artPalette';
import { gameStore, SECRETS } from '../../../state';
import { PARK_LAYOUT, type PlacedEntry } from '../../parkLayout';
import { CueMarks, SubtitleRun, type CueMark, type ParkView, type TvShow } from './shows';

/**
 * **"A show featuring all the things in the park, showing previews and hints
 * of secrets"** — Jim, 20 Dec 2026.
 *
 * The park on the telly is **the real park, live**: `Game` hands in a
 * {@link ParkView} that draws the world itself through this show's camera
 * (the sky, the rides, whoever is about), so what she sees is this seed's
 * park as it is right now — the same ferris wheel she can walk out to.
 *
 * The film is a fly-past: a high turn over the fountain to open, then a slow
 * swing past each place in the park in turn, starting from the side its door
 * faces. Then, for every place still keeping a secret from her (the
 * Cute-o-dex's `SECRETS` she has not done), a **teaser**: low down, a slow
 * creep towards its door through a plum vignette, a twinkling question mark
 * over it — and a cut before the camera gets there. It says *something is
 * here*, never what. When she has found everything the teasers are gone and
 * the tour simply goes round again.
 *
 * What the secrets are is read afresh every time round, so finding one in the
 * park takes its teaser off the telly.
 *
 * **Hosted** (Jim, 20 Dec 2026: *"a host welcomes her to the Land of Good
 * Places, then shows and talks up each real attraction as the camera flies
 * past it, inviting her to go and try it … it ends with the mysterious hints
 * of secrets"*). Sunny, a beaming sun with a microphone, presents from the
 * picture's top corner, bobbing while she talks; what she says is the
 * subtitles. Every place is named as the park names it and talked up for what
 * it really has; every secret gets a hint, never the answer. Each shot holds
 * as long as its lines take to read.
 */

/** Seconds per kind of shot, at the least: longer if what is said over it takes longer to read. */
const OPENER_SECONDS = 6.5;
const PLACE_SECONDS = 4.6;
const TEASER_SECONDS = 5.4;
/** Seconds into a shot before its first line comes up — past the dip at the cut. */
const LINE_LEAD = 0.35;
/** And after its last line, before the cut. */
const LINE_TAIL = 0.4;
/** Seconds of the dip to plum at each cut. */
const DIP_SECONDS = 0.32;

/** The places, in the order the tour visits them. Any not in this seed's park are skipped. */
const TOUR: readonly string[] = [
  'building',
  'ferrisWheel',
  'dodgems',
  'waterFight',
  'ballPit',
  'arcade',
  'stall.spookyHouse',
  'cruiserStation',
  'railRaceStation',
  'stall.facePaint',
  'stall.keychain',
  'reptileHouse',
  'library',
  'hotel',
];

/**
 * **What Sunny says over each place** — named as the park names it, talked up
 * for what is really there, and an invitation to go and try it. Short lines a
 * six-year-old can read.
 */
const PLACE_LINES: Readonly<Record<string, readonly string[]>> = {
  building: ['This is the castle!', 'Whoosh down its giant slide!'],
  ferrisWheel: ['The ferris wheel goes up and up...', '...all the way to space!'],
  dodgems: ['Bump! Bump! The dodgems!', 'Come and have a go!'],
  waterFight: ['Splash! The water fight!', "Don't worry, you'll dry off."],
  ballPit: ['The ball pit! Dive right in!'],
  arcade: ['The arcade has games to play.', 'What will you win in the claw machine?'],
  'stall.spookyHouse': ['The Spooky House. Oooooh!', "Don't worry, it's only a little bit spooky."],
  cruiserStation: ['Fly over the whole park on the Skyride!'],
  railRaceStation: ['Zoom round the track in the Rail Race!'],
  'stall.facePaint': ['Get your face painted!', 'Which pattern will you pick?'],
  'stall.keychain': ['Find cute keychains at the Keychain Stall.'],
  reptileHouse: ['The Reptile House!', 'Say hello to all the reptiles inside!'],
  library: ['The Library is full of stories.', 'Say hello to the owl!'],
  hotel: ['And this is the Land Hotel...', '...where you are right now!'],
};

/** Sunny's welcome, over the high turn above the fountain. */
const OPENER_LINES = ["Hello! I'm Sunny.", 'Welcome to the Land of Good Places!', "Let's fly round the park!"];
/** Before the first secret's hint. */
const SECRETS_LINE = 'But shhh... this park has secrets.';
/** Over the last shot, high and pulling away. */
const CLOSER_LINES = ['Go and try them all!', 'Bye for now!'];
/** Sunny's big lines, where her pets hop (`TvShow.takeCue`); every other line ending in "!" gets a happy face. */
const BIG_LINES: ReadonlySet<string> = new Set(['Welcome to the Land of Good Places!', '...all the way to space!', 'Whoosh down its giant slide!', 'Go and try them all!']);

/**
 * **A hint for each secret, never the answer** — what to do, or where to look,
 * said mysteriously. A place keeping two gets one hint (see `plan`).
 */
const SECRET_HINTS: Readonly<Record<string, string>> = {
  'secret.dust': 'Run really, really fast... and see what happens!',
  'secret.railRace': 'Can you beat the other cart on the rails?',
  'secret.keychain': 'Something here wants collecting...',
  'secret.metTheReptiles': 'Can you say hello to every animal in here?',
  'secret.snakeSpotter': 'Five baby snakes are hiding in here. Shhh!',
  'secret.storyTime': 'Sit on a cushion when the owl reads a story...',
  'secret.bigReader': 'Some big books here are for big readers...',
  'secret.babyDragon': 'Behind one shelf... something is sleeping.',
};

/** Places taller than they are wide, framed from lower down so their tops stay in shot. */
const TALL: ReadonlySet<string> = new Set(['building', 'ferrisWheel', 'hotel']);

/**
 * Which place keeps which secret — where a teaser points. Two secrets in one
 * place make one teaser. `null` is the fountain plaza: the dust cloud is
 * found by running, and the plaza is where she runs most.
 */
const SECRET_PLACES: Readonly<Record<string, string | null>> = {
  'secret.dust': null,
  'secret.railRace': 'railRaceStation',
  'secret.keychain': 'stall.keychain',
  'secret.metTheReptiles': 'reptileHouse',
  'secret.snakeSpotter': 'reptileHouse',
  'secret.storyTime': 'library',
  'secret.bigReader': 'library',
  'secret.babyDragon': 'library',
};

interface Shot {
  readonly seconds: number;
  /** What Sunny says over it. */
  readonly lines: SubtitleRun;
  /** Where the camera is, and what it looks at, `k` (0–1) of the way through. */
  pose(k: number, eye: Vector3, at: Vector3): void;
  readonly fov: number;
  /** A teaser: the vignette and the question mark. */
  readonly mystery: boolean;
}

export function createParkTourShow(parkView: () => ParkView | null): TvShow {
  const camera = new PerspectiveCamera(42, 16 / 9, 0.3, 420);
  const eye = new Vector3();
  const at = new Vector3();

  // The overlay: the dip, the vignette and the question mark, drawn over the
  // park in screen space.
  const overlay = new Scene();
  const overlayCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const veil = new ShaderMaterial({
    name: 'tv.parkTour.veil',
    uniforms: {
      plum: { value: displayRgb(ART.ink) },
      dip: { value: 0 },
      mystery: { value: 0 },
      aspect: { value: 16 / 9 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    // Raw display bytes out — the target stores what is written (SuiteTv's header).
    fragmentShader: /* glsl */ `
      uniform vec3 plum;
      uniform float dip;
      uniform float mystery;
      uniform float aspect;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
        float edge = smoothstep(0.42, 1.0, length(p));
        float a = max(dip, mystery * (0.12 + 0.62 * edge));
        // A whisper of noise, so a soft 8-bit gradient does not band.
        a += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
        gl_FragColor = vec4(plum, clamp(a, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  overlay.add(new Mesh(new PlaneGeometry(2, 2), veil));

  const mark = questionMark();
  const markMaterial = new MeshBasicMaterial({
    map: mark,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const markQuad = new Mesh(new PlaneGeometry(1, 1), markMaterial);
  markQuad.renderOrder = 1;
  overlay.add(markQuad);

  // Sunny, presenting from the top corner: her mouth closed, and open.
  const sunny = [sunnyFace(false), sunnyFace(true)] as const;
  const hostMaterial = new MeshBasicMaterial({
    map: sunny[0],
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const hostQuad = new Mesh(new PlaneGeometry(1, 1), hostMaterial);
  hostQuad.renderOrder = 2;
  overlay.add(hostQuad);

  let shots: Shot[] = [];
  let total = 1;
  let clock = 0;
  const cues = new CueMarks([], 1);

  /** The film, from this moment's park and this moment's unfound secrets. */
  const plan = (): void => {
    shots = [];
    const fountain = PARK_LAYOUT.fountain;
    shots.push(openerShot(fountain.x, fountain.z, OPENER_LINES));
    for (const id of TOUR) {
      const entry = PARK_LAYOUT.entries.get(id);
      if (entry) shots.push(placeShot(entry, PLACE_LINES[id] ?? []));
    }
    // Each place still keeping a secret, with one hint for it: the last it
    // keeps in the Cute-o-dex's order, which is the more exciting of a
    // place's two (the dragon over story time, the baby snakes over hello).
    const collection = gameStore.get().collection;
    const kept = new Map<string | null, string>();
    for (const secret of [...SECRETS].reverse()) {
      if (collection[secret.id]?.discovered === true) continue;
      const place = SECRET_PLACES[secret.id];
      const hint = SECRET_HINTS[secret.id];
      if (place !== undefined && hint !== undefined && !kept.has(place)) kept.set(place, hint);
    }
    let first = true;
    for (const [place, hint] of kept) {
      const lines = first ? [SECRETS_LINE, hint] : [hint];
      const entry = place === null ? null : PARK_LAYOUT.entries.get(place);
      if (place === null) shots.push(dashShot(fountain.x, fountain.z, lines));
      else if (entry) shots.push(teaserShot(entry, lines));
      else continue;
      first = false;
    }
    shots.push(closerShot(fountain.x, fountain.z, CLOSER_LINES));
    total = shots.reduce((sum, shot) => sum + shot.seconds, 0);
    // Her pets' cues: a hop at Sunny's big lines, a happy face at each place she invites her to.
    const marks: CueMark[] = [];
    let start = 0;
    for (const shot of shots) {
      shot.lines.lines.forEach((line, index) => {
        const kind = BIG_LINES.has(line) ? 'big' : line.endsWith('!') ? 'small' : null;
        if (kind) marks.push({ at: start + LINE_LEAD + shot.lines.startOf(index), kind });
      });
      start += shot.seconds;
    }
    cues.reset(marks, total);
  };

  /** The shot at `clock`, and how far into it. */
  const current = (): { shot: Shot; into: number } => {
    let t = clock % total;
    for (const shot of shots) {
      if (t < shot.seconds) return { shot, into: t };
      t -= shot.seconds;
    }
    const last = shots[shots.length - 1];
    if (!last) throw new Error('park tour: no shots');
    return { shot: last, into: last.seconds };
  };

  const pose = (aspect: number): { mystery: boolean; dip: number } => {
    const { shot, into } = current();
    shot.pose(into / shot.seconds, eye, at);
    camera.position.copy(eye);
    camera.lookAt(at);
    camera.fov = shot.fov;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const edge = Math.min(into, shot.seconds - into);
    return { mystery: shot.mystery, dip: 1 - smooth(Math.min(1, edge / DIP_SECONDS)) };
  };

  plan();

  return {
    id: 'parkTour',
    // High over the fountain, the whole park below: the tour's own poster.
    posterAt: OPENER_SECONDS * 0.4,
    advance(dt: number): void {
      const before = Math.floor(clock / total);
      cues.pass(clock, clock + dt);
      clock += dt;
      // Round again: re-read the park's secrets, so a found one's teaser goes.
      if (Math.floor(clock / total) !== before) {
        plan();
        clock = 0;
      }
    },
    draw(renderer: WebGLRenderer, target: WebGLRenderTarget): void {
      const aspect = target.width / Math.max(1, target.height);
      const { mystery, dip } = pose(aspect);
      const view = parkView();
      renderer.setRenderTarget(target);
      if (view) view.draw(renderer, camera, target);
      else {
        renderer.setClearColor(ART.ink, 1);
        renderer.clear(true, true, true);
      }
      veil.uniforms.dip!.value = view ? dip : 1;
      veil.uniforms.mystery!.value = mystery ? 1 : 0;
      veil.uniforms.aspect!.value = aspect;
      // The question mark: over the middle, a little high, breathing.
      const breathe = 1 + 0.07 * Math.sin(clock * 3.1);
      const size = 0.62 * breathe;
      markQuad.visible = mystery;
      markQuad.scale.set(size / aspect, size, 1);
      markQuad.position.set(0, 0.28, 0);
      markMaterial.opacity = mystery ? (1 - dip) * (0.78 + 0.22 * Math.sin(clock * 4.7)) : 0;
      // Sunny: bobbing and chattering while a line is up, still between lines.
      const { shot, into } = current();
      const talking = shot.lines.at(into - LINE_LEAD) !== null;
      const host = HOST_SIZE * (1 + (talking ? 0.03 * Math.sin(clock * 7) : 0));
      hostQuad.scale.set(host / aspect, host, 1);
      hostQuad.position.set(-1 + (HOST_MARGIN + HOST_SIZE / 2) / aspect, 1 - HOST_MARGIN - HOST_SIZE / 2 + (talking ? 0.02 * Math.sin(clock * 5) : 0), 0);
      hostMaterial.map = talking && Math.sin(clock * 15) > 0 ? sunny[1] : sunny[0];
      renderer.setRenderTarget(target);
      renderer.clearDepth();
      renderer.render(overlay, overlayCamera);
    },
    warm(renderer: WebGLRenderer, target: WebGLRenderTarget): Promise<void> {
      pose(target.width / Math.max(1, target.height));
      const view = parkView();
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      try {
        return Promise.all([
          renderer.compileAsync(overlay, overlayCamera),
          view ? view.warm(renderer, camera, target) : Promise.resolve(),
        ]).then(() => undefined);
      } finally {
        renderer.setRenderTarget(previous);
      }
    },
    subtitle(): string | null {
      const { shot, into } = current();
      return shot.lines.at(into - LINE_LEAD);
    },
    takeCue: () => cues.take(),
    rewind(): void {
      plan();
      clock = 0;
    },
    dispose(): void {
      veil.dispose();
      markMaterial.dispose();
      mark.dispose();
      hostMaterial.dispose();
      for (const face of sunny) face.dispose();
      for (const child of overlay.children) (child as Mesh).geometry.dispose();
    },
  };
}

/** What is said over a shot, and how long the shot must be to say it: at least `seconds`. */
function spoken(lines: readonly string[], seconds: number): { lines: SubtitleRun; seconds: number } {
  const run = new SubtitleRun(lines);
  return { lines: run, seconds: Math.max(seconds, LINE_LEAD + run.seconds + LINE_TAIL) };
}

/** A high, slow turn over the fountain: the whole park, to open. */
function openerShot(x: number, z: number, lines: readonly string[]): Shot {
  return {
    ...spoken(lines, OPENER_SECONDS),
    fov: 46,
    mystery: false,
    pose(k, eye, at) {
      const bearing = Math.PI * 0.25 + k * 0.55;
      eye.set(x + Math.sin(bearing) * 46, 30 - k * 4, z + Math.cos(bearing) * 46);
      at.set(x, 0, z);
    },
  };
}

/**
 * A slow swing past one place, from the side its door faces: far enough out
 * to see all of it, and looking down on it enough that the frame is the park
 * rather than the sky over it (first cut: level-ish shots of a low plot were
 * two-thirds pale sky). The tall ones are looked at from lower, and higher up
 * them, so their tops stay in.
 */
function placeShot(entry: PlacedEntry, lines: readonly string[]): Shot {
  const r = Math.min(22, Math.max(4, entry.boundingRadius));
  const facing = doorBearing(entry);
  const tall = TALL.has(entry.id);
  // Looking well down on a low place, so the top of the frame is still park
  // (second cut: at 27° down, a place near the edge was half horizon haze).
  const distance = tall ? r + 12 : r * 1.3 + 8;
  const height = distance * (tall ? 0.3 : 0.8);
  const look = tall ? Math.min(10, r * 0.45 + 2) : 1;
  return {
    ...spoken(lines, PLACE_SECONDS),
    fov: tall ? 48 : 40,
    mystery: false,
    pose(k, eye, at) {
      const bearing = facing - 0.38 + k * 0.76;
      eye.set(entry.x + Math.sin(bearing) * distance, height - k * 1.2, entry.z + Math.cos(bearing) * distance);
      at.set(entry.x, look, entry.z);
    },
  };
}

/**
 * A secret's teaser: low, at a child's eye height, creeping towards the door
 * of the place that keeps it — and cut before it arrives.
 */
function teaserShot(entry: PlacedEntry, lines: readonly string[]): Shot {
  const r = Math.min(22, Math.max(4, entry.boundingRadius));
  const facing = doorBearing(entry);
  const far = r + 16;
  const near = r * 0.6 + 6;
  return {
    ...spoken(lines, TEASER_SECONDS),
    fov: 38,
    mystery: true,
    pose(k, eye, at) {
      const d = far + (near - far) * smooth(k);
      const sway = Math.sin(k * Math.PI) * 0.12;
      eye.set(entry.x + Math.sin(facing + sway) * d, 2.6, entry.z + Math.cos(facing + sway) * d);
      at.set(entry.entranceX, 1.2, entry.entranceZ);
    },
  };
}

/** The dust cloud's teaser: a dash across the plaza at ankle height. Faster than walking — the hint. */
function dashShot(x: number, z: number, lines: readonly string[]): Shot {
  const bearing = Math.PI * 0.75;
  return {
    ...spoken(lines, TEASER_SECONDS * 0.7),
    fov: 50,
    mystery: true,
    pose(k, eye, at) {
      const d = 30 - k * 22;
      eye.set(x + Math.sin(bearing) * d, 0.45, z + Math.cos(bearing) * d);
      at.set(x, 1.2, z);
    },
  };
}

/** Up and away from the fountain, the whole park falling away below: to close. */
function closerShot(x: number, z: number, lines: readonly string[]): Shot {
  return {
    ...spoken(lines, OPENER_SECONDS),
    fov: 46,
    mystery: false,
    pose(k, eye, at) {
      const bearing = Math.PI * 1.1 + k * 0.4;
      const d = 40 + k * 18;
      eye.set(x + Math.sin(bearing) * d, 24 + k * 14, z + Math.cos(bearing) * d);
      at.set(x, 0, z);
    },
  };
}

/** The bearing, from a place's middle, of its door — the side it shows the park. */
function doorBearing(entry: PlacedEntry): number {
  const dx = entry.entranceX - entry.x;
  const dz = entry.entranceZ - entry.z;
  if (Math.hypot(dx, dz) < 0.5) return Math.PI * 0.25;
  return Math.atan2(dx, dz);
}

function smooth(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
}

/** Sunny's size in the picture, of its height, and her margin from its corner. */
const HOST_SIZE = 0.46;
const HOST_MARGIN = 0.05;

/**
 * **Sunny, the park tour's host** — a beaming sun with rosy cheeks and a
 * little microphone, drawn once into a canvas; `open` is her mouth mid-word.
 */
function sunnyFace(open: boolean): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext('2d');
  if (c) {
    const mid = size / 2;
    const ink = hexCss(ART.ink);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    // Her rays: soft rounded points all round.
    c.fillStyle = hexCss(PALETTE.slideChuteDeep);
    c.strokeStyle = ink;
    c.lineWidth = size * 0.018;
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const side = 0.16;
      c.beginPath();
      c.moveTo(mid + Math.cos(a - side) * size * 0.33, mid + Math.sin(a - side) * size * 0.33);
      c.lineTo(mid + Math.cos(a) * size * 0.48, mid + Math.sin(a) * size * 0.48);
      c.lineTo(mid + Math.cos(a + side) * size * 0.33, mid + Math.sin(a + side) * size * 0.33);
      c.closePath();
      c.fill();
      c.stroke();
    }
    // Her face.
    c.fillStyle = hexCss(PALETTE.markerLemon);
    c.beginPath();
    c.arc(mid, mid, size * 0.34, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = size * 0.024;
    c.stroke();
    // Cheeks.
    c.fillStyle = hexCss(PALETTE.cheek);
    for (const x of [-1, 1]) {
      c.beginPath();
      c.ellipse(mid + x * size * 0.19, mid + size * 0.07, size * 0.055, size * 0.035, 0, 0, Math.PI * 2);
      c.fill();
    }
    // Eyes, with a shine.
    for (const x of [-1, 1]) {
      c.fillStyle = ink;
      c.beginPath();
      c.ellipse(mid + x * size * 0.11, mid - size * 0.05, size * 0.035, size * 0.05, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = hexCss(PALETTE.blossomWhite);
      c.beginPath();
      c.arc(mid + x * size * 0.11 + size * 0.012, mid - size * 0.07, size * 0.013, 0, Math.PI * 2);
      c.fill();
    }
    // Her mouth: a smile, or open mid-word.
    c.strokeStyle = ink;
    c.lineWidth = size * 0.022;
    if (open) {
      c.fillStyle = ink;
      c.beginPath();
      c.ellipse(mid, mid + size * 0.1, size * 0.07, size * 0.06, 0, 0, Math.PI);
      c.closePath();
      c.fill();
      c.fillStyle = hexCss(PALETTE.markerPink);
      c.beginPath();
      c.ellipse(mid, mid + size * 0.14, size * 0.035, size * 0.018, 0, 0, Math.PI * 2);
      c.fill();
    } else {
      c.beginPath();
      c.arc(mid, mid + size * 0.04, size * 0.08, Math.PI * 0.15, Math.PI * 0.85);
      c.stroke();
    }
    // The microphone, held up at her chin.
    c.fillStyle = hexCss(PALETTE.stoneGrey);
    c.lineWidth = size * 0.016;
    c.save();
    c.translate(mid + size * 0.26, mid + size * 0.27);
    c.rotate(-0.5);
    c.fillRect(-size * 0.02, 0, size * 0.04, size * 0.12);
    c.strokeRect(-size * 0.02, 0, size * 0.04, size * 0.12);
    c.fillStyle = hexCss(PALETTE.markerPink);
    c.beginPath();
    c.arc(0, -size * 0.01, size * 0.045, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** A colour as the screen's own bytes, 0–1 — what a raw shader writes into the picture. */
function displayRgb(hex: number): Color {
  return new Color(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
}

/** The teaser's question mark: big, round, cream, with a soft pink glow. A shape, not a word. */
function questionMark(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    context.font = `900 ${size * 0.78}px "Baloo 2", "Nunito", system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.shadowColor = hexCss(PALETTE.markerPink);
    context.shadowBlur = size * 0.12;
    context.fillStyle = hexCss(PALETTE.blossomWhite);
    context.fillText('?', size / 2, size * 0.54);
    context.shadowBlur = 0;
    context.lineWidth = size * 0.025;
    context.strokeStyle = hexCss(ART.ink);
    context.strokeText('?', size / 2, size * 0.54);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function hexCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}
