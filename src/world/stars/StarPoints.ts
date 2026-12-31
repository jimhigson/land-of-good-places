import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  InterleavedBufferAttribute,
  InterleavedBuffer,
  Matrix3,
  Points,
  ShaderMaterial,
  type IUniform,
} from 'three';
import { notToon } from '../../art/style/notToon';
import { BV_FROM, BV_TO, MAG_FROM, MAG_TO, STAR_BYTES } from './starPack';
import type { StarCatalogue } from './catalogue';

/** A star's colour by its B-V, made a little stronger than the eye sees it, so a red one looks red. Shared with the dome. */
export const STAR_GLSL = /* glsl */ `
  vec3 starColour(float bv) {
    vec3 c = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.98, 0.95), smoothstep(-0.25, 0.35, bv));
    c = mix(c, vec3(1.0, 0.86, 0.6), smoothstep(0.4, 1.0, bv));
    return mix(c, vec3(1.0, 0.62, 0.36), smoothstep(1.0, 1.7, bv));
  }
  /** How wide a star is drawn (roughly, thousandths of the picture's height) and how bright, by its magnitude. */
  float starWidth(float mag) { return 2.6 + 17.0 * pow(clamp((5.0 - mag) / 6.5, 0.0, 1.0), 1.5); }
  float starLight(float mag) { return mix(1.0, 0.16, smoothstep(1.6, 6.2, mag)); }
`;

/** One star's round of light, for a point sprite's `gl_PointCoord`: a small core and a soft edge. */
export const STAR_SPOT_GLSL = /* glsl */ `
  float starSpot(vec2 at) {
    float d = length(at - 0.5) * 2.0;
    return smoothstep(0.55, 0.15, d) + 0.45 * pow(max(0.0, 1.0 - d), 2.0);
  }
`;

/** The packed stars as a geometry's own buffers: `position` (the direction) and `look` (magnitude, colour). */
export function starGeometry(stars: StarCatalogue | null): BufferGeometry {
  const geometry = new BufferGeometry();
  if (!stars) {
    // One star nobody sees, so the shader is ready before the real ones are here.
    geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 1], 3));
    geometry.setAttribute('look', new Float32BufferAttribute([1, 0], 2));
    return geometry;
  }
  const shorts = new InterleavedBuffer(new Int16Array(stars.bytes.buffer), STAR_BYTES / 2);
  const bytes = new InterleavedBuffer(stars.bytes, STAR_BYTES);
  geometry.setAttribute('position', new InterleavedBufferAttribute(shorts, 3, 0, true));
  geometry.setAttribute('look', new InterleavedBufferAttribute(bytes, 2, 6, true));
  return geometry;
}

/**
 * **The night's stars, each one point** — drawn straight after the sky quad and
 * in its picture, one draw call and no work at all for the pixels between them.
 *
 * Every star is a fixed direction turned by {@link turn} and seen through the
 * camera's own axes (`Sky.setView`'s uniforms, shared, not copied), so it stays
 * put in the world however the camera turns.
 *
 * The follow camera looks down on her, so what shows past a roof's edge or over
 * a room's wall is truly the ground's side of the sky, with no stars in it. There
 * the stars are those she would see lifting her head the way the camera faces:
 * the real north-west sky, the right way up, horizon across the middle of the
 * picture and 42 degrees up at its top.
 */
export class StarPoints {
  readonly points: Points;
  /** Equatorial to world (`starTime.ts`'s `starsToWorld`). */
  readonly turn = new Matrix3();
  private readonly pixels: IUniform<number> = { value: 800 };
  private readonly strength: IUniform<number>;
  /** Drawn once as they are now, so the graphics card is ready for them. */
  warmed = false;

  constructor(sky: Record<string, IUniform>) {
    this.strength = sky.uStarStrength as IUniform<number>;
    const material = notToon('sky', new ShaderMaterial({
      // At the far end of the picture, as the sky is.
      depthTest: true,
      depthWrite: false,
      transparent: true,
      blending: AdditiveBlending,
      fog: false,
      uniforms: {
        uTurn: { value: this.turn },
        uPixels: this.pixels,
        ...Object.fromEntries(
          ['uStarStrength', 'uTime', 'uSpace', 'uPerspective', 'uViewRight', 'uViewUp', 'uViewForward', 'uTanHalfFovX', 'uTanHalfFovY', 'uAspect', 'uSkyOffset', 'uMoonPosition', 'uMoonVisible'].map((name) => [name, sky[name] as IUniform]),
        ),
      },
      vertexShader: /* glsl */ `
        attribute vec2 look;
        uniform mat3 uTurn;
        uniform float uPixels, uStarStrength, uTime, uSpace, uPerspective, uTanHalfFovX, uTanHalfFovY, uAspect, uMoonVisible;
        uniform vec3 uViewRight, uViewUp, uViewForward;
        uniform vec2 uSkyOffset, uMoonPosition;
        varying vec3 vLight;
        ${STAR_GLSL}
        void main() {
          vec3 star = uTurn * position;
          float mag = mix(${MAG_FROM.toFixed(2)}, ${MAG_TO.toFixed(2)}, look.x);
          vec3 seen;
          vec2 slide = vec2(0.0);
          if (uPerspective > 0.5) {
            seen = vec3(dot(star, uViewRight) / uTanHalfFovX, dot(star, uViewUp) / uTanHalfFovY, dot(star, uViewForward));
          } else {
            // Level, north-west, with a wide lens: see the class.
            const float half_ = 0.70710678;
            seen = vec3(dot(star.xz, vec2(half_, -half_)) / uAspect, star.y, dot(star.xz, vec2(-half_, -half_))) / vec3(0.9, 0.9, 1.0);
            slide = uSkyOffset / vec2(uAspect, 1.0);
          }
          vec2 ndc = seen.xy / max(seen.z, 1e-4) + slide;
          // Lost in the haze low down on the ground; all the way round in space.
          float light = starLight(mag) * mix(smoothstep(-0.04, 0.30, star.y), 1.0, uSpace) * uStarStrength;
          // The bright ones hardly twinkle and the faint ones do.
          float depth = mix(0.14, 0.45, smoothstep(1.0, 5.0, mag));
          light *= 1.0 - depth + depth * sin(uTime * 2.2 + fract(sin(dot(position.xy, vec2(127.1, 311.7))) * 437.585) * 40.0);
          // None shines through the moon.
          float fromMoon = length((ndc - uMoonPosition / vec2(uAspect, 1.0)) * vec2(uAspect, 1.0));
          light *= mix(1.0, smoothstep(0.08, 0.13, fromMoon), step(0.01, uMoonVisible));
          bool out_ = seen.z <= 1e-4 || light < 0.004;
          gl_Position = out_ ? vec4(2.0, 2.0, 0.0, 1.0) : vec4(ndc, 1.0, 1.0);
          gl_PointSize = max(2.0, starWidth(mag) * uPixels * 0.0013);
          vLight = starColour(mix(${BV_FROM.toFixed(2)}, ${BV_TO.toFixed(2)}, look.y)) * light;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vLight;
        ${STAR_SPOT_GLSL}
        void main() {
          gl_FragColor = vec4(vLight * starSpot(gl_PointCoord), 1.0);
          #include <colorspace_fragment>
        }
      `,
    }));
    this.points = new Points(starGeometry(null), material);
    this.points.name = 'the-stars';
    this.points.frustumCulled = false;
  }

  /** The real ones, once they are here. */
  fill(stars: StarCatalogue): void {
    this.points.geometry.dispose();
    this.points.geometry = starGeometry(stars);
    this.warmed = false;
  }

  /** Before the sky is drawn, into a picture `pixels` tall: by day there is nothing to draw. */
  ready(pixels: number): void {
    this.pixels.value = pixels;
    this.points.visible = !this.warmed || this.strength.value > 0.001;
    this.warmed = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as ShaderMaterial).dispose();
  }
}
