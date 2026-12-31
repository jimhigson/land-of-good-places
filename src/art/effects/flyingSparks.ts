import {
  AdditiveBlending,
  Color,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Sphere,
  Vector3,
} from 'three';
import { notToon } from '../style/notToon';

/**
 * **Sparks that fly by themselves**: the fireworks' and the fire under the space
 * wheel's cars. All of them in one draw, each an instance written once: where it
 * starts, how fast, when it lights and how long it burns. The shader works out
 * where it is from a clock, so a frame costs the processor a number or two.
 *
 * Each is drawn as a streak from where it is back to where it was a moment ago,
 * or, with no tail, as a round puff.
 */

export interface Spark {
  readonly origin: Vector3;
  readonly velocity: Vector3;
  readonly birth: number;
  readonly life: number;
  readonly drag: number;
  readonly gravity: number;
  readonly colour: Color;
  readonly second: Color;
  readonly width: number;
  /** Seconds of its own past the streak trails back over. */
  readonly tail: number;
  readonly twinkle: number;
  /** One of a picture (`world/fireworks/sparks.ts`), which must be read before it goes out. */
  readonly piece?: Piece;
  /** How much of the wind it feels ({@link Sparks.blow}), 0 unless said. */
  readonly wind?: number;
}

export interface Piece {
  /** Seconds after it lights that it begins to go out. */
  readonly shines: number;
  /** On a wheel that turns: how fast it is thrown from the wheel's middle, metres a second right and up. The middle flies as the spark does. */
  readonly spoke: readonly [number, number];
}

/** How wheels in the sky are held and turned: their right and up, and how fast they come to spin, radians a second. */
export interface Plane {
  readonly right: Vector3;
  readonly up: Vector3;
  readonly turn: number;
}

/** The clock of a fire of many comes round again after this long, seconds, so that a long visit does not coarsen it. */
export const CLOCK = 512;

/** How quickly a wheel gets up to its speed, a second. */
const SPIN_UP = 0.8;

/** How far round a wheel of `turn` has gone `t` seconds after it lit, radians: slowly at first, its own jets driving it. */
export function spunBy(turn: number, t: number): number {
  return turn * (t - (1 - Math.exp(-SPIN_UP * t)) / SPIN_UP);
}

/**
 * A fire that burns for as long as it is asked to, rather than a show written out
 * once: every spark comes again each `period` seconds, `many` (0 to 1) of them,
 * blown along by `wind` (metres a second). It swells as it goes, and it is laid
 * over what is behind it by day as well as by night: `cover` is how much of that
 * it hides.
 */
export interface Burning {
  readonly period: number;
  readonly cover: number;
  /**
   * The same fire out of up to this many things at once, in the one draw. Its
   * sparks do not come again by themselves: each is written as it leaves,
   * in the world, and is nobody's from then on ({@link Sparks.jets}).
   */
  readonly jets?: number;
}

/** How many numbers {@link Jets.thrown} has for each spark. */
export const THROWN = 9;

/** A fire of many: what is in the air of each. */
export interface Jets {
  /** Each spark's, all of the first one's and then the next one's: where in the world it left, how fast, when, how long it lasts (0: it is not there), and its size. */
  readonly thrown: Float32Array;
  /** Jet `jet` has had some of `thrown` written. */
  wrote(jet: number): void;
  /** Only the first `many` are drawn. */
  show(many: number): void;
}

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uThinnest;
  uniform vec3 uWind;
  #ifdef PERIOD
    uniform float uMany;
    varying float vSolid;
    #ifdef JETS
      attribute vec3 aThrown; // birth, life, size
    #endif
  #else
    uniform vec3 uRight;
    uniform vec3 uUp;
    uniform float uTurn;
    attribute vec4 aPiece; // shines, spoke, wind
  #endif
  attribute vec3 aOrigin;
  attribute vec3 aVelocity;
  attribute vec4 aLife; // birth, life, drag, gravity
  attribute vec3 aLook; // width, tail, twinkle
  attribute vec3 aColour;
  attribute vec3 aSecond;
  varying vec2 vAt;
  varying float vRound;
  varying vec3 vColour;

  vec3 whereAt(float t) {
    float k = aLife.z;
    float e = (1.0 - exp(-k * t)) / k;
    vec3 at = aOrigin + aVelocity * e;
    #ifdef JETS
      return at;
    #endif
    at.y -= aLife.w * (t - e) / k;
    #ifdef PERIOD
      // It leaves with the booster, and the air slows it: only then is it left behind.
      at += uWind * (t - e);
    #else
      at += uWind * (t - e) * aPiece.w;
      float a = -uTurn * (t - (1.0 - exp(-SPIN_UP * t)) / SPIN_UP);
      at += (uRight * (aPiece.y * cos(a) - aPiece.z * sin(a)) + uUp * (aPiece.y * sin(a) + aPiece.z * cos(a))) * e;
    #endif
    return at;
  }

  vec4 seenAt(float t) {
    #ifdef JETS
      return viewMatrix * vec4(whereAt(t), 1.0);
    #else
      return modelViewMatrix * vec4(whereAt(t), 1.0);
    #endif
  }

  void main() {
    float lasts = aLife.y;
    #ifdef PERIOD
      float size = 1.0;
      float age = mod(uTime + aLife.x, PERIOD);
      if (aLook.z > uMany) age = -1.0;
      #ifdef JETS
        age = mod(uTime - aThrown.x, CLOCK);
        lasts = aThrown.y;
        size = aThrown.z;
      #endif
    #else
      float age = uTime - aLife.x;
    #endif
    if (age < 0.0 || age >= lasts) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vAt = vec2(0.0);
      vRound = 0.0;
      vColour = vec3(0.0);
      return;
    }
    vRound = step(aLook.y, 0.0);
    float burnt = age / lasts;
    #ifndef PERIOD
      // One of a picture is alight in a moment, and stays so while there is a picture.
      if (aPiece.x > 0.0) burnt = age < aPiece.x ? 0.45 * smoothstep(0.0, 0.8, age) : mix(0.45, 1.0, (age - aPiece.x) / (aLife.y - aPiece.x));
    #endif
    vec4 head = seenAt(age);
    vec4 tail = seenAt(max(0.0, age - aLook.y));
    #ifdef PERIOD
      float swell = (0.6 + 1.1 * burnt) * size;
    #else
      float swell = 1.0 - 0.45 * burnt;
    #endif
    float width = max(aLook.x * swell, -head.z * uThinnest);
    vec3 along = head.xyz - tail.xyz;
    float reach = length(along);
    along = reach > 0.001 ? along / reach : vec3(0.0, 1.0, 0.0);
    vec3 across = cross(along, normalize(head.xyz));
    #ifndef PERIOD
      // Slow, it is a round dot.
      if (aPiece.x > 0.0) vRound = 1.0 - smoothstep(0.2, 1.0, reach / width);
    #endif
    float turned = length(across);
    across = turned > 0.05 ? across / turned : vec3(1.0, 0.0, 0.0);
    vec3 upright = cross(normalize(head.xyz), across);
    vec3 at = mix(tail.xyz, head.xyz, position.y * 0.5 + 0.5) + upright * position.y * width + across * position.x * width;
    vAt = vec2(position.x, position.y);
    // White-hot as it lights, its own colour, then the shell's second one as it dies.
    vec3 colour = mix(mix(vec3(1.0, 0.96, 0.86), aColour, 0.6), aColour, smoothstep(0.0, 0.14, burnt));
    colour = mix(colour, aSecond, smoothstep(0.55, 0.9, burnt));
    #ifdef PERIOD
      vSolid = smoothstep(0.0, 0.08, burnt) * (1.0 - smoothstep(0.5, 1.0, burnt));
      vColour = mix(mix(vec3(1.0, 0.95, 0.66), aColour, smoothstep(0.05, 0.4, burnt)), aSecond, smoothstep(0.5, 0.9, burnt));
      gl_Position = projectionMatrix * vec4(at, 1.0);
      return;
    #endif
    // Dimmest where they are all still on top of one another.
    float bright = mix(0.05, 1.0, smoothstep(0.0, 0.3, burnt)) * (1.0 - smoothstep(0.45, 1.0, burnt));
    float glitter = 0.5 + 0.5 * sin(uTime * 26.0 + aLook.z * 40.0);
    float burning = smoothstep(0.35, 0.6, burnt);
    #ifndef PERIOD
      // A picture shimmers all the while.
      if (aPiece.x > 0.0) {
        glitter = 1.0 - 0.3 * (0.5 + 0.5 * sin(uTime * 7.0 + aLook.z * 40.0));
        burning = 1.0;
      }
    #endif
    bright *= mix(1.0, glitter, step(0.001, aLook.z) * burning);
    vColour = colour * bright;
    gl_Position = projectionMatrix * vec4(at, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec2 vAt;
  varying float vRound;
  varying vec3 vColour;
  #ifdef PERIOD
    varying float vSolid;
  #endif
  void main() {
    float across = 1.0 - abs(vAt.x);
    float along = smoothstep(-1.0, 0.75, vAt.y) * (1.0 - smoothstep(0.7, 1.0, vAt.y));
    float ball = max(0.0, 1.0 - length(vAt));
    float glow = mix(across * across * along, ball * ball, vRound);
    #ifdef PERIOD
      // A painted puff: nearly solid, with a soft edge.
      float a = smoothstep(0.0, mix(0.5, 0.18, vRound), glow) * vSolid;
      gl_FragColor = vec4(vColour, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a, a * COVER);
      return;
    #endif
    gl_FragColor = vec4(vColour * (glow * 1.5 + pow(glow, 4.0) * 1.2), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface Sparks {
  readonly mesh: Mesh;
  /** How many sparks the whole show has. */
  readonly count: number;
  /** The show's clock, seconds: every spark is where it is at that moment. */
  setTime(seconds: number): void;
  /** The finest a spark may be drawn, as a share of its distance: about two pixels and a half. */
  setLens(fovRadians: number, heightPixels: number): void;
  /** What blows along the sparks that feel it, metres a second: steady, or they would all jump with it. */
  blow(wind: Readonly<Vector3>): void;
  /** Of a fire: how many of its sparks there are, 0 to 1, and what blows them along, metres a second. */
  burn(many: number, wind: Readonly<Vector3>): void;
  /** Of a fire of many ({@link Burning.jets}). */
  readonly jets: Jets | null;
  dispose(): void;
}

/** `sparks`, in one draw. `fire`: they burn on ({@link Burning}). `plane`: how its wheels are held. */
export function buildSparkMesh(sparks: readonly Spark[], name: string, fire?: Burning, plane?: Plane): Sparks {
  const jets = fire?.jets ?? 0;
  // Of a fire of many, each one's sparks after the last one's, so that the first few are drawn alone.
  const copies = jets || 1;
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const column = (size: number, write: (spark: Spark, into: Float32Array, at: number) => void): InstancedBufferAttribute => {
    const values = new Float32Array(copies * sparks.length * size);
    sparks.forEach((spark, i) => write(spark, values, i * size));
    for (let copy = 1; copy < copies; copy += 1) values.copyWithin(copy * sparks.length * size, 0, sparks.length * size);
    return new InstancedBufferAttribute(values, size);
  };
  geometry.setAttribute('aOrigin', column(3, (s, v, i) => s.origin.toArray(v, i)));
  geometry.setAttribute('aVelocity', column(3, (s, v, i) => s.velocity.toArray(v, i)));
  geometry.setAttribute('aLife', column(4, (s, v, i) => v.set([s.birth, s.life, s.drag, s.gravity], i)));
  geometry.setAttribute('aLook', column(3, (s, v, i) => v.set([s.width, s.tail, s.twinkle], i)));
  geometry.setAttribute('aColour', column(3, (s, v, i) => s.colour.toArray(v, i)));
  geometry.setAttribute('aSecond', column(3, (s, v, i) => s.second.toArray(v, i)));
  if (!fire) geometry.setAttribute('aPiece', column(4, ({ piece, wind = 0 }, v, i) => v.set([piece?.shines ?? 0, ...(piece?.spoke ?? [0, 0]), wind], i)));
  const thrown = jets ? new InstancedInterleavedBuffer(new Float32Array(jets * sparks.length * THROWN), THROWN).setUsage(DynamicDrawUsage) : null;
  if (thrown) for (const [name, at] of [['aOrigin', 0], ['aVelocity', 3], ['aThrown', 6]] as const) geometry.setAttribute(name, new InterleavedBufferAttribute(thrown, 3, at));
  geometry.instanceCount = jets ? 0 : sparks.length;
  geometry.boundingSphere = new Sphere(new Vector3(), 500);

  const uniforms = { uTime: { value: -1 }, uThinnest: { value: 0.0016 }, uMany: { value: 0 }, uWind: { value: new Vector3() }, uRight: { value: plane?.right ?? new Vector3() }, uUp: { value: plane?.up ?? new Vector3() }, uTurn: { value: plane?.turn ?? 0 } };
  const material = notToon('spark', new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    ...(fire
      ? { defines: { PERIOD: fire.period.toFixed(3), COVER: fire.cover.toFixed(3), ...(jets ? { JETS: 1, CLOCK: CLOCK.toFixed(1) } : {}) }, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }
      : { defines: { SPIN_UP: SPIN_UP.toFixed(3) }, blending: AdditiveBlending }),
    side: DoubleSide,
  }));
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  // Kept, for a frame to make nothing new: only those written go to the graphics card.
  const ranges = Array.from({ length: jets }, () => ({ start: 0, count: 0 }));
  return {
    mesh,
    count: sparks.length,
    jets: thrown
      ? {
          thrown: thrown.array as Float32Array,
          wrote(jet: number): void {
            const range = ranges[jet]!;
            if (!thrown.updateRanges.includes(range)) thrown.updateRanges.push(range);
            range.start = jet * sparks.length * THROWN;
            range.count = sparks.length * THROWN;
            thrown.needsUpdate = true;
          },
          show(many: number): void {
            geometry.instanceCount = many * sparks.length;
          },
        }
      : null,
    setTime(seconds: number): void {
      uniforms.uTime.value = jets ? seconds % CLOCK : seconds;
    },
    setLens(fovRadians: number, heightPixels: number): void {
      uniforms.uThinnest.value = (2.4 * Math.tan(fovRadians / 2)) / Math.max(1, heightPixels);
    },
    blow(wind: Readonly<Vector3>): void {
      uniforms.uWind.value.copy(wind);
    },
    burn(many: number, wind: Readonly<Vector3>): void {
      uniforms.uMany.value = many;
      uniforms.uWind.value.copy(wind);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
