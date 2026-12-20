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
import type { ParkView, TvShow } from './shows';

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
 */

/** Seconds per kind of shot. */
const OPENER_SECONDS = 6.5;
const PLACE_SECONDS = 4.6;
const TEASER_SECONDS = 5.4;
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

  let shots: Shot[] = [];
  let total = 1;
  let clock = 0;

  /** The film, from this moment's park and this moment's unfound secrets. */
  const plan = (): void => {
    shots = [];
    const fountain = PARK_LAYOUT.fountain;
    shots.push(openerShot(fountain.x, fountain.z));
    for (const id of TOUR) {
      const entry = PARK_LAYOUT.entries.get(id);
      if (entry) shots.push(placeShot(entry));
    }
    const collection = gameStore.get().collection;
    const kept = new Set<string | null>();
    for (const secret of SECRETS) {
      if (collection[secret.id]?.discovered === true) continue;
      const place = SECRET_PLACES[secret.id];
      if (place !== undefined) kept.add(place);
    }
    for (const place of kept) {
      if (place === null) {
        shots.push(dashShot(fountain.x, fountain.z));
        continue;
      }
      const entry = PARK_LAYOUT.entries.get(place);
      if (entry) shots.push(teaserShot(entry));
    }
    total = shots.reduce((sum, shot) => sum + shot.seconds, 0);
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
    // Subtitled in the next slice of Jim's 20 Dec feedback.
    subtitle: () => null,
    rewind(): void {
      plan();
      clock = 0;
    },
    dispose(): void {
      veil.dispose();
      markMaterial.dispose();
      mark.dispose();
      for (const child of overlay.children) (child as Mesh).geometry.dispose();
    },
  };
}

/** A high, slow turn over the fountain: the whole park, to open. */
function openerShot(x: number, z: number): Shot {
  return {
    seconds: OPENER_SECONDS,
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
function placeShot(entry: PlacedEntry): Shot {
  const r = Math.min(22, Math.max(4, entry.boundingRadius));
  const facing = doorBearing(entry);
  const tall = TALL.has(entry.id);
  // Looking well down on a low place, so the top of the frame is still park
  // (second cut: at 27° down, a place near the edge was half horizon haze).
  const distance = tall ? r + 12 : r * 1.3 + 8;
  const height = distance * (tall ? 0.3 : 0.8);
  const look = tall ? Math.min(10, r * 0.45 + 2) : 1;
  return {
    seconds: PLACE_SECONDS,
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
function teaserShot(entry: PlacedEntry): Shot {
  const r = Math.min(22, Math.max(4, entry.boundingRadius));
  const facing = doorBearing(entry);
  const far = r + 16;
  const near = r * 0.6 + 6;
  return {
    seconds: TEASER_SECONDS,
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
function dashShot(x: number, z: number): Shot {
  const bearing = Math.PI * 0.75;
  return {
    seconds: TEASER_SECONDS * 0.7,
    fov: 50,
    mystery: true,
    pose(k, eye, at) {
      const d = 30 - k * 22;
      eye.set(x + Math.sin(bearing) * d, 0.45, z + Math.cos(bearing) * d);
      at.set(x, 1.2, z);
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
