import {
  BackSide,
  SphereGeometry,
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Matrix3,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  type IUniform,
  type WebGLRenderer,
  Vector2,
} from 'three';
import { notToon } from '../../art/style/notToon';
import { toonMaterial } from '../../art/style/materials';
import { STAR_GLSL, STAR_SPOT_GLSL, starGeometry } from '../stars/StarPoints';
import { starCatalogue, STAR_DATA, type StarCatalogue } from '../stars/catalogue';
import { BV_FROM, BV_TO, MAG_FROM, MAG_TO } from '../stars/starPack';
import { SKY_DATE, meridianRa, starsToWorld } from '../stars/starTime';
import { PLANETARIUM_ROOM_RADIUS, PLANETARIUM_WALL_HEIGHT } from './dimensions';
import { SHOW_FIGURES, type Figure } from './figures';
import { Sketch, type Spot } from './sketch';

const { DEG2RAD, RAD2DEG, smoothstep, clamp } = MathUtils;

/** The show's sky: half past eleven tonight, when the winter stars stand high. */
const SHOW_CLOCK = 23.5 / 24;
/** A constellation is in the show if its middle stands this high then, degrees. */
const HIGH_ENOUGH = 12;

/** Just inside the dome, metres from its middle: pictures furthest, then lines, then stars. */
const SPHERE = { picture: PLANETARIUM_ROOM_RADIUS - 0.5, line: PLANETARIUM_ROOM_RADIUS - 0.6, star: PLANETARIUM_ROOM_RADIUS - 0.7 };

/** What the words on the screen say, for one part of the show. */
export interface ShowCard {
  readonly title: string;
  readonly fact: string;
}

const OPENING: ShowCard = { title: "Tonight's sky", fact: 'These are the real stars, just as they look from Britain tonight.' };
const CLOSING: ShowCard = { title: 'The end', fact: 'The same stars shine over the park at night. Go out and look up!' };

/** Seconds of each part before it moves on by itself. */
const OPENING_SECONDS = 9;
const FIGURE_SECONDS = 20;
const CLOSING_SECONDS = 10;
const TURN_SECONDS = 2.2;

/** Where the camera points for the opening and the end: south, and well up. */
const WIDE = { up: 38, fov: 72 };

interface Shown {
  readonly figure: Figure;
  /** The middle of its stars on the sky, in the star list's own axes, and the picture's right-to-left and up there. */
  readonly middle: Vector3;
  readonly east: Vector3;
  readonly north: Vector3;
  readonly sketch: Sketch;
  /** The middle of its picture, and how far that reaches, degrees. */
  readonly aim: Vector3;
  readonly reach: number;
  built: Built | null;
  /** How much of it is showing, 0 to 1. */
  level: number;
}

interface Built {
  readonly group: Group;
  readonly stars: ShaderMaterial;
  readonly lines: ShaderMaterial;
  readonly picture: ShaderMaterial;
  dispose(): void;
}

const pixels: IUniform<number> = { value: 800 };
const _size = new Vector2();
const _at = new Vector3();
const _to = new Vector3();
const _m = new Matrix4();
const ORIGIN = new Vector3();
const UP = new Vector3(0, 1, 0);

function starMaterial(clock: IUniform<number>): ShaderMaterial {
  return notToon('sky', new ShaderMaterial({
    depthWrite: false,
    transparent: true,
    blending: AdditiveBlending,
    fog: false,
    uniforms: { uLight: { value: 0 }, uBig: { value: 1 }, uPixels: pixels, uTime: clock },
    vertexShader: /* glsl */ `
      attribute vec2 look;
      uniform float uLight, uBig, uPixels, uTime;
      varying vec3 vLight;
      ${STAR_GLSL}
      void main() {
        float mag = mix(${MAG_FROM.toFixed(2)}, ${MAG_TO.toFixed(2)}, look.x);
        vec4 world = modelMatrix * vec4(normalize(position) * ${SPHERE.star.toFixed(2)}, 1.0);
        gl_Position = projectionMatrix * viewMatrix * world;
        gl_PointSize = max(2.0, starWidth(mag) * uPixels * 0.0015 * uBig);
        // Nothing below the dome's edge.
        float high = smoothstep(0.0, 0.7, world.y - ${PLANETARIUM_WALL_HEIGHT.toFixed(2)});
        float twinkle = 0.88 + 0.12 * sin(uTime * 2.0 + fract(sin(dot(position.xy, vec2(127.1, 311.7))) * 437.585) * 40.0);
        vLight = starColour(mix(${BV_FROM.toFixed(2)}, ${BV_TO.toFixed(2)}, look.y)) * starLight(mag) * uLight * high * twinkle;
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
}

/** The dark under the dome's edge: the room's lit side is not part of the show. */
function darkBelow(): Mesh {
  const bowl = new Mesh(
    new SphereGeometry(1, 24, 6, 0, Math.PI * 2, Math.PI / 2 - 0.04, Math.PI / 2 + 0.04),
    toonMaterial(0x02030a, { side: BackSide }),
  );
  bowl.name = 'planetarium-dark';
  return bowl;
}

function lineMaterial(): ShaderMaterial {
  return notToon('sky', new ShaderMaterial({
    depthWrite: false,
    transparent: true,
    side: DoubleSide,
    fog: false,
    uniforms: { uDrawn: { value: 0 }, uLight: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec2 way;
      varying vec2 vWay;
      void main() {
        vWay = way;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDrawn, uLight;
      varying vec2 vWay;
      void main() {
        if (vWay.x > uDrawn) discard;
        gl_FragColor = vec4(vec3(0.62, 0.82, 1.0), uLight * smoothstep(1.0, 0.45, abs(vWay.y)));
        #include <colorspace_fragment>
      }
    `,
  }));
}

function pictureMaterial(map: CanvasTexture): ShaderMaterial {
  return notToon('sky', new ShaderMaterial({
    depthWrite: false,
    transparent: true,
    side: DoubleSide,
    fog: false,
    uniforms: { uMap: { value: map }, uLight: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uLight;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uMap, vUv);
        gl_FragColor = vec4(c.rgb, c.a * uLight);
        #include <colorspace_fragment>
      }
    `,
  }));
}

/**
 * **The dome's show.** The night as it is over Britain on today's date, then one
 * constellation at a time: its stars brighten, its lines draw in, its picture
 * comes up over it. The stars are the park sky's own list, seen from the middle
 * of the dome, where every one is where it truly stands.
 *
 * It keeps its own time and its own camera; `Planetarium` runs it while she sits
 * and shows {@link card} on the screen.
 */
export class StarShow {
  readonly camera = new PerspectiveCamera(WIDE.fov, 1, 0.05, 60);
  readonly root = new Group();
  /** Everything fixed among the stars: turned as the sky is. */
  private readonly sky = new Group();
  private readonly turn = new Matrix3();
  private readonly shown: readonly Shown[];
  private readonly field: Points;
  private readonly fieldLight: ShaderMaterial;
  private readonly clock: IUniform<number> = { value: 0 };
  private part = 0;
  private since = 0;
  private stars = 0;
  private readonly fromLook = new Quaternion();
  private readonly toLook = new Quaternion();
  private fromFov = WIDE.fov;
  private aspect = 1;
  /** How much of the screen the words take from its left edge, or 0: they are along the bottom. */
  aside = 0;

  constructor() {
    this.root.name = 'planetarium-show';
    this.root.position.y = PLANETARIUM_WALL_HEIGHT;
    this.root.visible = false;
    this.root.add(this.sky, this.camera, darkBelow());
    const list = starCatalogue();
    if (!list) throw new Error('planetarium: the stars have not loaded; the room asks for them first');
    starsToWorld(meridianRa(SKY_DATE, SHOW_CLOCK), this.turn);
    this.sky.quaternion.setFromRotationMatrix(_m.setFromMatrix3(this.turn));
    this.shown = SHOW_FIGURES.map((figure) => this.place(figure, list)).filter((one) => this.heightOf(one.middle) > HIGH_ENOUGH);

    this.fieldLight = starMaterial(this.clock);
    this.field = new Points(starGeometry(list), this.fieldLight);
    this.field.name = 'planetarium-stars';
    this.field.frustumCulled = false;
    this.field.onBeforeRender = (renderer: WebGLRenderer) => {
      pixels.value = renderer.getDrawingBufferSize(_size).y;
    };
    this.sky.add(this.field);
  }

  /** How many parts there are: the opening, each constellation, and the end. */
  get parts(): number {
    return this.shown.length + 2;
  }

  get at(): number {
    return this.part;
  }

  /** The constellations in it, in order, for the checks. */
  get figures(): readonly Figure[] {
    return this.shown.map((one) => one.figure);
  }

  get card(): ShowCard {
    if (this.part === 0) return OPENING;
    const now = this.shown[this.part - 1];
    return now ? { title: now.figure.name, fact: now.figure.fact } : CLOSING;
  }

  /** Curtain up, from the start. */
  start(): void {
    this.part = 0;
    this.since = 0;
    this.stars = 0;
    for (const one of this.shown) one.level = 0;
    this.root.visible = true;
    this.lookFor(this.toLook);
    this.camera.quaternion.copy(this.toLook);
    this.fromLook.copy(this.toLook);
    this.fromFov = this.camera.fov = this.fovFor();
    this.camera.updateProjectionMatrix();
    this.build(0);
  }

  stop(): void {
    this.root.visible = false;
    for (const one of this.shown) {
      one.built?.dispose();
      one.built = null;
    }
  }

  /** The next part. False: there is none. */
  next(): boolean {
    return this.go(this.part + 1);
  }

  back(): boolean {
    return this.go(this.part - 1);
  }

  private go(part: number): boolean {
    if (part < 0 || part >= this.parts) return false;
    this.part = part;
    this.since = 0;
    this.fromLook.copy(this.camera.quaternion);
    this.fromFov = this.camera.fov;
    this.build(part - 1);
    this.build(part);
    return true;
  }

  /** A frame of it, `dt` seconds on; `playing` once the view has got here. False when the last part has run out. */
  update(dt: number, playing: boolean, aspect: number): boolean {
    this.aspect = aspect;
    this.clock.value += dt;
    if (playing) this.since += dt;
    this.stars = Math.min(1, this.stars + dt / 3);
    const now = this.shown[this.part - 1];
    const t = this.since;
    this.fieldLight.uniforms.uLight!.value = this.stars * (now ? 0.75 : 1);
    for (const one of this.shown) {
      if (!one.built) continue;
      const on = one === now;
      one.level = clamp(one.level + (on ? dt / 1.2 : -dt / 0.8), 0, 1);
      one.built.group.visible = one.level > 0;
      if (on) {
        one.built.lines.uniforms.uDrawn!.value = smoothstep(t, 2, 4.4) * 1.001;
        one.built.stars.uniforms.uBig!.value = 1 + 0.7 * smoothstep(t, 1, 2.2);
        one.built.picture.uniforms.uLight!.value = 0.62 * smoothstep(t, 4.6, 6.4) * one.level;
      } else {
        one.built.picture.uniforms.uLight!.value = Math.min(one.built.picture.uniforms.uLight!.value as number, 0.62 * one.level);
      }
      one.built.stars.uniforms.uLight!.value = one.level;
      one.built.lines.uniforms.uLight!.value = 0.85 * one.level;
      if (!on && one.level === 0) {
        // Gone, unless it is next.
        if (one !== this.shown[this.part]) {
          one.built.dispose();
          one.built = null;
        }
      }
    }
    this.lookFor(this.toLook);
    const k = smoothstep(t, 0, TURN_SECONDS);
    this.camera.quaternion.slerpQuaternions(this.fromLook, this.toLook, k);
    this.camera.aspect = aspect;
    this.camera.fov = this.fromFov + (this.fovFor() - this.fromFov) * k;
    this.camera.updateProjectionMatrix();
    const length = this.part === 0 ? OPENING_SECONDS : now ? FIGURE_SECONDS : CLOSING_SECONDS;
    if (t < length) return true;
    return this.next();
  }

  // ------------------------------------------------------------ the camera

  private heightOf(place: Vector3): number {
    return Math.asin(clamp(_at.copy(place).applyMatrix3(this.turn).y, -1, 1)) * RAD2DEG;
  }

  /** The view's height, degrees: this part's stars and their picture inside the clear part of the screen. */
  private fovFor(): number {
    const now = this.shown[this.part - 1];
    if (!now) return this.aspect < 1 ? 84 : WIDE.fov;
    const half = Math.tan((now.reach + 1.5) * DEG2RAD);
    // Clear of the words, and inside the edges.
    const [across, up] = this.aside ? [0.92 * (1 - this.aside), 0.9] : [0.92, 0.68];
    return clamp(2 * Math.atan(Math.max(half / up, half / across / this.aspect)) * RAD2DEG, 26, 92);
  }

  private lookFor(into: Quaternion): void {
    const now = this.shown[this.part - 1];
    if (now) _to.copy(now.aim).applyMatrix3(this.turn);
    else _to.set(0, Math.sin(WIDE.up * DEG2RAD), Math.cos(WIDE.up * DEG2RAD));
    // three's cameras look down their own -Z.
    into.setFromRotationMatrix(_m.lookAt(ORIGIN, _to, UP));
    if (!now) return;
    // Turned so what she is shown stands in the middle of the part clear of the words.
    const edge = Math.tan((this.fovFor() / 2) * DEG2RAD);
    into.multiply(
      this.aside
        ? _tip.setFromAxisAngle(UP, Math.atan(this.aside * edge * this.aspect))
        : _tip.setFromAxisAngle(RIGHT, -Math.atan(0.24 * edge)),
    );
  }

  // ------------------------------------------------------ the constellations

  private place(figure: Figure, list: StarCatalogue): Shown {
    const stars = Object.values(lookUp(figure.id).stars).map((i) => list.place(i));
    const middle = stars.reduce((sum, star) => sum.add(star), new Vector3()).normalize();
    // The middle of the circle that holds them, by nudging towards the furthest.
    for (let i = 0; i < 60; i += 1) {
      const far = stars.reduce((a, b) => (a.angleTo(middle) > b.angleTo(middle) ? a : b));
      middle.lerp(far, 0.2 / (i + 2)).normalize();
    }
    // Its picture, drawn flat about there.
    const east = new Vector3(0, 0, 1).cross(middle).normalize();
    const north = new Vector3().crossVectors(middle, east);
    const data = lookUp(figure.id);
    const sketch = new Sketch();
    figure.draw(sketch, (name) => {
      const i = data.stars[name];
      if (i === undefined) throw new Error(`planetarium: ${figure.name} has no star called ${name}`);
      const star = list.place(i);
      const d = star.dot(middle);
      // From inside, east is on the left of north.
      return [(-star.dot(east) / d) * RAD2DEG, (star.dot(north) / d) * RAD2DEG];
    });
    // The view is on the middle of the picture, which covers its stars.
    let look: Spot = [0, 0];
    for (let i = 0; i < 60; i += 1) {
      const { at } = sketch.farthest(look);
      const k = 0.4 / (i + 2);
      look = [look[0] + (at[0] - look[0]) * k, look[1] + (at[1] - look[1]) * k];
    }
    const aim = middle.clone().addScaledVector(east, -look[0] * DEG2RAD).addScaledVector(north, look[1] * DEG2RAD).normalize();
    return { figure, middle, east, north, sketch, aim, reach: sketch.farthest(look).reach, built: null, level: 0 };
  }

  private build(index: number): void {
    const one = this.shown[index];
    const list = starCatalogue();
    if (!one || one.built || !list) return;
    const { figure, middle } = one;
    const data = lookUp(figure.id);
    const group = new Group();
    group.name = `planetarium-${figure.id}`;

    const stars = starMaterial(this.clock);
    const picked = Object.values(data.stars);
    const place = new Float32Array(picked.length * 3);
    const look = new Float32Array(picked.length * 2);
    picked.forEach((i, n) => {
      list.place(i, _at).toArray(place, n * 3);
      look[n * 2] = (list.bytes[i * 8 + 6] as number) / 255;
      look[n * 2 + 1] = (list.bytes[i * 8 + 7] as number) / 255;
    });
    const starShape = new BufferGeometry();
    starShape.setAttribute('position', new Float32BufferAttribute(place, 3));
    starShape.setAttribute('look', new Float32BufferAttribute(look, 2));
    const points = new Points(starShape, stars);
    points.frustumCulled = false;
    points.renderOrder = 3;

    const lines = lineMaterial();
    const lineShape = ribbons(data.lines.map((line) => line.map((i) => list.place(i))));
    const drawn = new Mesh(lineShape, lines);
    drawn.renderOrder = 2;
    drawn.frustumCulled = false;

    // The picture, laid on the dome.
    const { sketch, east, north } = one;
    const half = sketch.farthest([0, 0]).reach * 1.05;
    const map = new CanvasTexture(sketch.paint(half, 768));
    map.colorSpace = SRGBColorSpace;
    const picture = pictureMaterial(map);
    const pane = new PlaneGeometry(2 * half, 2 * half, 16, 16);
    const at = pane.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      _at.copy(middle).addScaledVector(east, -at.getX(i) * DEG2RAD).addScaledVector(north, at.getY(i) * DEG2RAD).setLength(SPHERE.picture);
      at.setXYZ(i, _at.x, _at.y, _at.z);
    }
    const art = new Mesh(pane, picture);
    art.renderOrder = 1;
    art.frustumCulled = false;

    group.add(art, drawn, points);
    group.visible = false;
    this.sky.add(group);
    one.built = {
      group,
      stars,
      lines,
      picture,
      dispose: () => {
        group.removeFromParent();
        for (const thing of [starShape, lineShape, pane, stars, lines, picture, map]) thing.dispose();
      },
    };
  }

  dispose(): void {
    this.stop();
    this.field.geometry.dispose();
    this.fieldLight.dispose();
  }
}

const _tip = new Quaternion();
const RIGHT = new Vector3(1, 0, 0);

function lookUp(id: Figure['id']): { readonly stars: Readonly<Record<string, number>>; readonly lines: readonly (readonly number[])[] } {
  const data = STAR_DATA.loaded;
  if (!data) throw new Error('planetarium: the stars have not loaded');
  return data.FIGURES[id];
}

/** Half a line's width, metres on the dome. */
const LINE_HALF = 0.035;
/** How much of the way in from each star a line stops, metres. */
const LINE_GAP = 0.2;

/** Every line as a flat strip on the dome, `way.x` how far through the whole drawing it is. */
function ribbons(lines: readonly (readonly Vector3[])[]): BufferGeometry {
  const pairs = lines.flatMap((line) => line.slice(1).map((to, i) => [line[i] as Vector3, to] as const));
  const total = pairs.reduce((sum, [a, b]) => sum + a.angleTo(b), 0);
  const position: number[] = [];
  const way: number[] = [];
  const index: number[] = [];
  let done = 0;
  const side = new Vector3();
  for (const [a, b] of pairs) {
    const long = a.angleTo(b);
    const gap = Math.min(0.3, LINE_GAP / SPHERE.line / long);
    side.crossVectors(a, b).normalize().multiplyScalar(LINE_HALF);
    const STEPS = 6;
    const first = position.length / 3;
    for (let i = 0; i <= STEPS; i += 1) {
      const k = gap + ((1 - 2 * gap) * i) / STEPS;
      _at.copy(a).lerp(b, k).setLength(SPHERE.line);
      for (const hand of [-1, 1]) {
        position.push(_at.x + side.x * hand, _at.y + side.y * hand, _at.z + side.z * hand);
        way.push((done + long * k) / total, hand);
      }
      if (i > 0) {
        const n = first + i * 2;
        index.push(n - 2, n - 1, n, n - 1, n + 1, n);
      }
    }
    done += long;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('way', new Float32BufferAttribute(way, 2));
  geometry.setIndex(index);
  return geometry;
}
