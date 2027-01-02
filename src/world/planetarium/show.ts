import {
  BackSide,
  SphereGeometry,
  AdditiveBlending,
  BufferGeometry,
  Color,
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
import { STAR_GLSL, STAR_SPOT_GLSL, starGeometry } from '../stars/StarPoints';
import { starCatalogue, STAR_DATA, type StarCatalogue } from '../stars/catalogue';
import { BV_FROM, BV_TO, MAG_FROM, MAG_TO } from '../stars/starPack';
import { SKY_KEYS } from '../skyLook';
import { starsToWorld } from '../stars/starTime';
import { PLANETARIUM_ROOM_RADIUS, PLANETARIUM_WALL_HEIGHT } from './dimensions';
import { SHOW_FIGURES, type Figure } from './figures';
import { Sketch, type Spot } from './sketch';
import { SKY_PLACES, skyOver, type SkyPlace } from './skyPlaces';
import { traditionAt, type PeopleFigure } from './traditions';

const { DEG2RAD, RAD2DEG, smoothstep, clamp } = MathUtils;

/** A constellation is in the show if its middle stands this high, degrees, and all of it is up. */
const HIGH_ENOUGH = 12;

/** Just inside the dome and behind the skyline (`skyline.ts`), metres from its middle. `renderOrder` says which is over which. */
const SPHERE = { night: PLANETARIUM_ROOM_RADIUS - 0.06, picture: PLANETARIUM_ROOM_RADIUS - 0.1, line: PLANETARIUM_ROOM_RADIUS - 0.11, star: PLANETARIUM_ROOM_RADIUS - 0.12 };

/** What the words on the screen say, for one part of the show. */
export interface ShowCard {
  readonly title: string;
  /** What a people's own name means, and whose it is. */
  readonly whose?: string;
  readonly fact: string;
}

const CLOSING: ShowCard = { title: 'The end', fact: 'The real stars are up there every night. Go out and look up!' };

/** Seconds of each part before it moves on by itself. */
const OPENING_SECONDS = 9;
const FIGURE_SECONDS = 20;
const CLOSING_SECONDS = 10;
const TURN_SECONDS = 2.2;
/** How much of a picture shows, over the night: the stars and the lines are the main thing. */
const PICTURE = 0.4;
/** How far back her seat leans, for the view. A picture low in the sky stays as tilted as that leaves it. */
const LEAN = 60 * DEG2RAD;

/**
 * South of here, what is mostly upside down is shown so, and not turned up by
 * leaning: Orion on his head is what is true, and funny, in Australia.
 */
const DOWN_UNDER = -20;

/** Stars all this near their middle, degrees, are looked at closer than any others. */
const CLUSTER = 1.5;

/** Where the camera points for the opening and the end: towards the equator, and well up. */
const WIDE = { up: 38, fov: 72 };

interface Shown {
  readonly figure: Figure;
  /** Whose figure it is, as `the Maasai people of Kenya`; or null, one of today's. */
  readonly people: string | null;
  readonly stars: readonly Vector3[];
  /** The middle of its stars on the sky, in the star list's own axes, and the picture's right-to-left and up there. */
  readonly middle: Vector3;
  readonly east: Vector3;
  readonly north: Vector3;
  readonly sketch: Sketch;
  /** Which way its picture stands up. */
  readonly up: Vector3;
  /** How far its stars are from their middle, degrees. */
  readonly spread: number;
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
const _up = new Vector3();
const _back = new Vector3();
const _want = new Vector3();
const _m = new Matrix4();
const ORIGIN = new Vector3();
const UP = new Vector3(0, 1, 0); // flat-ok: up in the show's own dome, not the park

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

/** The park's own deep night (`DayNight`), over the whole dome: darkest at the top, bluer at the edge. */
function nightMaterial(): ShaderMaterial {
  const [night] = SKY_KEYS as unknown as [(typeof SKY_KEYS)[number]];
  return notToon('sky', new ShaderMaterial({
    depthWrite: false,
    transparent: true,
    side: BackSide,
    fog: false,
    uniforms: {
      uTop: { value: new Color(night.top) },
      uBottom: { value: new Color(night.bottom) },
      uEdge: { value: new Color(night.horizon) },
      uEdgeStrength: { value: night.horizonStrength },
      uLight: { value: 0 },
      uGround: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vAt;
      void main() {
        vAt = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uBottom, uEdge;
      uniform float uEdgeStrength, uLight, uGround;
      varying vec3 vAt;
      void main() {
        // For each pixel: a smooth fade over a dome of few faces.
        float high = normalize(vAt).y;
        float h = clamp(high, 0.0, 1.0);
        vec3 colour = mix(uBottom, uTop, pow(h, 0.72));
        colour = mix(colour, uEdge, pow(1.0 - h, 2.0) * uEdgeStrength);
        if (high <= 0.0) colour = mix(colour, vec3(0.004, 0.005, 0.015), uGround);
        gl_FragColor = vec4(colour, uLight);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
}

const _eye = new Vector3();
const _bowl = new Vector3();

/** Under the dome's edge: the dark ground, and not the room's lit side; or more sky ({@link StarShow.level}). */
function darkBelow(material: ShaderMaterial): Mesh {
  const bowl = new Mesh(new SphereGeometry(1, 24, 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), material);
  bowl.name = 'planetarium-ground';
  bowl.renderOrder = -1;
  // It is a small bowl round the show's own eye: seen from outside, as the view
  // rises to it, it would stand in the room as a black dish.
  bowl.onBeforeRender = (_renderer, _scene, camera) => {
    const off = _eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(_bowl.setFromMatrixPosition(bowl.matrixWorld));
    material.uniforms.uLight!.value = 1 - smoothstep(off, 0.3, 0.9);
    material.uniformsNeedUpdate = true;
  };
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
 * **The dome's show.** The night as it is over one place on Earth
 * ({@link StarShow.seenFrom}), then one constellation at a time: its stars brighten, its lines draw in, its picture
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
  private readonly all: readonly Shown[];
  /** Those up now, over {@link place}. */
  private shown: readonly Shown[] = [];
  private place: SkyPlace = SKY_PLACES.britain;
  /** Seen as the sky is this minute, and not as it will be tonight. */
  private now = false;
  private readonly field: Points;
  private readonly fieldLight: ShaderMaterial;
  private readonly night = nightMaterial();
  private readonly ground = nightMaterial();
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
    this.root.add(this.sky, this.camera, darkBelow(this.ground));
    const list = starCatalogue();
    if (!list) throw new Error('planetarium: the stars have not loaded; the room asks for them first');
    this.all = SHOW_FIGURES.map((figure) => this.plan(figure, list, null));
    this.seenFrom(SKY_PLACES.britain);

    this.fieldLight = starMaterial(this.clock);
    this.field = new Points(starGeometry(list), this.fieldLight);
    this.field.name = 'planetarium-stars';
    this.field.frustumCulled = false;
    this.field.onBeforeRender = (renderer: WebGLRenderer) => {
      pixels.value = renderer.getDrawingBufferSize(_size).y;
    };
    this.sky.add(this.field);

    const night = new Mesh(new SphereGeometry(SPHERE.night, 24, 5, 0, Math.PI * 2, 0, Math.PI / 2), this.night);
    night.name = 'planetarium-night';
    night.renderOrder = -1;
    this.root.add(night);
  }

  /** The sky over another place, from the start of the show. */
  seenFrom(place: SkyPlace, moment?: Date | null): void {
    this.stop();
    this.place = place;
    const { meridian, now } = skyOver(place, moment);
    this.now = now;
    starsToWorld(meridian, this.turn, place.latitude);
    this.sky.quaternion.setFromRotationMatrix(_m.setFromMatrix3(this.turn));
    // The people of that place first, and then today's.
    const list = starCatalogue();
    const theirs = traditionAt(place);
    const own = theirs && list ? theirs.figures.map((figure) => this.plan(figure, list, theirs.people)) : [];
    this.shown = [...own, ...this.all].filter((one) => this.heightOf(one.middle) > HIGH_ENOUGH && one.stars.every((star) => this.heightOf(star) > 0));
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
    if (this.part === 0) {
      const { from, rough } = this.place;
      const when = this.now ? 'right now' : 'tonight';
      const people = this.shown[0]?.people;
      const first = people ? ` First, stars from ${people}.` : '';
      return { title: this.now ? 'The sky now' : "Tonight's sky", fact: `These are the real stars, ${rough ? 'about' : 'just'} as they look from ${from} ${when}.${first}` };
    }
    const now = this.shown[this.part - 1];
    if (!now) return CLOSING;
    const { name, fact, means }: PeopleFigure = now.figure;
    if (now.people) return { title: name, whose: means ? `${means}, from ${now.people}` : `From ${now.people}`, fact };
    return { title: name, fact: this.onItsHead(now) ? `${fact} From here it is upside down!` : fact };
  }

  /** 1 with the ground straight along the bottom of the view; 0 once her seat has tipped it, when the sky goes on past it instead. */
  get level(): number {
    _up.set(0, 1, 0).applyQuaternion(this.camera.quaternion); // flat-ok: up in the show's own dome, not the park
    _to.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    return smoothstep(_at.copy(UP).addScaledVector(_to, -_to.y).normalize().dot(_up), 0.8, 0.97);
  }

  /** How dark the room is, 0 to 1: the night comes up as the house lights go down. */
  dim(dark: number): void {
    this.night.uniforms.uLight!.value = dark;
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
        one.built.picture.uniforms.uLight!.value = PICTURE * smoothstep(t, 4.6, 6.4) * one.level;
      } else {
        one.built.picture.uniforms.uLight!.value = Math.min(one.built.picture.uniforms.uLight!.value as number, PICTURE * one.level);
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
    this.ground.uniforms.uGround!.value = this.level;
    const length = this.part === 0 ? OPENING_SECONDS : now ? FIGURE_SECONDS : CLOSING_SECONDS;
    if (t < length) return true;
    return this.next();
  }

  // ------------------------------------------------------------ the camera

  /** Down under, and its picture's own up is mostly down: she is shown it so. */
  private onItsHead(one: Shown): boolean {
    // A people's own figure is turned for her as they drew it.
    return !one.people && this.place.latitude < DOWN_UNDER && _at.copy(one.up).applyMatrix3(this.turn).y < -0.5; // flat-ok: a direction in the show's own dome, not a height
  }

  private heightOf(place: Vector3): number {
    return Math.asin(clamp(_at.copy(place).applyMatrix3(this.turn).y, -1, 1)) * RAD2DEG;
  }

  /** The view's height, degrees: this part's stars and their picture inside the clear part of the screen. */
  private fovFor(): number {
    const now = this.shown[this.part - 1];
    if (!now) return this.aspect < 1 ? 84 : WIDE.fov;
    const near = now.spread < CLUSTER;
    const half = Math.tan((now.reach + (near ? 0.3 : 1.5)) * DEG2RAD);
    // Clear of the words, and inside the edges.
    const [across, up] = this.aside ? [0.92 * (1 - this.aside), 0.9] : [0.92, 0.68];
    return clamp(2 * Math.atan(Math.max(half / up, half / across / this.aspect)) * RAD2DEG, near ? 3 : now.people ? 14 : 26, 92);
  }

  private lookFor(into: Quaternion): void {
    const now = this.shown[this.part - 1];
    if (now) _to.copy(now.aim).applyMatrix3(this.turn);
    else _to.set(0, Math.sin(WIDE.up * DEG2RAD), Math.cos(WIDE.up * DEG2RAD) * (this.place.latitude < 0 ? -1 : 1));
    // Leaning back in her seat, she can turn it to bring a picture near upright.
    _up.copy(UP);
    if (now && !this.onItsHead(now)) {
      _want.copy(now.up).applyMatrix3(this.turn);
      // Too close a look for any ground to be seen, or a people's own figure past its highest in the south: straight up.
      const upright = now.spread < CLUSTER || (now.people !== null && this.place.latitude < DOWN_UNDER);
      if (upright) _up.copy(_want);
      let best = -Infinity;
      for (let turned = upright ? 360 : 0; turned < 360; turned += 2) {
        _back.set(Math.sin(LEAN) * Math.sin(turned * DEG2RAD), Math.cos(LEAN), Math.sin(LEAN) * Math.cos(turned * DEG2RAD));
        const near = _at.copy(_back).addScaledVector(_to, -_back.dot(_to)).normalize().dot(_want);
        // Never so far over that the ground is above the sky.
        if (near <= best || _at.y < -1e-6) continue; // flat-ok: a direction in the show's own dome, not a height
        best = near;
        _up.copy(_back);
      }
    }
    // three's cameras look down their own -Z.
    into.setFromRotationMatrix(_m.lookAt(ORIGIN, _to, _up));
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

  private plan(figure: Figure, list: StarCatalogue, people: string | null): Shown {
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
    const spot = (name: string): Spot => {
      const i = data.stars[name];
      if (i === undefined) throw new Error(`planetarium: ${figure.name} has no star called ${name}`);
      const star = list.place(i);
      const d = star.dot(middle);
      // From inside, east is on the left of north.
      return [(-star.dot(east) / d) * RAD2DEG, (star.dot(north) / d) * RAD2DEG];
    };
    figure.draw(sketch, spot);
    const [foot, head] = figure.upright?.(spot) ?? [[0, 0], [0, 1]];
    const up = new Vector3().addScaledVector(east, foot[0] - head[0]).addScaledVector(north, head[1] - foot[1]).normalize();
    // The view is on the middle of the picture, which covers its stars.
    let look: Spot = [0, 0];
    for (let i = 0; i < 60; i += 1) {
      const { at } = sketch.farthest(look);
      const k = 0.4 / (i + 2);
      look = [look[0] + (at[0] - look[0]) * k, look[1] + (at[1] - look[1]) * k];
    }
    const aim = middle.clone().addScaledVector(east, -look[0] * DEG2RAD).addScaledVector(north, look[1] * DEG2RAD).normalize();
    const spread = Math.max(...stars.map((star) => star.angleTo(middle))) * RAD2DEG;
    return { figure, people, spread, stars, middle, east, north, sketch, up, aim, reach: sketch.farthest(look).reach, built: null, level: 0 };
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
