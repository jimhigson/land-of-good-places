import { Color, Group, LinearFilter, Matrix4, Mesh, NoBlending, NormalBlending, RedFormat, ShaderMaterial, UnsignedByteType, WebGLRenderTarget, type BufferGeometry, type Object3D, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three';
import { notToon } from '../../art/style/notToon';
import { PALETTE } from '../../core/palette';
import { WEATHER_ORDER } from '../../core/inkPass';
import { clamp01, lerp, smoothstep } from '../../core/mathUtils';
import { CULLS_ITSELF } from '../cullSquares';
import { SCREEN_VERTEX, ScreenPass } from '../weather/screenPass';

/**
 * **Dust going past her car as it flies** (Jim, 28 Dec 2026: *"dust shader
 * effect at quarter resolution when flying up with depth used similar to snow etc
 * to give a sense of speed and movement"*).
 *
 * As the mist is (`weather/mist.ts`): worked out at a quarter of the screen each
 * way, from how far away everything in the picture is, and laid over the lines. So
 * a streak goes behind her car's posts and before the park and the clouds.
 *
 * The specks stand still and it is she who goes past them: each shell of them
 * round her eye is moved by the metres her car has truly risen, and each speck is
 * as long as the way it goes while an eye is open. Down past her in the climb, up
 * past her on the way home, a few slow motes in space, and nothing at rest, when
 * nothing here is done or drawn at all.
 */

const SHARE = 4;
/** How far from her eye each shell of them stands, metres: the nearest is outside every car's glass and boosters. */
const SHELLS = [3.4, 5.2, 8, 13];
/** How many round each shell, and how far apart up it, metres. */
const ROUND = [26, 34, 46, 60];
const APART = 7;
/** Seconds an eye is open; and no speck is ever longer than this, metres. */
const EYE_OPEN = 0.05;
const LONGEST = 2.6;
/** Half as wide as this, metres. */
const WIDE = 0.022;
/** Metres a second she must go for the first of it, and for all of it. */
const FIRST = 1.5;
const ALL = 16;
/** How fast the motes in space sink, metres a second; and how many of the places have one, of all there are. */
const MOTES_SINK = 0.22;
const MOTES = 0.1;
const STREAKS = 0.6;

const glsl = (value: number): string => value.toFixed(4);

const DUST_FRAGMENT = /* glsl */ `
  uniform highp sampler2D uDepth;
  uniform mat4 uUnproject;
  /** From the camera to the car's own upright. */
  uniform mat4 uUpright;
  uniform float uGone, uLong, uMuch, uPixel;
  varying vec2 vUv;

  vec3 chance(vec2 cell) {
    vec3 p = fract(vec3(cell.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yzz) * p.zyx);
  }

  float shell(vec3 way, float level, float far, float r, float round_, float which) {
    float away = r / level;
    if (away > far) return 0.0;
    vec2 at = vec2((atan(way.z, way.x) / 6.2831853 + 0.5) * round_, (way.y * away + uGone) / ${glsl(APART)} + which * 0.37);
    vec2 cell = floor(at);
    vec3 luck = chance(cell + which * 61.0);
    if (luck.z > uMuch) return 0.0;
    vec2 span = vec2(6.2831853 * r / round_, ${glsl(APART)});
    vec2 inside = span * (0.5 - 0.35 * (2.0 * luck.xy - 1.0));
    vec2 off = abs((at - cell) * span - inside);
    off.y = max(off.y - 0.5 * uLong, 0.0);
    // Never thinner than a pixel of this picture: fainter in its place.
    float own = ${glsl(WIDE)} * (0.7 + luck.z / uMuch);
    float wide = max(own, 0.75 * uPixel * away);
    float shown = 1.0 - smoothstep(0.35 * wide, wide, length(off));
    return shown * min(1.0, 1.3 * own / wide);
  }

  void main() {
    vec4 view = uUnproject * vec4(vUv * 2.0 - 1.0, texture2D(uDepth, vUv).r * 2.0 - 1.0, 1.0);
    view.xyz /= view.w;
    float far = length(view.xyz);
    vec3 way = mat3(uUpright) * (view.xyz / far);
    float level = length(way.xz);
    // Straight up and straight down they run together: none there.
    float ends = smoothstep(0.2, 0.55, level);
    float sum = 0.0;
    if (ends > 0.0) {
      ${SHELLS.map((r, i) => `sum += shell(way, level, far, ${glsl(r)}, ${glsl(ROUND[i]!)}, ${glsl(i + 1)}) * ${glsl(1 - i * 0.13)};`).join('\n      ')}
    }
    gl_FragColor = vec4(min(sum, 1.0) * ends, 0.0, 0.0, 1.0);
  }
`;

const OVER_FRAGMENT = /* glsl */ `
  uniform sampler2D uDust;
  uniform vec3 uColour;
  uniform float uClear;
  varying vec2 vUv;
  void main() {
    float cover = texture2D(uDust, vUv).r * uClear;
    if (cover < 0.004) discard;
    gl_FragColor = vec4(uColour, 1.0);
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * cover, cover);
  }
`;

export class Dust {
  readonly root = new Group();
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly look: ShaderMaterial;
  private readonly pass: ScreenPass;
  private readonly picture = new WebGLRenderTarget(1, 1, { format: RedFormat, type: UnsignedByteType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  private readonly upright: Object3D;
  private sunk = 0;
  private made = false;

  /** `upright`: whose own `Y` is the way she flies. */
  constructor(upright: Object3D) {
    this.upright = upright;
    this.look = notToon('air', new ShaderMaterial({
      name: 'flying-dust', vertexShader: SCREEN_VERTEX, fragmentShader: DUST_FRAGMENT, blending: NoBlending, depthTest: false, depthWrite: false,
      uniforms: { uDepth: { value: null as Texture | null }, uUnproject: { value: new Matrix4() }, uUpright: { value: new Matrix4() }, uGone: { value: 0 }, uLong: { value: 0 }, uMuch: { value: 0 }, uPixel: { value: 0 } },
    }));
    this.pass = new ScreenPass(this.look);
    const over = notToon('air', new ShaderMaterial({
      name: 'flying-dust-over', vertexShader: SCREEN_VERTEX, fragmentShader: OVER_FRAGMENT, transparent: true, premultipliedAlpha: true, blending: NormalBlending, depthTest: false, depthWrite: false,
      uniforms: { uDust: { value: this.picture.texture }, uColour: { value: new Color(PALETTE.snow) }, uClear: { value: 1 } },
    }));
    this.mesh = new Mesh(this.pass.screen, over);
    this.mesh.name = 'flying-dust';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.root.name = 'flying-dust';
    this.root.renderOrder = WEATHER_ORDER;
    this.root.userData[CULLS_ITSELF] = 'flying dust: the whole screen, always';
    this.root.add(this.mesh);
    // As she boards everything is drawn once behind the cover: the one that is never in the scene is made then.
    this.mesh.onBeforeRender = (renderer) => {
      if (this.made) return;
      this.made = true;
      const target = renderer.getRenderTarget();
      this.pass.draw(renderer, this.look, this.picture);
      renderer.setRenderTarget(target);
    };
  }

  /** There is some to draw. */
  get about(): boolean {
    return this.mesh.visible;
  }

  /** `gone` metres up her flight, going `speed` metres a second; `space` is 1 up among the stars. `calm`: she asked for less motion, and has only the motes. */
  update(dt: number, gone: number, speed: number, space: number, calm: boolean): void {
    const fast = calm ? 0 : smoothstep(FIRST, ALL, Math.abs(speed));
    const much = Math.max(STREAKS * fast, MOTES * (calm ? 0.4 : 1) * clamp01(space));
    this.mesh.visible = much > 0.002;
    if (!this.mesh.visible) return;
    this.sunk += dt * MOTES_SINK;
    const u = this.look.uniforms;
    u['uGone']!.value = (calm ? 0 : gone) + this.sunk;
    u['uLong']!.value = Math.min(LONGEST, calm ? 0 : Math.abs(speed) * EYE_OPEN);
    u['uMuch']!.value = much;
    this.mesh.material.uniforms['uClear']!.value = lerp(0.75, 0.6, fast);
  }

  /** Before the screen is touched, once it is known how far everything in the picture is. */
  before(renderer: WebGLRenderer, camera: PerspectiveCamera, depth: Texture): void {
    const target = renderer.getRenderTarget();
    const u = this.look.uniforms;
    this.pass.fit(renderer, target, this.picture, SHARE);
    u['uDepth']!.value = depth;
    (u['uUnproject']!.value as Matrix4).copy(camera.projectionMatrixInverse);
    (u['uUpright']!.value as Matrix4).copy(this.upright.matrixWorld).invert().multiply(camera.matrixWorld);
    u['uPixel']!.value = 2 / (camera.projectionMatrix.elements[5]! * this.picture.height);
    this.pass.draw(renderer, this.look, this.picture);
    renderer.setRenderTarget(target);
  }

  dispose(): void {
    this.pass.dispose();
    this.picture.dispose();
    this.look.dispose();
    this.mesh.material.dispose();
  }
}

export const createDust = (upright: Object3D): Dust => new Dust(upright);
