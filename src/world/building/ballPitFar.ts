import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Mesh, type MeshToonMaterial, SRGBColorSpace } from 'three';
import { toonMaterial } from '../../art/style/materials';
import { PALETTE } from '../../core/palette';
import { NOT_IN_SHADOW_MAP } from '../../core/detail';
import { paintOnDemand } from '../../core/paintedTexture';
import { BALL_PIT_FLOOR_RADIUS, BALL_PIT_WALL_HEIGHT, BALL_PIT_DEPTH, ballPitInsideAt } from './ballPitSize';

/**
 * **The heap of balls from far off: one bumpy solid, with the balls painted on it.**
 *
 * Jim, 26 December 2026: *"balls in the ball pit from a certain distance can be
 * a single dome mesh with a colourful texture that suggests the balls, fading
 * as a crossfade as you get closer"*; and on 30 December *"one modelled solid
 * past the ability to see individual balls, and give it a ball-like texture"*.
 *
 * Every ball is painted from above where it lies in the heap, in its own
 * colour, and the dome lies just over the balls' tops. So it fades in and out
 * on top of them and each ball turns into its own picture. {@link BallPit}
 * says when, by how big one ball is on the screen.
 */

/** Rings and sectors of it: 972 triangles, a corner about every ball and a half. */
const RINGS = 14;
const SECTORS = 36;
/** How far out it reaches: where the wall's inside is as high as the lowest balls. */
const REACH = BALL_PIT_FLOOR_RADIUS - 0.45;
/** How far a ball lifts the dome round it, metres from its own edge. */
const DRAPE = 0.45;
/** How far over the balls' tops it lies, metres. */
const OVER = 0.08;
/** How much further up it goes over the middle of a ball than between two, metres: the bumps. */
const BUMP = 0.14;
const TEXTURE_SIZE = 512;
/** Round whoever stands in it, it dips: how far from their middle, and how deep there, metres. */
const DIP_REACH = 1.2;
const DIP = 0.75;

/** Somebody in the pit, in its frame: their middle, and how high their feet are. */
export interface InHeap {
  readonly x: number;
  readonly z: number;
  readonly feet: number;
}

export class FarHeap {
  readonly mesh: Mesh;
  private readonly map: CanvasTexture;
  private readonly material: MeshToonMaterial;
  /** Every ball's middle, three numbers a ball, in the pit's frame: the pit's own, read whenever it is laid or painted. */
  private readonly balls: Float32Array;
  private readonly radius: number;
  private readonly colours: readonly number[];
  /** How high each corner is with nobody in it. */
  private level = new Float32Array(0);
  private dipped = false;

  constructor(balls: Float32Array, radius: number, colours: readonly number[]) {
    this.balls = balls;
    this.radius = radius;
    this.colours = colours;
    const paint = (): HTMLCanvasElement => this.paint();
    this.map = paintOnDemand(new CanvasTexture(null as unknown as HTMLCanvasElement), paint);
    this.map.colorSpace = SRGBColorSpace;
    this.map.anisotropy = 4;
    this.map.needsUpdate = true;
    this.material = toonMaterial(0xffffff, { map: this.map, transparent: true });
    const geometry = new BufferGeometry();
    const corners = 1 + RINGS * SECTORS;
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners * 3), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(corners * 2), 2));
    const index: number[] = [];
    const at = (ring: number, sector: number): number => (ring === 0 ? 0 : 1 + (ring - 1) * SECTORS + (sector % SECTORS));
    for (let s = 0; s < SECTORS; s += 1) {
      index.push(0, at(1, s), at(1, s + 1));
      for (let r = 1; r < RINGS; r += 1) {
        index.push(at(r, s), at(r + 1, s), at(r + 1, s + 1), at(r, s), at(r + 1, s + 1), at(r, s + 1));
      }
    }
    geometry.setIndex(index);
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.name = 'balls-far';
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.mesh.userData[NOT_IN_SHADOW_MAP] = true;
    this.lay();
  }

  /** Shows it `share` of the way over the balls: 0 not at all, 1 in their place. */
  fade(share: number): void {
    this.mesh.visible = share > 0;
    this.material.opacity = share;
    // Alone, it is as solid as any other thing: outlined, and hiding what is behind it.
    this.material.depthWrite = share >= 1;
  }

  /** Lays it over the balls as they lie now, and has them painted again. */
  lay(): void {
    this.sortByPlace();
    const geometry = this.mesh.geometry;
    const position = geometry.getAttribute('position') as BufferAttribute;
    const uv = geometry.getAttribute('uv') as BufferAttribute;
    for (let v = 0; v < position.count; v += 1) {
      const ring = v === 0 ? 0 : 1 + Math.floor((v - 1) / SECTORS);
      // Clockwise from above going up in `s` would face down: hence the sine on x.
      const turn = v === 0 ? 0 : (((v - 1) % SECTORS) / SECTORS) * Math.PI * 2;
      const out = (ring / RINGS) * REACH;
      const x = Math.sin(turn) * out;
      const z = Math.cos(turn) * out;
      // Smoothed over its neighbours: a heap, not a row of steps.
      let y = 0;
      for (let k = 0; k < 6; k += 1) y += this.heightAt(x + Math.sin(k * (Math.PI / 3)) * DRAPE, z + Math.cos(k * (Math.PI / 3)) * DRAPE) / 6;
      position.setXYZ(v, x, y + BUMP * this.overBall(x, z), z);
      uv.setXY(v, x / (2 * REACH) + 0.5, 0.5 - z / (2 * REACH));
    }
    this.level = Float32Array.from({ length: position.count }, (_, v) => position.getY(v));
    this.dipped = false;
    position.needsUpdate = true;
    uv.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    this.map.needsUpdate = true;
  }

  /** Dips it round everybody in it, as the balls part round them, so a child in the pit is not up to her eyes in it from afar. */
  partFor(people: readonly InHeap[]): void {
    if (people.length === 0 && !this.dipped) return;
    this.dipped = people.length > 0;
    const position = this.mesh.geometry.getAttribute('position') as BufferAttribute;
    for (let v = 0; v < position.count; v += 1) {
      const level = this.level[v]!;
      let y = level;
      for (const { x, z, feet } of people) {
        const near = 1 - Math.hypot(position.getX(v) - x, position.getZ(v) - z) / DIP_REACH;
        if (near > 0) y = Math.min(y, Math.max(level - DIP * Math.min(1, near * 2), feet));
      }
      position.setY(v, y);
    }
    position.needsUpdate = true;
  }

  /** The balls by where they lie, in squares as wide as {@link heightAt} looks: it asks nine of them, not 1100 balls. */
  private readonly squares = new Map<number, number[]>();

  private sortByPlace(): void {
    this.squares.clear();
    for (let i = 0; i < this.balls.length; i += 3) {
      const square = this.squareOf(this.balls[i]!, this.balls[i + 2]!);
      const there = this.squares.get(square);
      if (there) there.push(i);
      else this.squares.set(square, [i]);
    }
  }

  private squareOf(x: number, z: number, dx = 0, dz = 0): number {
    const wide = this.radius + DRAPE;
    return (Math.floor(x / wide) + dx + 512) * 1024 + Math.floor(z / wide) + dz + 512;
  }

  private near(x: number, z: number, each: (top: number, away: number) => void): void {
    const balls = this.balls;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (const i of this.squares.get(this.squareOf(x, z, dx, dz)) ?? []) each(balls[i + 1]! + this.radius, Math.hypot(balls[i]! - x, balls[i + 2]! - z));
      }
    }
  }

  /** Over every ball near here, or the bowl where there is none. */
  private heightAt(x: number, z: number): number {
    let top = -BALL_PIT_DEPTH + (ballPitInsideAt(Math.hypot(x, z)) || 0);
    this.near(x, z, (y, away) => {
      // A ball on its way through the air is not the heap.
      if (y > top && y < BALL_PIT_WALL_HEIGHT + 2 && away < this.radius + DRAPE) top = y;
    });
    return top + OVER;
  }

  /** How nearly over the middle of the topmost ball here this is: 1 there, 0 at its edge. */
  private overBall(x: number, z: number): number {
    let top = -Infinity;
    let over = 0;
    this.near(x, z, (y, away) => {
      if (y <= top || y > BALL_PIT_WALL_HEIGHT + 2 || away >= this.radius) return;
      top = y;
      over = 1 - away / this.radius;
    });
    return over;
  }

  private paint(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TEXTURE_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('ballPitFar: no 2D canvas');
    const balls = this.balls;
    const scale = TEXTURE_SIZE / (2 * REACH);
    const r = this.radius * scale;
    const stamps = this.colours.map((colour) => stampOf(colour, r));
    // From the bottom up, so the ones on top are on top. The gaps between them
    // first: seen from the side the balls hide those, so they are a ball in shade.
    const order = Array.from({ length: balls.length / 3 }, (_, i) => i).sort((a, b) => balls[a * 3 + 1]! - balls[b * 3 + 1]!);
    for (const part of ['shade', 'ball'] as const) {
      for (const i of order) {
        const stamp = stamps[i % stamps.length]![part];
        ctx.drawImage(stamp, (balls[i * 3]! + REACH) * scale - stamp.width / 2, (balls[i * 3 + 2]! + REACH) * scale - stamp.height / 2);
      }
    }
    return canvas;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.map.dispose();
  }
}

/** A ball of this colour, `r` pixels in radius, as it looks from above: its rim turning away into shade, its top catching the light; and the shade about it. */
function stampOf(colour: number, r: number): { readonly ball: HTMLCanvasElement; readonly shade: HTMLCanvasElement } {
  const lit = new Color(colour);
  const ink = new Color(PALETTE.ink);
  const dots = (reach: number, rounds: readonly (readonly [size: number, colour: Color])[]): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.ceil(r * reach * 2) + 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('ballPitFar: no 2D canvas');
    for (const [size, tone] of rounds) {
      ctx.fillStyle = tone.getStyle();
      ctx.beginPath();
      ctx.arc(canvas.width / 2, canvas.height / 2, r * size, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  };
  return {
    ball: dots(1, [
      [1, lit.clone().lerp(ink, 0.92)],
      [0.85, lit.clone().lerp(ink, 0.25)],
      [0.7, lit],
      [0.3, lit.clone().lerp(new Color(0xffffff), 0.15)],
    ]),
    shade: dots(1.2, [[1.2, lit.clone().lerp(ink, 0.45)]]),
  };
}
