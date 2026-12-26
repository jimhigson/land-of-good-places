import { CanvasTexture, Color, DataTexture, LinearFilter, RedFormat, type Material, type Texture } from 'three';
import { INK_LOOKS, INK_WIDTH_GLSL, LINE_MODE, LINES_DRAWN, inkView } from '../../core/inkLook';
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
export const faceStroke = (): number => (LINE_MODE === 'black' ? INK_LOOKS.black.colour : ART.ink);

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
  if (!LINES_DRAWN) return face;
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
  if (!LINES_DRAWN || material.map?.userData[EDGES] === undefined || material.customProgramCacheKey === faceKey) return false;
  const look = INK_LOOKS[LINE_MODE === 'tinted' ? 'tinted' : 'black'];
  material.onBeforeCompile = function (this: Material & { map?: Texture | null }, shader) {
    // Asked at every draw, so it changes with the expression.
    const shown = (): Texture => (this.map?.userData[EDGES] as Texture | undefined) ?? NO_EDGES;
    const edges = { get value() { return shown(); } };
    Object.assign(shader.uniforms, { faceEdges: edges, faceInk: { value: inkColour(look.colour) }, faceKeep: { value: look.keep }, inkLens: inkView.lens, inkWeight: inkView.weight });
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform sampler2D faceEdges; uniform vec3 faceInk, inkWeight; uniform vec2 inkLens; uniform float faceKeep;\n${INK_WIDTH_GLSL}\nvoid main() {`)
      // Before the alpha test, or a face on a patch would lose a line that lies outside the paint.
      .replace(
        '#include <alphatest_fragment>',
        /* glsl */ `float faceCover = 0.0;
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
          faceCover = wide.y * min(half_ / 0.7, 1.0) * (1.0 - faceKeep);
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
/** The edges of the face `material` shows, for whoever uploads textures ahead of need (`core/viewWarmup.ts`). */
export const edgesOfFace = (material: Material & { map?: Texture | null }): Texture | null => (material.map?.userData[EDGES] as Texture | undefined) ?? null;

const faceKey = (): string => 'faceLine';

/** The colour as the screen takes it: the line is mixed in after the picture is. */
const inkColour = (hex: number): Color => new Color(hex).convertLinearToSRGB();
