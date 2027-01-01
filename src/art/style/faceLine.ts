import { CanvasTexture, Color, DataTexture, LinearFilter, RedFormat, Vector2, Vector4, type Material, type Texture } from 'three';
import { INK_COLOUR, INK_WIDTH_GLSL, inkView } from '../../core/inkLook';
import { paintOnDemand } from '../../core/paintedTexture';
import { ART } from './artPalette';

/**
 * **The ink line round painted eyes, noses, mouths and cheeks**, as wide on the
 * screen as the line round everything else (`core/inkPass.ts`), however near or
 * far the face is. A line painted into the picture could not do that: it would
 * be fat close up and gone at play distance.
 *
 * So each painted face has a small second picture of how far every point is
 * from the nearest edge, and the face's own shader draws the line from it. The
 * edges come from **running the face's own painter again** with a pen that only
 * notes shapes, so nobody writes down twice where an eye is. What has no edge
 * is left out: a soft blush, a catchlight, anything inside a shape already there.
 */
const EDGES = 'faceEdges';
const SIZE = 128;
/** How far from an edge the second picture reaches, in its own pixels, and in how many steps. */
const REACH = 4;
const STEPS = 12;
/** A line never covers more than this either side of an edge, in the same pixels: a small face keeps its eyes. */
const MOST = 2.5;

/** What a face's own strokes (a smile, a brow, a shut eye) are painted in: the line's colour, as they are lines. Asked, not kept: this file is loaded before the palette. */
export const faceStroke = (): number => INK_COLOUR;

export type FacePainter = (ctx: CanvasRenderingContext2D) => void;

/** The edges `paint` draws: round its solid shapes, and along its strokes. */
function edgesOf(paint: FacePainter): Path2D {
  const shine = `#${ART.shine.toString(16).padStart(6, '0')}`;
  const edges = new Path2D();
  let path = new Path2D();
  let state = { matrix: new DOMMatrix(), clipped: false };
  const stack: (typeof state)[] = [];
  const keep = (): void => {
    if (!state.clipped) edges.addPath(path, state.matrix);
  };
  const own: Record<string, unknown> = {
    fillStyle: '#000000',
    beginPath: () => (path = new Path2D()),
    save: () => stack.push({ ...state }),
    restore: () => (state = stack.pop() ?? state),
    translate: (x: number, y: number) => (state.matrix = state.matrix.translate(x, y)),
    scale: (x: number, y: number) => (state.matrix = state.matrix.scale(x, y)),
    rotate: (angle: number) => (state.matrix = state.matrix.rotate((angle * 180) / Math.PI)),
    clip: () => (state.clipped = true),
    fill: () => {
      const style = own['fillStyle'];
      if (typeof style === 'string' && style.length === 7 && style !== shine) keep();
    },
    stroke: keep,
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
  };
  paint(
    new Proxy(own, {
      get(_, name: string) {
        if (name in own) return own[name];
        // Shapes go into the path; anything else a painter does leaves no edge.
        return (...args: unknown[]) => (path as unknown as Record<string, ((...a: unknown[]) => void) | undefined>)[name]?.(...args);
      },
    }) as unknown as CanvasRenderingContext2D,
  );
  return edges;
}

/** Gives a painted face the picture its line is drawn from. `paint` draws on a canvas `width` by `height`; painted when first shown, as the face is. */
export function edgesFor<T extends Texture>(face: T, width: number, height: number, paint: FacePainter): T {
  const field = paintOnDemand(new CanvasTexture(null as unknown as HTMLCanvasElement), () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('faceLine: no 2D canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, SIZE, SIZE);
    const edges = new Path2D();
    edges.addPath(edgesOf(paint), new DOMMatrix().scale(SIZE / width, SIZE / height));
    ctx.lineCap = ctx.lineJoin = 'round';
    // Ever narrower and darker strokes: how dark a pixel ends up is how near it is.
    for (let step = STEPS; step > 0; step -= 1) {
      const far = ((step - 0.5) / STEPS) * 255;
      ctx.strokeStyle = `rgb(${far} ${far} ${far})`;
      ctx.lineWidth = 2 * REACH * (step / STEPS);
      ctx.stroke(edges);
    }
    return canvas;
  });
  field.format = RedFormat;
  field.minFilter = field.magFilter = LinearFilter;
  field.generateMipmaps = false;
  field.unpackAlignment = 1;
  field.flipY = face.flipY;
  field.needsUpdate = true;
  face.userData[EDGES] = field;
  face.addEventListener('dispose', () => field.dispose());
  return face;
}
/** What a picture with no edges is given: far from any. */
const NO_EDGES = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
NO_EDGES.needsUpdate = true;

/**
 * Has `material` draw the line on whatever face it shows, now or later. Asked
 * of every toon material as it is given a picture (`materials.ts`), so nobody
 * who puts a face on something has to remember. True when it was not doing so
 * already and its shader must be built again.
 */
export function inkFace(material: Material & { map?: Texture | null }): boolean {
  if (material.map?.userData[EDGES] === undefined || material.customProgramCacheKey().startsWith(FACE_KEY)) return false;
  material.onBeforeCompile = function (this: Material & { map?: Texture | null }, shader) {
    // Asked at every draw, so it changes with the expression.
    const shown = (): Texture => (this.map?.userData[EDGES] as Texture | undefined) ?? NO_EDGES;
    const edges = { get value() { return shown(); } };
    const flush = (part: keyof FaceFlush): { readonly value: unknown } => {
      const own = (): FaceFlush => flushes.get(this) ?? NO_FLUSH;
      return { get value() { return own()[part]; } };
    };
    Object.assign(shader.uniforms, { flushRed: flush('red'), flushSkin: flush('skin'), flushHow: flush('how'), flushEyes: flush('eyes') });
    Object.assign(shader.uniforms, { faceEdges: edges, faceInk: { value: inkColour(INK_COLOUR) }, inkLens: inkView.lens, inkWeight: inkView.weight });
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform vec3 flushRed, flushSkin; uniform vec2 flushHow; uniform vec4 flushEyes; uniform sampler2D faceEdges; uniform vec3 faceInk, inkWeight; uniform vec2 inkLens;\n${INK_WIDTH_GLSL}\nvoid main() {`)
      // Before the alpha test, or a face on a patch would lose a line that lies outside the paint.
      .replace(
        '#include <alphatest_fragment>',
        /* glsl */ `if (flushHow.y > 0.0) {
          vec3 was = diffuseColor.rgb;
          vec2 fromEye = (vec2(abs(vMapUv.x - 0.5), vMapUv.y) - flushEyes.xy) / flushEyes.zw;
          // An eye keeps its own colours; the skin of a shut one does not.
          float eye = (1.0 - smoothstep(0.95, 1.05, length(fromEye))) * smoothstep(0.03, 0.09, distance(was, flushSkin));
          const vec3 bright = vec3(0.2126, 0.7152, 0.0722);
          // What is painted on her still shows, in reds.
          vec3 red = flushRed * clamp(dot(was, bright) / dot(flushSkin, bright), 0.2, 1.25);
          // Evenly from her chin to her hair, and the last of it over all that is under that.
          float up = flushHow.x;
          float line = 0.13 + 0.44 * up + 0.6 * pow(up, 8.0);
          float there = min(1.0, up * 20.0) * (1.0 - smoothstep(line - 0.12, line + 0.12, clamp(vMapUv.y, 0.0, 1.0)));
          diffuseColor.rgb = mix(was, red, 0.94 * flushHow.y * there * (1.0 - eye));
        }
        float faceCover = 0.0;
        {
          const float t = 1.0 / ${SIZE}.0;
          float d = texture2D(faceEdges, vMapUv).r * ${REACH}.0;
          vec2 down = vec2(
            texture2D(faceEdges, vMapUv + vec2(t, 0.0)).r - texture2D(faceEdges, vMapUv - vec2(t, 0.0)).r,
            texture2D(faceEdges, vMapUv + vec2(0.0, t)).r - texture2D(faceEdges, vMapUv - vec2(0.0, t)).r);
          down = length(down) > 1e-3 ? normalize(down) : vec2(0.0, 1.0);
          // How much of the small picture one pixel of the screen covers, across the line.
          float each_ = max(length(vec2(dot(dFdx(vMapUv), down), dot(dFdy(vMapUv), down))) * ${SIZE}.0, 1e-4);
          vec2 wide = inkWidth(vViewPosition.z, inkLens.x, inkLens.y, inkWeight);
          float half_ = min(wide.x, ${MOST.toFixed(1)} / each_);
          faceCover = wide.y * min(half_ / 0.7, 1.0);
          half_ = max(half_, 0.7);
          faceCover *= 1.0 - smoothstep(half_ - 0.6, half_ + 0.6, d / each_);
          faceCover *= 1.0 - step(${REACH}.0 - 0.2, d);
          diffuseColor.a = max(diffuseColor.a, faceCover);
        }
        #include <alphatest_fragment>`,
      )
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, faceInk, faceCover);\n#include <fog_fragment>');
  };
  material.customProgramCacheKey = faceKey;
  return true;
}
/** The edges of a painted face, for whoever uploads textures ahead of need (`core/viewWarmup.ts`). */
export const edgesOfFace = (face: Texture | null | undefined): Texture | null => (face?.userData[EDGES] as Texture | undefined) ?? null;

/** What the key of a shader that draws the line begins with, whatever else it has been taught since (`coat.ts`). */
const FACE_KEY = 'faceLine';
const faceKey = (): string => FACE_KEY;

/** A face gone red: part of every face's shader, so none is built as one does. */
export interface FaceFlush {
  readonly red: Color;
  /** The face's own colour, which {@link red} takes the place of. */
  readonly skin: Color;
  /** How far up the face it has come, and how strong it is, 0 to 1 each. */
  readonly how: Vector2;
  /** Her eyes, in the face's picture: from its middle to each, how high, and half their width and height. */
  readonly eyes: Vector4;
}
const NO_FLUSH: FaceFlush = { red: new Color(), skin: new Color(1, 1, 1), how: new Vector2(), eyes: new Vector4(0, 0, 1, 1) };
const flushes = new WeakMap<Material, FaceFlush>();

/** `material` shows `flush` from now on, whatever is in it. */
export function flushOn(material: Material, flush: FaceFlush): void {
  flushes.set(material, flush);
}

/** The colour as the screen takes it: the line is mixed in after the picture is. */
const inkColour = (hex: number): Color => new Color(hex).convertLinearToSRGB();
