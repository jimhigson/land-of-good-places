import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { Rng } from '../../core/mathUtils';
import { FLUME_LOG_HALF_LENGTH, FLUME_LOG_HALF_WIDTH } from './dimensions';
import { inPool } from './pool';
import type { ShotView } from '../thrillRide/types';
import { withoutInk } from '../../core/inkLook';
import { waterMaterial } from '../../art/style/water';
import { notToon } from '../../art/style/notToon';

/**
 * **The splash at the foot of the drop** (#1073): a wave curling away on each
 * side of the log as it ploughs in, a hundred white drops thrown up, rings spreading
 * across the pool, and a few drops left on the picture when it was her own
 * eyes. All of it solid paint but the drops on the picture, in four draws, and
 * nothing made after it is built.
 *
 * It lives in the ride's own frame, where up is the pool's up near enough.
 */
const DROPS = 200;
const RINGS = 6;
const FALL = 9;
/** Metres of pool the plough lasts, and the speed it was at its biggest. */
export const PLOUGH = 12;
const FULL_SPEED = 13;
/** Drops thrown up as it lands, which is what Jim asked for: "like 100", and white. */
export const BURST = 100;
/** …and a pet's. */
const LITTLE = 22;
/** Of those, the ones flung back over the nose and past her as it ploughs on, one after another for this many seconds. */
const PAST_HER = 16;
const PAST_FOR = 1.3;
/** …and a few more a second at full speed, off its sides as it ploughs on. */
const THROWN = 70;
/**
 * A drop that is large on the picture is see-through, and the more so the
 * larger it is, so a face or the park always shows through it however the ride
 * is stopped (Jim, 25 December). Its width over how far away it is: solid
 * white under the first, faintest at the second.
 */
const SOLID_UNDER = 0.022;
const FAINTEST_AT = 0.13;
const LARGE = 0.045;
const FAINTEST = 0.24;
/** None hangs in front of her: large for this many seconds, it thins away over this many more. */
const LARGE_FOR = 0.26;
const THINS_IN = 0.12;
const RING_SECONDS = 1.7;
// flat-ok: a drop's own long axis, in its own frame
const UP = /* @__PURE__ */ new Vector3(0, 1, 0);
/** How long drops stay on the picture, seconds. */
const WET = 1.8;

/** A log in the pool: where it is, how it is turned, how far in, how fast. */
export interface PloughingLog {
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  readonly into: number;
  readonly speed: number;
}

export class FlumeSplash {
  readonly root = new Group();
  private readonly drops: InstancedMesh;
  /** The large ones, which are seen through: a second draw, with how faint each is in its colour. */
  private readonly nearDrops: InstancedMesh;
  private readonly faint: InstancedBufferAttribute;
  private readonly rings: InstancedMesh;
  private readonly waves: Mesh;
  private readonly lens: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly at = new Float32Array(DROPS * 3);
  private readonly going = new Float32Array(DROPS * 3);
  private readonly life = new Float32Array(DROPS);
  private readonly size = new Float32Array(DROPS);
  /** Seconds each has been large on the picture. */
  private readonly large = new Float32Array(DROPS);
  private alive = 0;
  private owed = 0;
  private readonly ringAt = new Float32Array(RINGS * 3);
  private readonly ringAge = new Float32Array(RINGS).fill(RING_SECONDS);
  private readonly ringed: boolean;
  private readonly onWater: (at: Vector3) => void;
  private nextRing = 0;
  private sinceRing = 0;
  private wet = 0;
  private height = 0;
  private surface = 0;
  private struck = false;
  private sinceLanding = 0;
  private flung = PAST_HER;
  private readonly rng = new Rng(0x5b1a54);
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly v = new Vector3();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly eye = new Vector3();
  private readonly eyeWas = new Vector3();
  private readonly eyeGoing = new Vector3();

  /** `ringed`: with painted rings, for water with no ripples of its own. `onWater`: a drop has come down in the pool there, in the ride's frame. */
  constructor(ringed: boolean, onWater: (at: Vector3) => void) {
    this.ringed = ringed;
    this.onWater = onWater;
    this.root.name = 'logFlume:splash';
    this.drops = new InstancedMesh(dropGeometry(), withoutInk(waterMaterial(0xffffff, { banded: true, vertexColors: true }), 'effect'), DROPS);
    const clear = new IcosahedronGeometry(1, 2);
    clear.deleteAttribute('uv');
    this.faint = new InstancedBufferAttribute(new Float32Array(DROPS * 4).fill(1), 4);
    this.faint.setUsage(DynamicDrawUsage);
    clear.setAttribute('color', this.faint);
    this.nearDrops = new InstancedMesh(clear, waterMaterial(0xffffff, { banded: true, vertexColors: true, transparent: true }), DROPS);
    this.nearDrops.renderOrder = 80;
    // flat-ok: a ring under 5 m across, on the pool, in the ride's frame
    this.rings = new InstancedMesh(new RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), withoutInk(waterMaterial(PALETTE.waterFoam, { banded: true }), 'effect'), RINGS);
    this.waves = new Mesh(waveGeometry(), withoutInk(waterMaterial(0xffffff, { banded: true, vertexColors: true, side: DoubleSide }), 'water'));
    this.lens = new Mesh(lensGeometry(), notToon('screen', new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthTest: false, depthWrite: false })));
    this.lens.renderOrder = 90;
    this.lens.matrixAutoUpdate = false;
    for (const mesh of [this.drops, this.nearDrops, this.rings, this.waves, this.lens]) {
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
    this.drops.name = 'logFlume:drops';
    this.nearDrops.name = 'logFlume:near drops';
    this.nearDrops.count = 0;
    this.rings.name = 'logFlume:rings';
    this.waves.name = 'logFlume:waves';
    this.lens.name = 'logFlume:wet picture';
    this.drops.count = 0;
    this.rings.count = 0;
    this.waves.visible = false;
    this.lens.visible = false;
  }

  /** Every frame: `log` is one in the pool and still going fast, or null. */
  update(dt: number, log: PloughingLog | null, up: Vector3): void {
    if (dt <= 0) return;
    const strength = log ? Math.min(1, log.speed / FULL_SPEED) * Math.min(1, Math.max(0, log.into + 0.6) / 0.8) * Math.min(1, Math.max(0, PLOUGH - log.into) / 5) : 0;
    this.height += (strength - this.height) * Math.min(1, dt * (strength > this.height ? 14 : 5));
    this.waves.visible = this.height > 0.02 && log !== null;
    if (!log) this.struck = false;
    if (log) {
      if (!this.struck && log.into > 0) {
        this.struck = true;
        this.sinceLanding = 0;
        this.flung = 0;
        for (let i = PAST_HER; i < BURST; i += 1) this.throwUp(log, false);
      }
      if (this.struck) {
        this.sinceLanding += dt;
        for (; this.flung < PAST_HER && this.sinceLanding > (this.flung / PAST_HER) * PAST_FOR; this.flung += 1) this.throwUp(log, true);
      }
      this.waves.position.copy(log.position);
      this.waves.quaternion.copy(log.quaternion);
      this.waves.scale.set(0.75 + 0.45 * this.height, 1.05 * this.height, 0.75 + 0.35 * this.height);
      this.surface = log.position.y;
      this.owed += THROWN * strength * strength * dt;
      while (this.owed >= 1) {
        this.owed -= 1;
        this.throwDrop(log, strength);
      }
      this.sinceRing += dt;
      if (this.ringed && strength > 0.12 && this.sinceRing > 0.28) {
        this.sinceRing = 0;
        this.ringAt.set([log.position.x, log.position.y + 0.03, log.position.z], this.nextRing * 3);
        this.ringAge[this.nextRing] = 0;
        this.nextRing = (this.nextRing + 1) % RINGS;
      }
    }
    this.moveDrops(dt, up);
    this.spreadRings(dt);
  }

  /** A little one, where a pet goes in. */
  little(at: Vector3): void {
    for (let i = 0; i < LITTLE && this.alive < DROPS; i += 1) {
      const { rng } = this;
      const one = this.alive;
      this.alive += 1;
      const round = rng.range(0, Math.PI * 2);
      const out = rng.range(0.6, 2.4);
      this.surface = at.y;
      this.p.set(at.x + Math.cos(round) * 0.35, at.y + 0.05, at.z + Math.sin(round) * 0.35).toArray(this.at, one * 3);
      this.v.set(Math.cos(round) * out, rng.range(2.2, 4.8), Math.sin(round) * out).toArray(this.going, one * 3);
      this.life[one] = 0;
      this.large[one] = 0;
      this.size[one] = rng.range(0.04, 0.11);
    }
  }

  /** One of the hundred: up and out from either side of it or over its nose, some of them coming down past her. */
  private throwUp(log: PloughingLog, pastHer: boolean): void {
    if (this.alive >= DROPS) return;
    const { rng } = this;
    const i = this.alive;
    this.alive += 1;
    const side = rng.chance(0.5) ? 1 : -1;
    const nose = pastHer || rng.chance(0.3);
    this.p.set(nose ? rng.range(-0.8, 0.8) : side * rng.range(0.9, 1.2) * FLUME_LOG_HALF_WIDTH, 0.05, nose ? FLUME_LOG_HALF_LENGTH : rng.range(-1, FLUME_LOG_HALF_LENGTH));
    if (pastHer) {
      this.p.set(side * rng.range(0.25, 1.1), 0.35, FLUME_LOG_HALF_LENGTH + 0.4);
      this.v.set(side * rng.range(0.2, 1.8), rng.range(3.4, 5.6), log.speed - rng.range(8, 11));
      this.size[i] = rng.range(0.05, 0.11);
    } else {
      this.v.set(side * (nose ? rng.range(0.3, 2.4) : rng.range(0.5, 3.4)), rng.range(4.2, 10), log.speed * rng.range(0.3, 0.8));
      this.size[i] = rng.range(0.05, 0.17);
    }
    this.p.applyQuaternion(this.level(log)).add(log.position).toArray(this.at, i * 3);
    this.v.applyQuaternion(this.q).toArray(this.going, i * 3);
    this.life[i] = 0;
    this.large[i] = 0;
  }

  /** The way a log is heading, without its pitch and roll. */
  private level(log: PloughingLog): Quaternion {
    this.s.set(0, 0, 1).applyQuaternion(log.quaternion);
    return this.q.setFromAxisAngle(UP, Math.atan2(this.s.x, this.s.z));
  }

  private throwDrop(log: PloughingLog, strength: number): void {
    if (this.alive >= DROPS) return;
    const { rng } = this;
    const i = this.alive;
    this.alive += 1;
    const side = rng.chance(0.5) ? 1 : -1;
    const nose = rng.chance(0.3);
    this.p.set(nose ? rng.range(-0.7, 0.7) : side * FLUME_LOG_HALF_WIDTH, 0.05, nose ? FLUME_LOG_HALF_LENGTH : rng.range(-0.4, FLUME_LOG_HALF_LENGTH));
    this.p.applyQuaternion(log.quaternion).add(log.position);
    this.p.toArray(this.at, i * 3);
    const on = log.speed * rng.range(0.35, 0.8);
    this.v.set(nose ? rng.range(-2.2, 2.2) : side * rng.range(1.6, 5.2) * strength, rng.range(2.8, 8.2) * (0.35 + 0.65 * strength), nose ? on + 1.5 : on);
    this.v.applyQuaternion(log.quaternion);
    this.v.toArray(this.going, i * 3);
    this.life[i] = 0;
    this.large[i] = 0;
    this.size[i] = rng.range(0.05, 0.155) * (0.6 + 0.5 * strength);
  }

  private moveDrops(dt: number, up: Vector3): void {
    const { at, going, life, size } = this;
    for (let i = this.alive - 1; i >= 0; i -= 1) {
      const k = i * 3;
      life[i]! += dt;
      for (let c = 0; c < 3; c += 1) {
        going[k + c]! -= FALL * dt * up.getComponent(c);
        at[k + c]! += going[k + c]! * dt;
      }
      // Down to the pool, or past its wall to the grass.
      const inIt = inPool(at[k]!, at[k + 2]!);
      const under = this.surface - (inIt ? 0.1 : 0.9);
      if (at[k + 1]! > under || life[i]! < 0.2) continue;
      if (inIt) this.onWater(this.p.fromArray(at, k));
      // Back in the water: the last one alive takes its place.
      this.alive -= 1;
      const last = this.alive * 3;
      at.copyWithin(k, last, last + 3);
      going.copyWithin(k, last, last + 3);
      life[i] = life[this.alive]!;
      this.large[i] = this.large[this.alive]!;
      size[i] = size[this.alive]!;
    }
  }

  /** Each drop as this picture sees it: long the way it goes past, and see-through if it is large. */
  private drawDrops(dt: number, camera: PerspectiveCamera | null): void {
    if (camera) {
      this.root.worldToLocal(this.eye.setFromMatrixPosition(camera.matrixWorld));
      this.eyeGoing.subVectors(this.eye, this.eyeWas).divideScalar(Math.max(dt, 1e-3));
      this.eyeWas.copy(this.eye);
    }
    // A cut is not a movement.
    if (!camera || dt <= 0 || this.eyeGoing.lengthSq() > 900) this.eyeGoing.set(0, 0, 0);
    let small = 0;
    let large = 0;
    for (let i = 0; i < this.alive; i += 1) {
      const wide = this.size[i]!;
      this.p.fromArray(this.at, i * 3);
      this.v.fromArray(this.going, i * 3).sub(this.eyeGoing);
      const fast = this.v.length();
      const long = 1 + Math.min(1.1, fast * 0.12);
      // Its shaded side stays underneath.
      if (this.v.y < 0) this.v.negate();
      if (fast > 0.01) this.q.setFromUnitVectors(UP, this.v.divideScalar(fast));
      else this.q.identity();
      const thin = wide / Math.sqrt(long);
      this.m.compose(this.p, this.q, this.s.set(thin, wide * long, thin));
      const shown = camera ? wide / Math.max(0.05, this.p.distanceTo(this.eye)) : 0;
      if (shown < SOLID_UNDER) {
        this.drops.setMatrixAt(small, this.m);
        small += 1;
        continue;
      }
      const much = Math.min(1, (shown - SOLID_UNDER) / (FAINTEST_AT - SOLID_UNDER));
      if (shown > LARGE) this.large[i]! += dt;
      const left = 1 - Math.max(0, this.large[i]! - LARGE_FOR) / THINS_IN;
      if (left <= 0) continue;
      this.nearDrops.setMatrixAt(large, this.m);
      this.faint.setW(large, left * (1 + (FAINTEST - 1) * Math.sqrt(much)));
      large += 1;
    }
    this.drops.count = small;
    this.nearDrops.count = large;
    if (small > 0) this.drops.instanceMatrix.needsUpdate = true;
    if (large > 0) {
      this.nearDrops.instanceMatrix.needsUpdate = true;
      this.faint.needsUpdate = true;
    }
  }

  private spreadRings(dt: number): void {
    let shown = 0;
    for (let i = 0; i < RINGS; i += 1) {
      const age = (this.ringAge[i]! += dt) / RING_SECONDS;
      if (age >= 1) continue;
      // Spreading and sinking: it goes under the water rather than fading.
      this.p.fromArray(this.ringAt, i * 3);
      this.p.y -= age * age * 0.05;
      this.m.compose(this.p, this.q.identity(), this.s.set(1.1 + 3.1 * Math.sqrt(age), 1, 1.1 + 3.1 * Math.sqrt(age)));
      this.rings.setMatrixAt(shown, this.m);
      shown += 1;
    }
    this.rings.count = shown;
    if (shown > 0) this.rings.instanceMatrix.needsUpdate = true;
  }

  /** Water on the picture: it has just hit her. */
  wetPicture(): void {
    this.wet = WET;
  }

  /** She is off the ride: the next one starts dry. */
  dryPicture(): void {
    this.wet = 0;
  }

  /** After the view is set, `null` when she is not on the ride: the spray as it sees it. The drops on the picture stay on it and run down, in her own eyes only. */
  onPicture(dt: number, camera: PerspectiveCamera, view: ShotView | null): void {
    this.drawDrops(dt, view ? camera : null);
    const hers = view === 'eyes';
    // They wait for her eyes: the splash itself is seen from outside.
    if (hers) this.wet = Math.max(0, this.wet - dt);
    this.lens.visible = hers && this.wet > 0;
    if (!this.lens.visible) return;
    const gone = 1 - this.wet / WET;
    this.lens.material.opacity = 0.55 * Math.min(1, this.wet / 1.1);
    // Just in front of the glass, filling the picture's height whatever the lens.
    const away = 0.4;
    const tall = Math.tan((camera.fov * Math.PI) / 360) * away;
    this.m.makeTranslation(0, -tall * 0.5 * gone * gone, -away).scale(this.s.set(tall * camera.aspect, tall, tall));
    this.lens.matrix.copy(this.root.matrixWorld).invert().multiply(camera.matrixWorld).multiply(this.m);
    this.lens.matrixWorldNeedsUpdate = true;
  }
}

/** A drop: white, and a very little shaded underneath so it is round against a white sky. */
function dropGeometry(): BufferGeometry {
  const g = new IcosahedronGeometry(1, 1);
  g.deleteAttribute('uv');
  const position = g.getAttribute('position');
  const white = new Color(0xffffff);
  const under = new Color(PALETTE.waterTop).lerp(white, 0.45);
  const colour = new Color();
  const paint = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) colour.copy(white).lerp(under, Math.min(1, Math.max(0, -position.getY(i) * 1.1 - 0.15))).toArray(paint, i * 3);
  g.setAttribute('color', new BufferAttribute(paint, 3));
  return g;
}

/** The two waves: each a sheet from the log's nose to behind it, rising, curling out and falling away astern. */
function waveGeometry(): BufferGeometry {
  const long = 26;
  const tall = 7;
  const at: number[] = [];
  const paint: number[] = [];
  const index: number[] = [];
  const foam = new Color(PALETTE.waterFoam);
  const mid = new Color(PALETTE.waterTop);
  const deep = new Color(PALETTE.waterDeep);
  const colour = new Color();
  for (const side of [-1, 1]) {
    const first = at.length / 3;
    for (let i = 0; i <= long; i += 1) {
      const t = i / long;
      const z = FLUME_LOG_HALF_LENGTH + 0.45 - t * 4.6;
      // Up fast at the nose, highest beside her, and down to nothing astern, its crest in rounded tongues.
      const swell = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.55);
      const tongue = Math.abs(Math.sin(t * Math.PI * 5));
      const out = FLUME_LOG_HALF_WIDTH * Math.min(1, 0.35 + t * 2.6) + t * 1.5;
      for (let j = 0; j <= tall; j += 1) {
        const u = j / tall;
        const curl = u * u * swell * (0.9 + 0.7 * t);
        const height = 1.9 * swell * (0.78 + 0.22 * tongue * u);
        at.push(side * (out + curl), height * Math.sin(u * 1.95) - 0.12, z - u * 0.5);
        colour.copy(deep).lerp(mid, Math.min(1, u * 2)).lerp(foam, Math.min(1, Math.max(0, u * 2 - 1 + 0.35 * tongue * u)));
        paint.push(colour.r, colour.g, colour.b);
      }
    }
    for (let i = 0; i < long; i += 1) {
      for (let j = 0; j < tall; j += 1) {
        const a = first + i * (tall + 1) + j;
        const b = a + tall + 1;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Drops on the picture, in a frame a half-picture wide and tall: each a bead with a bright glint. */
function lensGeometry(): BufferGeometry {
  const rng = new Rng(0x1e45);
  const body = new Color(PALETTE.waterTop);
  const shine = new Color(PALETTE.waterFoam);
  const parts: BufferGeometry[] = [];
  const disc = (x: number, y: number, r: number, long: number, colour: Color, z: number): void => {
    const g = new SphereGeometry(1, 14, 8).scale(r * 0.6, r * long, 0.0001).translate(x, y, z);
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const paint = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < paint.length; i += 3) colour.toArray(paint, i);
    g.setAttribute('color', new BufferAttribute(paint, 3));
    parts.push(g);
  };
  for (let i = 0; i < 13; i += 1) {
    // Round the edges of the picture, so what is ahead of her is still seen.
    const a = (i / 13) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const far = rng.range(0.62, 0.95);
    const x = Math.cos(a) * far;
    const y = Math.sin(a) * far;
    const r = rng.range(0.04, 0.12);
    disc(x, y, r, rng.range(1, 1.5), body, 0);
    disc(x - r * 0.18, y + r * 0.4, r * 0.3, 1, shine, 0.001);
  }
  const whole = mergeGeometries(parts);
  if (!whole) throw new Error('log flume: the drops on the picture would not merge');
  for (const part of parts) part.dispose();
  return whole;
}
