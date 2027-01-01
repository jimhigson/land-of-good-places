import {
  Color,
  DataTexture,
  DirectionalLight,
  Group,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  NoBlending,
  NormalBlending,
  RedFormat,
  RepeatWrapping,
  RGFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type BufferGeometry,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { notToon } from '../../art/style/notToon';
import { Rng } from '../../core/mathUtils';
import { GROUND_SPHERE_RADIUS } from '../parkSize';
import { CULLS_ITSELF } from '../cullSquares';
import { WIND_ALONG } from '../bowColour';
import { WEATHER_ORDER } from '../../core/inkPass';
import { air, WISPS } from '../../core/air';
import { pictureSlot } from '../../core/pictureView';
import { SCREEN_VERTEX, ScreenPass } from './screenPass';

/**
 * **Mist lying on the ground, and rays of sun through the air**, laid over the
 * finished picture from how far away everything in it is.
 *
 * It takes that depth ({@link Mist.before}) and never draws one of its own: the
 * outline pass has it already. It goes over the ink lines and under glass and
 * labels, so a far thing's lines soften into the mist with it.
 *
 * - **How it moves** is a small square of the ground, {@link CELLS}² over
 *   {@link ACROSS} metres, laid edge to edge over the park: a fluid stepped
 *   thirty times a second, that curls, and parts round whoever walks through
 *   it. (Jim chose it over two patterns sliding over each other, 26 Dec 2026.)
 * - **How it is lit**: brighter on the side of each bank the sun is on, and
 *   brighter still looking towards the sun.
 * - **Rays**: a quarter-size picture, marched through the air above each pixel,
 *   asking the sun's own shadow map what is lit.
 *
 * With no mist and no rays about, nothing here is done or drawn at all.
 */

const CELLS = 128;
/** The flow is stepped by this many seconds, however fast the screen is: every step blurs it a little, so more of them is less mist. */
const FLOW_STEP = 1 / 30;
const ACROSS = 96;
/** How many it can part round at once. */
export const MOVERS = 14;
/** No more steps than this in one frame, while it catches up from its first look. */
const MOST_STEPS = 6;
/** What it is behind by at first: a few seconds, so it never comes up as plain blobs. */
const FIRST_STEPS = 180;
/** How deep it lies, metres: a third as thick at this height as on the ground. */
const DEEP = 1.7;
/** Rays are drawn up to this high over the ground, in this many steps, at one part in this of the screen each way. */
const RAY_TOP = 13;
const RAY_STEPS = 20;
const RAY_SHARE = 4;
/** The mist is worked out at one part in this of the screen each way: it is soft, and all its sums are most of its cost. */
const MIST_SHARE = 4;

const metres = (value: number): string => value.toFixed(3);

/** From a pixel and its depth back to a place in the world. */
const PLACE = /* glsl */ `
  uniform highp sampler2D uDepth;
  uniform mat4 uUnproject;
  uniform mat4 uEyeWorld;
  uniform vec3 uSun;
  varying vec2 vUv;

  /** Where the ray through this pixel stops, and which way it goes. */
  vec3 seenAt(out vec3 eye, out vec3 ray, out float far) {
    float deep = texture2D(uDepth, vUv).r;
    vec4 view = uUnproject * vec4(vUv * 2.0 - 1.0, deep * 2.0 - 1.0, 1.0);
    view.xyz /= view.w;
    far = min(length(view.xyz), 600.0);
    eye = uEyeWorld[3].xyz;
    ray = normalize((uEyeWorld * vec4(view.xyz, 0.0)).xyz);
    return eye + ray * far;
  }
  float heightOf(vec3 p) { return length(p + vec3(0.0, PLANET, 0.0)) - PLANET; }
  vec2 columnOf(vec3 p) { return p.xz * PLANET / length(p + vec3(0.0, PLANET, 0.0)); }
`;

const FLOW_FRAGMENT = /* glsl */ `
  uniform sampler2D uState;
  uniform sampler2D uNoise;
  uniform vec4 uMovers[MOVERS];
  uniform float uWide[MOVERS];
  uniform float uTime;
  uniform float uDt;
  varying vec2 vUv;

  // State: how fast it goes (xy), how squashed it is (z), how much mist (w).
  void main() {
    float texel = 1.0 / CELLS;
    vec4 c = texture2D(uState, vUv);
    vec4 l = texture2D(uState, vUv - vec2(texel, 0.0));
    vec4 r = texture2D(uState, vUv + vec2(texel, 0.0));
    vec4 d = texture2D(uState, vUv - vec2(0.0, texel));
    vec4 u = texture2D(uState, vUv + vec2(0.0, texel));
    vec3 dx = (r.xyz - l.xyz) * 0.5;
    vec3 dy = (u.xyz - d.xyz) * 0.5;
    float squash = c.z - uDt * (dx.z * c.x + dy.z * c.y + (dx.x + dy.y) * c.z);
    squash = clamp(squash, 0.5, 3.0);

    vec4 was = texture2D(uState, vUv - uDt * c.xy * texel);
    vec2 speed = was.xy + uDt * 0.35 * (l.xy + r.xy + d.xy + u.xy - 4.0 * c.xy) - 0.34 * vec2(dx.z, dy.z);

    // A light wind that wanders, and eddies set going at the size of a bank.
    vec2 wind = 2.2 * ${WIND_ALONG};
    vec2 stir = texture2D(uNoise, vUv * 2.0 + vec2(uTime * 0.006, -uTime * 0.004)).rg - 0.5;
    speed += uDt * (0.25 * (wind - speed) + 4.0 * vec2(-stir.y, stir.x));

    // Whoever goes through it parts it, and it is carried along behind them.
    float swept = 0.0;
    for (int i = 0; i < MOVERS; i += 1) {
      if (uWide[i] <= 0.0) break;
      vec2 off = (fract(vUv - uMovers[i].xy + 0.5) - 0.5) * ACROSS;
      float near = exp(-dot(off, off) / uWide[i]);
      speed += near * uMovers[i].zw * uDt * 1.1;
      swept += near * length(uMovers[i].zw);
    }

    float bank = smoothstep(0.42, 0.68, texture2D(uNoise, vUv * 2.0 + vec2(uTime * 0.0016, uTime * 0.0009)).r);
    float mist = mix(was.w, bank, clamp(uDt * 0.24, 0.0, 1.0));
    mist *= 1.0 - clamp(swept * uDt * 1.1, 0.0, 0.6);
    gl_FragColor = vec4(clamp(speed, -14.0, 14.0), squash, mist);
  }
`;

const RAY_FRAGMENT = /* glsl */ `
  ${PLACE}
  uniform highp sampler2D uShadow;
  uniform mat4 uShadowMatrix;
  uniform sampler2D uNoise;

  float lit(vec3 p) {
    vec4 at = uShadowMatrix * vec4(p, 1.0);
    vec3 q = at.xyz / at.w;
    if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 1.0;
    return 1.0 - smoothstep(0.0, 0.004, q.z - texture2D(uShadow, q.xy).r);
  }

  void main() {
    vec3 eye; vec3 ray; float far;
    vec3 end = seenAt(eye, ray, far);
    // The first stretch of it under RAY_TOP, the ground taken as flat over so
    // short a way.
    far = min(far, 110.0);
    float low = heightOf(eye + ray * far);
    float high = heightOf(eye);
    float leaves = far * clamp((high - RAY_TOP) / (abs(high - low) < 0.01 ? 0.01 : high - low), 0.0, 1.0);
    float from = high > RAY_TOP ? leaves : 0.0;
    float to = high > RAY_TOP || low < RAY_TOP ? far : leaves;
    to = low > RAY_TOP && high > RAY_TOP ? from : min(to, from + 45.0);
    float stretch = (to - from) / RAY_STEPS;
    // Sixteen starts in every four by four, so the blur that size takes them out whole.
    vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
    vec2 half_ = floor(cell / 2.0);
    vec2 odd = cell - 2.0 * half_;
    float start = (4.0 * mod(2.0 * odd.x + 3.0 * odd.y, 4.0) + mod(2.0 * half_.x + 3.0 * half_.y, 4.0) + 0.5) / 16.0;
    float sum = 0.0;
    for (float i = 0.0; i < RAY_STEPS; i += 1.0) {
      vec3 p = eye + ray * (from + (i + start) * stretch);
      // A shaft is known by where it lands, so its pool of light stays put as the sun moves.
      vec3 out_ = normalize(p + vec3(0.0, PLANET, 0.0));
      float gap = texture2D(uNoise, columnOf(p - uSun * max(heightOf(p), 0.0) / max(dot(uSun, out_), 0.3)) / 21.0).g;
      float shaft = smoothstep(0.6, 0.76, gap);
      if (shaft > 0.01) sum += shaft * lit(p) * (1.0 - smoothstep(0.55 * RAY_TOP, RAY_TOP, heightOf(p)));
    }
    // Along the ground it looks through far more of it than from above: no brighter for that.
    gl_FragColor = vec4(min(sum * stretch / 6.5 * min(1.0, 22.0 / max(to - from, 0.1)), 1.0), 0.0, 0.0, 1.0);
  }
`;

/** How much mist is in front of a pixel, and how much of the sun it has caught. */
const MIST_THERE = /* glsl */ `
  ${PLACE}
  uniform sampler2D uState;
  uniform sampler2D uNoise;
  uniform float uMist;
  uniform float uTime;
  uniform vec4 air;
  ${WISPS}
  float mistOver(vec2 column) {
    vec2 at = column / ACROSS;
    vec4 state = texture2D(uState, at);
    // Finer than the flow's own squares: torn along by it.
    float fine = texture2D(uNoise, at * 5.0 - state.xy * 0.012 + vec2(uTime * -0.012, uTime * -0.006)).r;
    return smoothstep(0.08, 0.72, state.w - (1.0 - fine) * 0.2);
  }

  /** The sun caught, 0..1, and the cover. */
  vec2 mistThere(vec3 eye, vec3 ray, float far, vec3 end) {
    float low = heightOf(end);
    float high = heightOf(eye);
    float drop = (high - low) / DEEP;
    // How much mist lies along the way: thickest on the ground, thinning upwards.
    float along = exp(-max(low, air.z > 0.5 ? 0.0 : -1.5) / DEEP) * (abs(drop) > 0.01 ? (1.0 - exp(-drop)) / drop : 1.0) * far;

    // Looked at where the ray is at three heights, so a bank has a top and a side.
    float slope = far / max(high - low, 0.01);
    vec2 a = columnOf(end);
    vec2 b = columnOf(end - ray * min(slope * 0.7, far));
    vec2 c = columnOf(end - ray * min(slope * 1.6, far));
    float bank = mistOver(a) * 0.45 + mistOver(b) * 0.33 + mistOver(c) * 0.22;
    // Less mist on the side the sun is on: the light gets in there.
    float behind = mistOver(b + uSun.xz * 2.6);
    float caught = clamp(0.5 + 1.6 * (bank - behind), 0.0, 1.0);
    float glow = pow(0.5 + 0.5 * dot(ray, uSun), 5.0);
    float cover = 1.0 - exp(-uMist * along * (0.008 + 0.4 * bank * bank));
    return vec2(clamp(caught * 0.75 + glow * 0.6, 0.0, 1.0), 0.6 * (1.0 - exp(-cover / 0.6 * 1.3)));
  }
`;

const MIST_FRAGMENT = /* glsl */ `
  ${MIST_THERE}
  uniform sampler2D uSmall;
  uniform sampler2D uRays;
  uniform vec2 uRaySize;
  uniform vec3 uShade;
  uniform vec3 uLit;
  uniform vec3 uSunlight;
  uniform float uBeams;

  void main() {
    vec3 eye; vec3 ray; float far; vec3 end;
    vec3 outColour = vec3(0.0);
    float cover = 0.0;

    if (uMist > 0.003) {
      // Soft enough to be taken from the small picture, but at the edge of a
      // thing, where that runs across from what is behind it, worked out here.
      vec4 small = texture2D(uSmall, vUv);
      vec2 there = small.xy;
      if (small.z > 0.0) {
        end = seenAt(eye, ray, far);
        there = mistThere(eye, ray, far, end);
      }
      cover = there.y;
      if (air.z < 0.5) {
        // Three flat steps of it, and two of light, whose edges are wisps.
        end = seenAt(eye, ray, far);
        float wisp = wispAt(end * 1.7, air.xy * 1.7), deep = cover * 5.6 + 0.9 * wisp * smoothstep(0.0, 0.8, cover * 5.6);
        float wide = clamp(fwidth(deep), 0.02, 1.0), edge = floor(deep + 0.5);
        cover = clamp(edge - 1.0 + clamp((deep - edge) / wide + 0.5, 0.0, 1.0), 0.0, 3.0) * 0.19;
        float glow = there.x * 2.0 + 0.3 * wisp;
        there.x = 0.25 + 0.5 * clamp((glow - 1.0) / max(fwidth(glow), 0.02) + 0.5, 0.0, 1.0);
      }
      gl_FragColor = vec4(mix(uShade, uLit, there.x), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      outColour = gl_FragColor.rgb * cover;
    }
    if (uBeams > 0.003) {
      end = seenAt(eye, ray, far);
      float towards = 0.5 + 0.5 * dot(ray, uSun);
      // Sixteen looks round the pixel hide the steps the rays were marched in.
      vec2 e = 1.0 / uRaySize;
      float shaft = 0.0;
      for (float y = -1.5; y < 2.0; y += 1.0) for (float x = -1.5; x < 2.0; x += 1.0) shaft += texture2D(uRays, vUv + e * vec2(x, y)).r;
      // Seen against things and never against the sky, or every roof has a pale edge.
      shaft *= (1.0 - smoothstep(100.0, 220.0, far)) / 16.0;
      outColour += uSunlight * shaft * uBeams * (0.38 + 0.5 * towards * towards);
    }
    gl_FragColor = vec4(outColour, cover);
  }
`;

/**
 * The mist worked out for one pixel in {@link MIST_SHARE}² of the screen: the
 * sun it has caught, its cover, and whether the edge of anything runs through it.
 */
const SMALL_FRAGMENT = /* glsl */ `
  ${MIST_THERE}
  void main() {
    vec3 eye; vec3 ray; float far;
    vec3 end = seenAt(eye, ray, far);
    // Depth goes up evenly over anything flat: where it does not, there is an edge.
    ivec2 last = textureSize(uDepth, 0) - 1;
    ivec2 at = ivec2(vUv * vec2(last + 1));
    float here = texelFetch(uDepth, min(at, last), 0).r;
    float bend = 0.0;
    for (int i = 0; i < 4; i += 1) {
      ivec2 way = MIST_REACH * (i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(0, 1) : i == 2 ? ivec2(1, 1) : ivec2(1, -1));
      bend = max(bend, abs(texelFetch(uDepth, clamp(at + way, ivec2(0), last), 0).r + texelFetch(uDepth, clamp(at - way, ivec2(0), last), 0).r - 2.0 * here));
    }
    gl_FragColor = vec4(mistThere(eye, ray, far, end), bend > 0.03 * (1.0 - here) ? 1.0 : 0.0, 1.0);
  }
`;

/** As strong as the sun gets at noon on a sunny day (`DayNight`). */
const NOON_LIGHT = 2.05;

const _white = /* @__PURE__ */ new Color(1, 1, 1);

export class Mist {
  readonly group = new Group();
  /** What is laid over the picture: in the see-through queue, over the lines and under glass and labels. Shown for the game's own view only (`WeatherShow.over`). */
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly noise: DataTexture;
  private readonly states: WebGLRenderTarget[] = [];
  /** The sun's rays and the mist at a part of the picture's size: one of each for each view of the screen (`core/pictureView.ts`), each fitted to its own view. */
  private readonly rays: WebGLRenderTarget[] = [];
  private readonly step: ShaderMaterial;
  private readonly march: ShaderMaterial;
  private readonly small: WebGLRenderTarget[] = [];
  private readonly look: ShaderMaterial;
  private readonly pass: ScreenPass;
  private owed = FIRST_STEPS * FLOW_STEP;
  private made = false;
  private readonly shared = {
    uDepth: { value: null as Texture | null },
    uUnproject: { value: new Matrix4() },
    uEyeWorld: { value: new Matrix4() },
    // flat-ok: only its first value: a direction to or from the sun, written every frame
    uSun: { value: new Vector3(0, 1, 0) },
    uNoise: { value: null as Texture | null },
    uState: { value: null as Texture | null },
    uTime: { value: 0 },
    air: { value: air },
  };

  constructor() {
    this.noise = tiledNoise(CELLS);
    this.shared.uNoise.value = this.noise;
    const defines = {
      PLANET: metres(GROUND_SPHERE_RADIUS), CELLS: metres(CELLS), ACROSS: metres(ACROSS), DEEP: metres(DEEP),
      RAY_TOP: metres(RAY_TOP), RAY_STEPS: metres(RAY_STEPS), MOVERS, MIST_REACH: MIST_SHARE / 2,
    };
    const pass = (name: string, fragmentShader: string, uniforms: ShaderMaterial['uniforms']): ShaderMaterial =>
      notToon('air', new ShaderMaterial({
        name, defines, vertexShader: SCREEN_VERTEX, fragmentShader, blending: NoBlending, depthTest: false, depthWrite: false,
        uniforms: { ...this.shared, ...uniforms },
      }));
    this.step = pass('mist-flow', FLOW_FRAGMENT, { uMovers: { value: new Float32Array(MOVERS * 4) }, uWide: { value: new Float32Array(MOVERS) }, uDt: { value: 0 } });
    this.march = pass('sun-rays', RAY_FRAGMENT, {
      uShadow: { value: null }, uShadowMatrix: { value: new Matrix4() },
    });
    for (let i = 0; i < 2; i += 1) {
      this.states.push(new WebGLRenderTarget(CELLS, CELLS, {
        type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping,
      }));
    }
    const [rays, small] = this.pictures(0);
    // The same `uMist` as the layer's own.
    const uMist = { value: 0 };
    this.look = pass('mist-small', SMALL_FRAGMENT, { uMist });
    this.pass = new ScreenPass(this.step);

    const over = pass('mist', MIST_FRAGMENT, {
      uRays: { value: rays.texture }, uRaySize: { value: new Vector2(1, 1) }, uShade: { value: new Color() }, uLit: { value: new Color() },
      uSunlight: { value: new Color() }, uMist, uSmall: { value: small.texture }, uBeams: { value: 0 },
    });
    over.setValues({ transparent: true, premultipliedAlpha: true, blending: NormalBlending });
    this.mesh = new Mesh(this.pass.screen, over);
    this.mesh.name = 'mist';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.group.name = 'mist';
    this.group.renderOrder = WEATHER_ORDER;
    this.group.userData[CULLS_ITSELF] = 'mist: the whole screen, always';
    this.group.add(this.mesh);
    // The boot draws everything there is once, behind its cover: the two that
    // are never in the scene are made then, not on the first misty morning.
    this.mesh.onBeforeRender = (renderer) => {
      if (this.made) return;
      this.made = true;
      const target = renderer.getRenderTarget();
      this.flow(renderer);
      this.pass.draw(renderer, this.march, rays);
      this.pass.draw(renderer, this.look, small);
      renderer.setRenderTarget(target);
    };
  }

  /** The rays' picture and the mist's for the `slot`th view of the screen, made when first asked for. */
  private pictures(slot: number): readonly [WebGLRenderTarget, WebGLRenderTarget] {
    const rays = (this.rays[slot] ??= new WebGLRenderTarget(1, 1, { format: RedFormat, type: UnsignedByteType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));
    const small = (this.small[slot] ??= new WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));
    return [rays, small];
  }

  /** Bytes its pictures hold. */
  get bytes(): number {
    let bytes = CELLS * CELLS * 2 + this.states.length * CELLS * CELLS * 8;
    for (const rays of this.rays) bytes += rays.width * rays.height;
    for (const small of this.small) bytes += small.width * small.height * 4;
    return bytes;
  }

  /** Whether there is any of it to draw. */
  get about(): boolean {
    return this.uniforms['uMist']!.value > 0.003 || this.uniforms['uBeams']!.value > 0.003;
  }

  private get uniforms(): ShaderMaterial['uniforms'] {
    return this.mesh.material.uniforms;
  }

  /** `mist` and `beams` are how much of each there is, 0..1. */
  update(dt: number, elapsed: number, mist: number, beams: number, sun: Readonly<Vector3>, light: DirectionalLight, haze: Color): void {
    const u = this.uniforms;
    u['uMist']!.value = mist;
    // Fainter in a light that is strong already: they are more of the same.
    u['uBeams']!.value = beams * Math.min(1, Math.pow(NOON_LIGHT / light.intensity, 1.5));
    if (!this.about) return;
    this.shared.uTime.value = elapsed;
    this.shared.uSun.value.copy(sun);
    (u['uShade']!.value as Color).copy(haze).multiplyScalar(0.86);
    (u['uLit']!.value as Color).copy(haze).lerp(_white, 0.35).lerp(light.color, 0.5);
    (u['uSunlight']!.value as Color).copy(light.color);
    this.owed += Math.min(dt, 3 * FLOW_STEP);
  }

  /** The `index`th thing going through it: where it is, how fast it goes, metres a second, and how wide it is, metres squared. A width of nought ends the list. */
  part(index: number, at: Readonly<Vector3>, goingX: number, goingZ: number, wide: number): void {
    const scale = GROUND_SPHERE_RADIUS / Math.hypot(at.x, at.y + GROUND_SPHERE_RADIUS, at.z) / ACROSS;
    (this.step.uniforms['uMovers']!.value as Float32Array).set([at.x * scale, at.z * scale, goingX, goingZ], index * 4);
    (this.step.uniforms['uWide']!.value as Float32Array)[index] = wide;
  }

  /** Before the screen is touched, once it is known how far everything in the picture is: `depth` is `1` where there is only sky. */
  before(renderer: WebGLRenderer, camera: PerspectiveCamera, depth: Texture, light: DirectionalLight): void {
    const target = renderer.getRenderTarget();
    const uniforms = this.uniforms;
    // This view's own, and what is laid over its picture reads them.
    const [rays, small] = this.pictures(pictureSlot(renderer));
    uniforms['uRays']!.value = rays.texture;
    uniforms['uSmall']!.value = small.texture;
    this.shared.uDepth.value = depth;
    this.shared.uUnproject.value.copy(camera.projectionMatrixInverse);
    this.shared.uEyeWorld.value.copy(camera.matrixWorld);

    if (uniforms['uMist']!.value > 0.003) {
      const times = Math.min(Math.floor(this.owed / FLOW_STEP), MOST_STEPS);
      for (let i = 0; i < times; i += 1) this.flow(renderer);
      this.owed -= times * FLOW_STEP;
      this.pass.fit(renderer, target, small, MIST_SHARE);
      this.pass.draw(renderer, this.look, small);
    }
    const map = light.shadow.map?.texture;
    if (uniforms['uBeams']!.value > 0.003 && map) {
      this.pass.fit(renderer, target, rays, RAY_SHARE);
      (uniforms['uRaySize']!.value as Vector2).set(rays.width, rays.height);
      const m = this.march.uniforms;
      m['uShadow']!.value = map;
      (m['uShadowMatrix']!.value as Matrix4).copy(light.shadow.matrix);
      this.pass.draw(renderer, this.march, rays);
    }
    renderer.setRenderTarget(target);
  }

  private flow(renderer: WebGLRenderer): void {
    const [from, to] = this.states;
    if (!from || !to) return;
    this.step.uniforms['uDt']!.value = FLOW_STEP;
    this.shared.uState.value = from.texture;
    this.pass.draw(renderer, this.step, to);
    this.shared.uState.value = to.texture;
    this.states.reverse();
  }

  dispose(): void {
    this.pass.dispose();
    this.noise.dispose();
    for (const rays of this.rays) rays.dispose();
    for (const small of this.small) small.dispose();
    for (const state of this.states) state.dispose();
    for (const material of [this.step, this.march, this.look, this.mesh.material]) material.dispose();
  }
}

/** Two soft patterns that meet themselves at every edge, a byte each: 32 KB. */
function tiledNoise(size: number): DataTexture {
  const rng = new Rng(0x315f);
  const bytes = new Uint8Array(size * size * 2);
  for (let part = 0; part < 2; part += 1) {
    const sum = new Float32Array(size * size);
    let weight = 1;
    for (let cells = part === 0 ? 6 : 9; cells <= 48; cells *= 2, weight *= 0.5) {
      const grid = Array.from({ length: cells * cells }, () => rng.unit());
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const gx = (x / size) * cells;
          const gy = (y / size) * cells;
          const ix = Math.floor(gx);
          const iy = Math.floor(gy);
          const fx = ease(gx - ix);
          const fy = ease(gy - iy);
          const g = (i: number, j: number): number => grid[(i % cells) + (j % cells) * cells] ?? 0;
          const top = g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx;
          const bottom = g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx;
          sum[x + y * size]! += weight * (top * (1 - fy) + bottom * fy);
        }
      }
    }
    let low = Infinity;
    let high = -Infinity;
    for (const v of sum) {
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
    sum.forEach((v, i) => {
      bytes[i * 2 + part] = Math.round((255 * (v - low)) / (high - low));
    });
  }
  const texture = new DataTexture(bytes, size, size, RGFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const ease = (t: number): number => t * t * (3 - 2 * t);
