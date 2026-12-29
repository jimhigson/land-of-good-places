import { InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import type { CharacterModel } from './CharacterModel';

/**
 * **Where she is, for something thin that lies against her**: the balloon
 * strings. Jim, 26 Dec 2026: *"The balloon strings go through the player's head
 * or hair sometimes … Is it possible to make them collide realistically here?"*
 *
 * Measured off the model itself, whatever hair, hat, glasses, bag or wheelchair
 * it has on, and not written down a second time: her head with all it wears is
 * one {@link StarMap}, how far out she reaches each way from a middle, and her
 * body with what is on her back another. Her arms are two rods and the
 * floor-length ponytail, which swings, a row of them.
 */

/** Directions a map is measured in: rows from straight up to straight down, columns round. */
const ROWS = 24;
const COLS = 36;
/** Kept off what is drawn: half a string's thickness, and what a straight link cuts off a curve, metres. */
const CLEAR = 0.04;
/** How steeply a map may fall away from what sticks out (a bun, a spike, a brim), metres down for a metre round: a string pulled over that spans the hollow beside it. */
const STEEPEST = 0.6;
/** How finely a triangle is measured, metres. */
const FINE = 0.04;
const ARM_RADIUS = 0.11;
/** `ponytail.ts`: how fat it is at the tie and at the tip. */
const TAIL_RADIUS = [0.115, 0.045] as const;
/** What lies across her face, or under her chin, is eased this far to the side of the hand that has it at a time, metres. */
const OFF_FACE = 0.004;
/** Frames between two looks at whether she has changed (a hat, a hair cut, a bag). */
const LOOK_AGAIN = 20;

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _m = new Matrix4();
const _one = new Matrix4();

/** How far something reaches from a middle, every way round. */
class StarMap {
  private readonly out = new Float32Array((ROWS + 1) * COLS);
  /** The furthest of them. */
  private most = 0;
  private readonly inverse = new Matrix4();
  private readonly middle = new Vector3();
  private readonly aside = new Vector3();
  /** The middle in the world this step. */
  private x = 0;
  private y = 0;
  private z = 0;
  /** The most of a metre of the world one of its own metres is. */
  private scale = 1;

  private readonly height: number;
  /** It has a face, up its +Z: 1 to keep that clear to the right of her, -1 to the left; 0 for no face. */
  side = 0;

  /** `height`: how far up its frame the middle is. */
  constructor(height: number) {
    this.height = height;
  }

  measure(frame: Object3D, parts: readonly Object3D[], without: readonly Object3D[]): void {
    this.out.fill(0);
    this.most = 0;
    frame.updateWorldMatrix(true, false);
    const home = new Matrix4().copy(frame.matrixWorld).invert();
    const visit = (node: Object3D): void => {
      if (!node.visible || without.includes(node)) return;
      node.updateWorldMatrix(false, false);
      if (node instanceof Mesh) {
        for (let i = 0; i < (node instanceof InstancedMesh ? node.count : 1); i += 1) {
          _m.multiplyMatrices(home, node.matrixWorld);
          if (node instanceof InstancedMesh) _m.multiply(_one.fromArray(node.instanceMatrix.array, i * 16));
          this.add(node, _m);
        }
      }
      for (const child of node.children) visit(child);
    };
    for (const part of parts) {
      part.updateWorldMatrix(true, false);
      visit(part);
    }
    this.ease();
  }

  /** No side of it steeper than {@link STEEPEST}. */
  private ease(): void {
    const { out } = this;
    const row = Math.PI / ROWS;
    for (let pass = 0; pass < 8; pass += 1) {
      for (let i = 0; i <= ROWS; i += 1) {
        const col = ((Math.PI * 2) / COLS) * Math.sin(i * row);
        for (let k = 0; k < COLS; k += 1) {
          const at = i * COLS + k;
          const across = Math.max(out[i * COLS + ((k + 1) % COLS)]!, out[i * COLS + ((k + COLS - 1) % COLS)]!);
          const along = Math.max(i > 0 ? out[at - COLS]! : 0, i < ROWS ? out[at + COLS]! : 0);
          out[at] = Math.max(out[at]!, across * (1 - STEEPEST * col), along * (1 - STEEPEST * row));
        }
      }
    }
  }

  private add(mesh: Mesh, into: Matrix4): void {
    const position = mesh.geometry.getAttribute('position');
    if (!position) return;
    const { index } = mesh.geometry;
    const count = index ? index.count : position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      _a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(into);
      _b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(into);
      _c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(into);
      const cuts = Math.min(12, Math.max(1, Math.ceil(Math.max(_a.distanceTo(_b), _b.distanceTo(_c), _c.distanceTo(_a)) / FINE)));
      for (let u = 0; u <= cuts; u += 1) {
        for (let v = 0; v <= cuts - u; v += 1) {
          const p = u / cuts;
          const q = v / cuts;
          const r = 1 - p - q;
          this.point(_a.x * r + _b.x * p + _c.x * q, _a.y * r + _b.y * p + _c.y * q - this.height, _a.z * r + _b.z * p + _c.z * q);
        }
      }
    }
  }

  /** Every direction next to this one reaches at least as far: read between them, it is never short. */
  private point(x: number, y: number, z: number): void {
    const far = Math.sqrt(x * x + y * y + z * z);
    if (far < 1e-6) return;
    const row = Math.min(ROWS - 1, Math.floor((Math.acos(y / far) / Math.PI) * ROWS));
    const col = Math.floor(turnOf(x, z));
    for (const at of [row * COLS + col, row * COLS + ((col + 1) % COLS), (row + 1) * COLS + col, (row + 1) * COLS + ((col + 1) % COLS)]) {
      if (this.out[at]! < far) this.out[at] = far;
    }
    if (far > this.most) this.most = far;
  }

  pose(frame: Object3D): void {
    const e = frame.matrixWorld.elements;
    this.inverse.copy(frame.matrixWorld).invert();
    this.middle.set(0, this.height, 0).applyMatrix4(frame.matrixWorld);
    this.scale = Math.max(Math.hypot(e[0]!, e[1]!, e[2]!), Math.hypot(e[4]!, e[5]!, e[6]!), Math.hypot(e[8]!, e[9]!, e[10]!));
    this.aside.set(e[0]!, e[1]!, e[2]!).normalize();
  }

  shift(x: number, y: number, z: number): void {
    this.x = this.middle.x + x;
    this.y = this.middle.y + y;
    this.z = this.middle.z + z;
  }

  /** Point `i` of `line`, out of it along the line from its middle. */
  clear(line: Float64Array, i: number): boolean {
    const wx = line[i]! - this.x;
    const wy = line[i + 1]! - this.y;
    const wz = line[i + 2]! - this.z;
    const near = this.most * this.scale + CLEAR;
    if (wx * wx + wy * wy + wz * wz >= near * near) return false;
    const e = this.inverse.elements;
    const x = e[0]! * wx + e[4]! * wy + e[8]! * wz;
    const y = e[1]! * wx + e[5]! * wy + e[9]! * wz;
    const z = e[2]! * wx + e[6]! * wy + e[10]! * wz;
    const far = Math.sqrt(x * x + y * y + z * z);
    if (far < 1e-6) return false;
    const down = Math.min(ROWS - 1e-6, (Math.acos(y / far) / Math.PI) * ROWS);
    const round = turnOf(x, z);
    const row = Math.floor(down);
    const col = Math.floor(round);
    const next = (col + 1) % COLS;
    const u = round - col;
    const { out } = this;
    const above = out[row * COLS + col]! * (1 - u) + out[row * COLS + next]! * u;
    const below = out[(row + 1) * COLS + col]! * (1 - u) + out[(row + 1) * COLS + next]! * u;
    const reach = above + (below - above) * (down - row) + CLEAR;
    if (far >= reach) return false;
    const k = reach / far;
    line[i] = this.x + wx * k;
    line[i + 1] = this.y + wy * k;
    line[i + 2] = this.z + wz * k;
    if (this.side !== 0 && z > 0.1 * far && y < 0.6 * far && x * this.side < 0.9 * far) {
      const way = OFF_FACE * this.side;
      line[i]! += this.aside.x * way;
      line[i + 1]! += this.aside.y * way;
      line[i + 2]! += this.aside.z * way;
    }
    return true;
  }
}

/** Which way round, in columns. */
function turnOf(x: number, z: number): number {
  const turn = (Math.atan2(x, z) / (Math.PI * 2) + 0.5) * COLS;
  return turn >= COLS ? 0 : turn;
}

/** A rod with round ends, `radius` at one and `tip` at the other. */
class Rod {
  readonly from = new Vector3();
  readonly to = new Vector3();
  private readonly radius: number;
  private readonly tip: number;

  constructor(radius: number, tip: number) {
    this.radius = radius;
    this.tip = tip;
  }

  clear(line: Float64Array, i: number, x: number, y: number, z: number): boolean {
    const { from, to } = this;
    const ax = to.x - from.x;
    const ay = to.y - from.y; // flat-ok: one part of a vector along her arm
    const az = to.z - from.z;
    let dx = line[i]! - from.x - x;
    let dy = line[i + 1]! - from.y - y;
    let dz = line[i + 2]! - from.z - z;
    const long = ax * ax + ay * ay + az * az;
    const t = long > 1e-9 ? Math.min(1, Math.max(0, (dx * ax + dy * ay + dz * az) / long)) : 0;
    dx -= ax * t;
    dy -= ay * t;
    dz -= az * t;
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const reach = this.radius + (this.tip - this.radius) * t + CLEAR;
    if (far >= reach || far < 1e-6) return false;
    const k = (reach - far) / far;
    line[i]! += dx * k;
    line[i + 1]! += dy * k;
    line[i + 2]! += dz * k;
    return true;
  }
}

/** Something a string lies against and never goes into. */
export interface Solid {
  /** Moved by this much from where it was posed, for the steps between two frames. */
  shift(x: number, y: number, z: number): void;
  /** The point at `i` of `line`, the `which`th from the hand, put outside it. Was it inside? */
  clear(line: Float64Array, i: number, which: number): boolean;
}

export class KidShape implements Solid {
  private readonly head = new StarMap(0);
  private readonly body = new StarMap(0.6);
  private readonly holding = new Rod(ARM_RADIUS, ARM_RADIUS);
  private readonly other = new Rod(ARM_RADIUS, ARM_RADIUS);
  private readonly tail: readonly Rod[] = Array.from({ length: 7 }, (_, i) => new Rod(tailRadius(i), tailRadius(i + 1)));
  private hair: Object3D | null = null;
  private readonly tailMiddle = new Vector3();
  private measured: CharacterModel | null = null;
  private look = 0;
  private wait = 0;
  private x = 0;
  private y = 0;
  private z = 0;

  /** As she is drawn this frame: `side` is the arm with the strings in its hand, `drop` how far down it the hand is. */
  pose(model: CharacterModel, side: 1 | -1, drop: number): void {
    this.wait -= 1;
    if (model !== this.measured || this.wait <= 0) {
      this.wait = LOOK_AGAIN;
      const look = lookOf(model.body, 17) + (model.wheelchair ? lookOf(model.wheelchair.chair.root, 5) : 0);
      if (model !== this.measured || look !== this.look) this.measure(model);
      this.measured = model;
      this.look = look;
    }
    model.root.updateWorldMatrix(true, true);
    this.head.side = side;
    this.head.pose(model.head);
    this.body.pose(model.body);
    armRod(this.holding, side > 0 ? model.rightArm : model.leftArm, drop);
    armRod(this.other, side > 0 ? model.leftArm : model.rightArm, drop);
    if (this.hair) {
      const links = this.hair.children;
      for (let i = 0; i < this.tail.length; i += 1) {
        this.tail[i]!.from.setFromMatrixPosition(links[i]!.matrixWorld);
        this.tail[i]!.to.setFromMatrixPosition(links[i + 1]!.matrixWorld);
      }
      this.tailMiddle.copy(this.tail[3]!.from);
    }
    this.shift(0, 0, 0);
  }

  private measure(model: CharacterModel): void {
    const chair = model.wheelchair?.chair.root;
    this.head.measure(model.head, [model.head], []);
    // The rim of her shirt is under her chin and stands out less than CLEAR: counted, it and her head pull a string two ways.
    const rim = model.body.getObjectByName('collar');
    this.body.measure(model.body, chair ? [model.body, chair] : [model.body], [model.head, model.leftArm, model.rightArm, model.leftLeg, model.rightLeg, ...(rim ? [rim] : [])]);
    const hair = model.root.getObjectByName('hair.ponytail');
    this.hair = hair && hair.children.length > this.tail.length ? hair : null;
  }

  shift(x: number, y: number, z: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.head.shift(x, y, z);
    this.body.shift(x, y, z);
  }

  clear(line: Float64Array, i: number, which: number): boolean {
    const { x, y, z } = this;
    let hit = this.other.clear(line, i, x, y, z);
    if (this.holding.clear(line, i, x, y, z)) hit = true;
    if (which > 1 && this.body.clear(line, i)) hit = true;
    if (this.hair) {
      const dx = line[i]! - x - this.tailMiddle.x;
      const dy = line[i + 1]! - y - this.tailMiddle.y;
      const dz = line[i + 2]! - z - this.tailMiddle.z;
      if (dx * dx + dy * dy + dz * dz < 1) for (const rod of this.tail) if (rod.clear(line, i, x, y, z)) hit = true;
    }
    return this.head.clear(line, i) || hit;
  }
}

function tailRadius(i: number): number {
  const t = i / 7;
  return TAIL_RADIUS[0] + (TAIL_RADIUS[1] - TAIL_RADIUS[0]) * t * t;
}

function armRod(rod: Rod, arm: Object3D, drop: number): void {
  rod.from.setFromMatrixPosition(arm.matrixWorld);
  rod.to.set(0, -drop, 0).applyMatrix4(arm.matrixWorld);
}

/** A number that is another when something is put on or taken off. */
function lookOf(node: Object3D, seed: number): number {
  let sum = seed;
  if (node instanceof Mesh) sum = (sum * 31 + node.geometry.id) % 1000003;
  // A hat pops in, growing: measured again as it does.
  sum = (sum * 31 + Math.round(node.scale.x * 20)) % 1000003;
  for (const child of node.children) if (child.visible) sum = lookOf(child, sum);
  return sum;
}
