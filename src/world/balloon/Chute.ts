import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { LINES_DRAWN } from '../../core/inkLook';
import { PATH_SURFACE_LIFT } from '../../core/constants';
import { PALETTE } from '../../core/palette';
import { inkTint, solid, toonMaterial } from '../../art/style/materials';
import { clamp01 } from '../../core/mathUtils';
import type { Physics } from '../../physics/Physics';
import { altitudeAt } from '../terrain';
import { ChuteCloth, type ClothBall } from './chuteCloth';
import { KNEE_HIGH } from './landing';

/**
 * **One parachute, drawn**: its cloth canopy (`chuteCloth.ts`), the strings
 * from the straps of the pack on her back up to its edge, and how it goes —
 * Jim, 25 Dec 2026: on landing *"it falls realistically on top of the player,
 * and then vanishes in a pixelated effect"*.
 *
 * {@link hang} every frame she is under it; {@link letGo} as her feet touch the
 * ground; {@link fall} every frame after, until it says it is gone. From there
 * it is nobody's: she walks off out from under it, and it lies where it fell.
 *
 * The pixels are the shader's own: the cloth is ruled into squares, and each
 * goes at its own moment, shrinking as it does. The canopy and its ink outline
 * read the same squares.
 */

export interface ChuteLook {
  /** Its size against hers, 1 for hers. */
  readonly scale: number;
  /** The gores' colours, cycled round the canopy. */
  readonly colours: readonly number[];
  readonly gores: number;
  /** Grid points round each gore, and rings out from the crown: fewer for a pet's. */
  readonly perGore: number;
  readonly rings: number;
}

/** Her canopy's radius at its rim and the strings' length, metres: broad enough to read from the follow camera. */
const RADIUS = 1.75;
const LINE_LENGTH = 2.3;
const LINE_RADIUS = 0.013;

/** Points of a fallen canopy asked what is under them each frame: every one several times on the way down, for little a frame. */
const ASKED_A_FRAME = 8;
/** How far over a point it is asked from, and how far down, metres: what it is over, never a roof over it. */
const ASK_FROM = 0.5;
const ASK_REACH = 4;

/** Whoever a parachute carries: her, or one of her line. */
export interface ChuteWearer {
  /** Its pack on, with the straps up to the strings (`'flying'`) or down (`'landed'`), or off and its own things back (`'off'`). */
  wearPack(state: 'flying' | 'landed' | 'off'): void;
  /** Where the strings are tied, world metres: the top of each strap of its pack. */
  straps(left: Vector3, right: Vector3): void;
  /** Its body as it stands now, for the canopy to lie on: a {@link Chute.ball} for each part. */
  lieOn(chute: Chute): void;
}

export const HER_CHUTE: ChuteLook = {
  scale: 1,
  colours: [PALETTE.slideRail, PALETTE.flowerYellow, PALETTE.buildingRoof, PALETTE.blossomWhite],
  gores: 8,
  perGore: 3,
  rings: 8,
};

/** A pet's: smaller, in its own two colours with a cream gore between, on a coarser grid. */
export function petChute(scale: number, colours: readonly [number, number]): ChuteLook {
  return { scale, colours: [colours[0], colours[1], PALETTE.blossomWhite], gores: 6, perGore: 2, rings: 5 };
}

/** Let go, how long it falls and lies there before it starts to go, seconds, and how long it takes to go. */
export const LIES_FOR = 2.6;
export const VANISHES_IN = 1.1;
/** The squares it breaks into, metres across on her canopy. */
const SQUARE = 0.3;

const OUTLINE = 0.02;

const PIXELS_VERTEX = '#include <common>\nattribute vec2 cloth;\nvarying vec2 vCloth;';
/** Each square's own moment from its place, and how much of it is left. */
const PIXELS_FRAGMENT = `#include <common>
varying vec2 vCloth;
uniform float vanished;`;
const PIXELS_CUT = `#include <clipping_planes_fragment>
if (vanished > 0.0) {
  vec2 square = floor(vCloth);
  float moment = fract(sin(dot(square, vec2(12.9898, 78.233))) * 43758.5453);
  float left = clamp((moment * 0.75 + 0.25 - vanished) / 0.25, 0.0, 1.0);
  vec2 inSquare = abs(fract(vCloth) - 0.5);
  if (left <= 0.0 || max(inSquare.x, inSquare.y) > 0.5 * left) discard;
}`;

/** `material` with the pixels cut out of it, all sharing `vanished`. */
function pixelled<T extends Material>(material: T, vanished: { value: number }): T {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms['vanished'] = vanished;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', PIXELS_VERTEX)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = cloth;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', PIXELS_FRAGMENT)
      .replace('#include <clipping_planes_fragment>', PIXELS_CUT);
  };
  material.customProgramCacheKey = () => 'parachute-pixels';
  return material;
}

const _m = /* @__PURE__ */ new Matrix4();
const _a = /* @__PURE__ */ new Vector3();
const _b = /* @__PURE__ */ new Vector3();
const _way = /* @__PURE__ */ new Vector3();
const _thick = /* @__PURE__ */ new Vector3();
const _turn = /* @__PURE__ */ new Quaternion();
// flat-ok: a string's own axis, a unit cylinder's, turned onto the way it runs
const _axis = /* @__PURE__ */ new Vector3(0, 1, 0);

export class Chute {
  /** Stood on the planet where the strings meet; everything it draws is under it. */
  readonly root = new Group();
  readonly cloth: ChuteCloth;
  private readonly look: ChuteLook;
  private readonly canopy: Mesh;
  private readonly outline: Mesh;
  private readonly strings: InstancedMesh;
  private readonly position: BufferAttribute;
  private readonly normal: BufferAttribute;
  /** The outline's points: the cloth's, {@link OUTLINE} out along its normals. */
  private readonly hull: BufferAttribute;
  /** Which grid point each drawn corner is. */
  private readonly corner: Uint16Array;
  private readonly vanished = { value: 0 };
  private readonly balls: ClothBall[] = [];
  /** Balls already made, kept to be used again: none is made while it falls. */
  private readonly ballPool: ClothBall[] = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, r: 0 }));
  /** How high what is solid under each point stands over the terrain, metres, as last asked; 0 on open ground. */
  private readonly solidUnder: Float32Array;
  private askNext = 0;
  /** Seconds since it was let go; null while she hangs from it. */
  private fallen: number | null = null;

  constructor(look: ChuteLook) {
    this.look = look;
    const { scale, gores, perGore, rings, colours } = look;
    const segments = gores * perGore;
    const seams = Array.from({ length: gores }, (_, g) => g * perGore);
    this.cloth = new ChuteCloth({ radius: RADIUS * scale, lineLength: LINE_LENGTH * scale, segments, rings }, seams);
    this.solidUnder = new Float32Array(this.cloth.count);

    // Drawn gore by gore, so each stripe has a clean edge: the points along a
    // seam are drawn twice, once in each colour.
    const corner: number[] = [];
    const colour: number[] = [];
    const flat: number[] = [];
    const index: number[] = [];
    const tint = new Color();
    for (let g = 0; g < gores; g += 1) {
      tint.setHex(colours[g % colours.length]!);
      const first = corner.length;
      const add = (point: number, ring: number, s: number): void => {
        corner.push(point);
        colour.push(tint.r, tint.g, tint.b);
        // Laid out flat, in squares from its middle.
        const out = (ring / rings) * RADIUS * scale * 1.25;
        const a = (s / segments) * 2 * Math.PI;
        const square = SQUARE * Math.sqrt(scale);
        flat.push((Math.sin(a) * out) / square, (Math.cos(a) * out) / square);
      };
      add(0, 0, 0);
      for (let ring = 1; ring <= rings; ring += 1) for (let k = 0; k <= perGore; k += 1) add(this.cloth.point(ring, g * perGore + k), ring, g * perGore + k);
      const at = (ring: number, k: number): number => first + 1 + (ring - 1) * (perGore + 1) + k;
      for (let k = 0; k < perGore; k += 1) {
        index.push(first, at(1, k), at(1, k + 1));
        for (let ring = 1; ring < rings; ring += 1) {
          index.push(at(ring, k), at(ring + 1, k), at(ring + 1, k + 1), at(ring, k), at(ring + 1, k + 1), at(ring, k + 1));
        }
      }
    }
    this.corner = Uint16Array.from(corner);
    this.position = new BufferAttribute(new Float32Array(corner.length * 3), 3).setUsage(DynamicDrawUsage);
    this.normal = new BufferAttribute(new Float32Array(corner.length * 3), 3).setUsage(DynamicDrawUsage);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('normal', this.normal);
    geometry.setAttribute('color', new BufferAttribute(Float32Array.from(colour), 3));
    geometry.setAttribute('cloth', new BufferAttribute(Float32Array.from(flat), 2));
    geometry.setIndex(index);

    this.canopy = solid(new Mesh(geometry, pixelled(toonMaterial(0xffffff, { vertexColors: true, side: DoubleSide }), this.vanished)));
    this.canopy.name = 'parachute:canopy';
    // The ink hull's own points, a little out from the cloth's, as every outline's are (`addOutline`).
    this.hull = new BufferAttribute(new Float32Array(corner.length * 3), 3).setUsage(DynamicDrawUsage);
    const hull = new BufferGeometry();
    hull.setAttribute('position', this.hull);
    hull.setAttribute('cloth', geometry.getAttribute('cloth'));
    hull.setIndex(geometry.getIndex());
    this.outline = new Mesh(hull, pixelled(new MeshBasicMaterial({ color: inkTint(colours[0]!), side: BackSide }), this.vanished));
    this.outline.name = 'parachute:canopy-outline';
    this.outline.renderOrder = -1;
    this.outline.visible = !LINES_DRAWN;
    // Its points move about under it: never culled by where they once were.
    this.canopy.frustumCulled = false;
    this.outline.frustumCulled = false;

    const string = new CylinderGeometry(1, 1, 1, 5, 1, true);
    string.translate(0, 0.5, 0); // flat-ok: the string's own axis
    this.strings = new InstancedMesh(string, toonMaterial(PALETTE.blossomWhite), gores);
    this.strings.name = 'parachute:strings';
    this.strings.instanceMatrix.setUsage(DynamicDrawUsage);
    this.strings.frustumCulled = false;

    this.root.name = 'prop.parachute';
    this.root.add(this.canopy, this.outline, this.strings);
    this.root.visible = false;
    this.write();
  }

  /** Bundled up again, for another jump. */
  pack(): void {
    this.cloth.pack();
    this.solidUnder.fill(0);
    this.fallen = null;
    this.vanished.value = 0;
    this.canopy.castShadow = true;
    this.root.visible = false;
  }

  /**
   * **She hangs from it**: the canopy stood at `at`, turned by `turn` (the
   * ground's own lean), filled by `open`, its strings run from `left` and
   * `right`, where the straps of her pack end, world metres.
   */
  hang(dt: number, at: Vector3, turn: Quaternion, open: number, left: Vector3, right: Vector3): void {
    this.root.visible = open > 0;
    if (!this.root.visible) return;
    this.root.position.copy(at);
    this.root.quaternion.copy(turn);
    this.cloth.step(dt, open, this.balls);
    this.root.updateMatrixWorld(true);
    this.root.worldToLocal(_a.copy(left));
    this.root.worldToLocal(_b.copy(right));
    this.run(_a, _b, 1);
    this.write();
  }

  /** Her feet are down: it is let go, to fall on her. */
  letGo(): void {
    if (this.fallen === null) this.fallen = 0;
  }

  /**
   * A frame of it falling, lying there and going. `under` gives the balls it
   * lies on ({@link ball}) in world metres: whoever is under it, wherever she
   * has walked to. False once it is gone.
   */
  fall(dt: number, under: ChuteWearer | null, physics: Physics): boolean {
    if (this.fallen === null || !this.root.visible) return false;
    this.fallen += dt;
    this.vanished.value = clamp01((this.fallen - LIES_FOR) / VANISHES_IN);
    if (this.vanished.value >= 1) {
      this.root.visible = false;
      return false;
    }
    this.canopy.castShadow = this.vanished.value < 0.4;
    this.balls.length = 0;
    under?.lieOn(this);
    this.askUnder(physics);
    // What is under each point: the ground on the planet as it is there, a
    // bridge or a lawn's edge standing on it, or a path laid on either.
    const { at, ground, count } = this.cloth;
    for (let p = 0; p < count; p += 1) {
      this.root.localToWorld(_a.set(at[p * 3]!, at[p * 3 + 1]!, at[p * 3 + 2]!));
      ground[p] = at[p * 3 + 1]! - altitudeAt(_a.x, _a.y, _a.z) + this.solidUnder[p]! + PATH_SURFACE_LIFT;
    }
    this.cloth.step(dt, null, this.balls);
    // The strings are let go too, and drop out of sight under it.
    this.strings.visible = false;
    this.write();
    return true;
  }

  /** The next few points' {@link solidUnder}, round and round. */
  private askUnder(physics: Physics): void {
    const { at, count } = this.cloth;
    for (let k = 0; k < ASKED_A_FRAME; k += 1) {
      const p = this.askNext;
      this.askNext = (p + 1) % count;
      this.root.localToWorld(_a.set(at[p * 3]!, at[p * 3 + 1]! + ASK_FROM, at[p * 3 + 2]!));
      const below = physics.groundBelow(_a.x, _a.y, _a.z, ASK_REACH);
      const over = below ? altitudeAt(below.x, below.y, below.z) : 0;
      // A surface it can lie on, no taller than she may land among: hung over
      // a lamp post it was a tent. Whoever is under it is its balls' business
      // ({@link ball}).
      this.solidUnder[p] = below && over > 0 && over <= KNEE_HIGH && physics.moverOf(below.collider) === undefined ? over : 0;
    }
  }

  /** Something under it that it lies on, world metres. */
  ball(x: number, y: number, z: number, r: number): void {
    this.root.worldToLocal(_a.set(x, y, z));
    const ball = (this.ballPool[this.balls.length] ??= { x: 0, y: 0, z: 0, r: 0 });
    ball.x = _a.x;
    ball.y = _a.y;
    ball.z = _a.z;
    ball.r = r;
    this.balls.push(ball);
  }

  /** The strings, each from the strap on its own side up to its seam on the rim. */
  private run(left: Vector3, right: Vector3, thickness: number): void {
    this.strings.visible = true;
    const { at } = this.cloth;
    const radius = LINE_RADIUS * Math.sqrt(this.look.scale) * thickness;
    for (let k = 0; k < this.look.gores; k += 1) {
      const i = this.cloth.tiedPoint(k);
      const angle = (k / this.look.gores) * 2 * Math.PI;
      const side = Math.sin(angle);
      // The seams straight ahead and behind take one strap each.
      const from = side > 1e-6 || (Math.abs(side) <= 1e-6 && k === 0) ? left : right;
      _way.set(at[i]! - from.x, at[i + 1]! - from.y, at[i + 2]! - from.z);
      const length = Math.max(1e-4, _way.length());
      _turn.setFromUnitVectors(_axis, _way.multiplyScalar(1 / length));
      this.strings.setMatrixAt(k, _m.compose(from, _turn, _thick.set(radius, length, radius)));
    }
    this.strings.instanceMatrix.needsUpdate = true;
  }

  /** The cloth's points into the drawn mesh. */
  private write(): void {
    const { at, facing } = this.cloth;
    const position = this.position.array as Float32Array;
    const normal = this.normal.array as Float32Array;
    const hull = this.hull.array as Float32Array;
    for (let c = 0; c < this.corner.length; c += 1) {
      const i = this.corner[c]! * 3;
      for (let axis = 0; axis < 3; axis += 1) {
        position[c * 3 + axis] = at[i + axis]!;
        normal[c * 3 + axis] = facing[i + axis]!;
        hull[c * 3 + axis] = at[i + axis]! + facing[i + axis]! * OUTLINE;
      }
    }
    this.position.needsUpdate = true;
    this.normal.needsUpdate = true;
    this.hull.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.canopy.geometry.dispose();
    this.outline.geometry.dispose();
    (this.canopy.material as Material).dispose();
    (this.outline.material as Material).dispose();
    this.strings.geometry.dispose();
    (this.strings.material as Material).dispose();
    this.strings.dispose();
  }
}
