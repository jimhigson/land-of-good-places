import { Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { BOW_COLOUR, BOW_DROPS } from '../bowColour';
import { CULLS_ITSELF } from '../cullSquares';
import { GROUND_SPHERE_RADIUS } from '../parkSize';

/**
 * **A small faint rainbow in the spray of a water feature**, for a child to
 * find (Jim, 26 Dec 2026). As a real one, it is there only while the sun is out
 * and she looks at the water with the sun behind her.
 *
 * It stands up out of the water and turns to the eye, and is drawn after solid
 * things with their depth, so whatever is nearer covers it. Nothing in it knows
 * how the feature is built: only where its water is.
 */
export interface Spray {
  /** The middle of the water, in the world, written afresh by {@link amount} if it moves. */
  readonly at: Vector3;
  /** From the middle to the outside of the bow, metres. */
  readonly radius: number;
  /** How far in front of the middle it stands, towards whoever looks. */
  readonly ahead: number;
  /** How far to their left of the middle. */
  readonly aside?: number;
  /** How much spray is in the air now, 0..1. */
  amount(): number;
}

/**
 * `?smallBows=all-day`, for Jim to choose by: they show whenever the sun is
 * out, whichever way it stands, and the fountain's is clear of its statue.
 */
export const SMALL_BOWS_ALL_DAY = typeof location !== 'undefined' && new URLSearchParams(location.search).get('smallBows') === 'all-day';

const VERTEX = /* glsl */ `
  uniform vec3 uAt;
  uniform float uRadius;
  uniform float uAhead;
  uniform float uAside;
  uniform float uAllDay;
  uniform vec3 uAntiSun;
  varying vec2 vAt;
  varying float vSunny;

  void main() {
    vec3 out_ = normalize(uAt + vec3(0.0, PLANET, 0.0));
    vec3 eye = cameraPosition - uAt;
    vec3 near = normalize(eye - out_ * dot(eye, out_));
    vec3 side = cross(out_, near);
    // How far she has the sun behind her, on the level: none once it is off to one side.
    vec3 away = uAntiSun - out_ * dot(uAntiSun, out_);
    vSunny = max(uAllDay, smoothstep(0.0, 0.4, dot(-near, normalize(away + vec3(1e-5)))));
    vAt = vec2(position.x * 2.0, position.y + 0.5);
    vec3 p = uAt + near * uAhead + side * (vAt.x * uRadius - uAside) + out_ * vAt.y * uRadius;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uAmount;
  uniform float uTime;
  varying vec2 vAt;
  varying float vSunny;
  ${BOW_COLOUR}
  ${BOW_DROPS}

  void main() {
    float t = (length(vAt) - 0.72) / 0.27;
    float lies = smoothstep(0.0, 0.25, t) * smoothstep(1.0, 0.75, t);
    // Light on drops, as the big one is.
    float shows = bowShows(bowDrops(vec3(vAt * 1.9, 3.0), uTime * 1.6), uAmount * vSunny);
    float alpha = lies * smoothstep(0.02, 0.45, vAt.y) * shows * 0.7;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(bowColour(t), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class SprayBows {
  readonly group = new Group();
  private readonly bows: { readonly spray: Spray; readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>; shown: number }[] = [];
  private readonly time = { value: 0 };
  // flat-ok: only its first value: a direction to or from the sun, written every frame
  private readonly antiSun = { value: new Vector3(0, -1, 0) };

  constructor(sprays: readonly Spray[]) {
    this.group.name = 'spray-bows';
    this.group.userData[CULLS_ITSELF] = 'small rainbows: a draw each, only while there is sun on the water';
    const quad = new PlaneGeometry(1, 1);
    for (const spray of sprays) {
      const mesh = new Mesh(quad, new ShaderMaterial({
        name: 'spray-bow', vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
        defines: { PLANET: GROUND_SPHERE_RADIUS.toFixed(3) },
        uniforms: {
          uAt: { value: spray.at }, uRadius: { value: spray.radius }, uAhead: { value: spray.ahead }, uAside: { value: spray.aside ?? 0 }, uAllDay: { value: SMALL_BOWS_ALL_DAY ? 1 : 0 }, uAmount: { value: 0 },
          uTime: this.time, uAntiSun: this.antiSun,
        },
      }));
      mesh.name = 'spray-bow';
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.bows.push({ spray, mesh, shown: 0 });
    }
  }

  /** `sunlight` is how much the sun is out, 0..1. */
  update(dt: number, elapsed: number, sunlight: number, sun: Readonly<Vector3>): void {
    this.time.value = elapsed;
    this.antiSun.value.copy(sun).negate();
    for (const bow of this.bows) {
      const wanted = sunlight > 0.01 ? sunlight * bow.spray.amount() : 0;
      bow.shown += (wanted - bow.shown) * Math.min(1, dt * 2);
      bow.mesh.visible = bow.shown > 0.01;
      bow.mesh.material.uniforms['uAmount']!.value = bow.shown;
    }
  }

  dispose(): void {
    for (const { mesh } of this.bows) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
