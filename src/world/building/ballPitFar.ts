import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, type MeshToonMaterial, SRGBColorSpace } from 'three';
import { toonMaterial } from '../../art/style/materials';
import { hexToCss, PALETTE } from '../../core/palette';
import { NOT_IN_SHADOW_MAP } from '../../core/detail';
import { paintOnDemand } from '../../core/paintedTexture';
import { BALL_PIT_FLOOR_RADIUS, BALL_PIT_WALL_HEIGHT, BALL_PIT_DEPTH, ballPitInsideAt } from './ballPitSize';

/**
 * **The heap of balls from far off: one dome, with the balls painted on it.**
 *
 * Jim, 26 December 2026: *"balls in the ball pit from a certain distance can be
 * a single dome mesh with a colourful texture that suggests the balls, fading
 * as a crossfade as you get closer"*.
 *
 * Every ball is painted from above where it lies in the heap, in its own
 * colour, and the dome lies just over the balls' tops. So it fades in and out
 * on top of them and each ball turns into its own picture. {@link BallPit}
 * says when, by how big one ball is on the screen.
 */

/** Rings and sectors of the dome: 432 triangles. */
const RINGS = 9;
const SECTORS = 24;
/** How far out it reaches: where the wall's inside is as high as the lowest balls. */
const REACH = BALL_PIT_FLOOR_RADIUS - 0.45;
/** How far a ball lifts the dome round it, metres from its own edge. */
const DRAPE = 0.45;
/** How far over the balls' tops it lies, metres. */
const OVER = 0.08;
const TEXTURE_SIZE = 512;

export class FarHeap {
  readonly mesh: Mesh;
  private readonly map: CanvasTexture;
  private readonly material: MeshToonMaterial;
  /** Every ball's middle, three numbers a ball, in the pit's frame: the pit's own, read whenever it is laid or painted. */
  private readonly balls: Float32Array;
  private readonly radius: number;
  private readonly colours: readonly number[];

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
      position.setXYZ(v, x, y, z);
      uv.setXY(v, x / (2 * REACH) + 0.5, 0.5 - z / (2 * REACH));
    }
    position.needsUpdate = true;
    uv.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    this.map.needsUpdate = true;
  }

  /** Over every ball near here, or the bowl where there is none. */
  private heightAt(x: number, z: number): number {
    const balls = this.balls;
    const reach = this.radius + DRAPE;
    let top = -BALL_PIT_DEPTH + (ballPitInsideAt(Math.hypot(x, z)) || 0);
    // A ball on its way through the air is not the heap.
    const most = BALL_PIT_WALL_HEIGHT + 2;
    for (let i = 0; i < balls.length; i += 3) {
      const dx = balls[i]! - x, dz = balls[i + 2]! - z;
      const y = balls[i + 1]! + this.radius;
      if (y > top && y < most && dx * dx + dz * dz < reach * reach) top = y;
    }
    return top + OVER;
  }

  private paint(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TEXTURE_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('ballPitFar: no 2D canvas');
    const balls = this.balls;
    const scale = TEXTURE_SIZE / (2 * REACH);
    const r = this.radius * scale;
    const dot = (x: number, y: number, size: number, colour: string): void => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    };
    // From the bottom up, so the ones on top are on top.
    const order = Array.from({ length: balls.length / 3 }, (_, i) => i).sort((a, b) => balls[a * 3 + 1]! - balls[b * 3 + 1]!);
    // Seen from the side the balls hide the gaps between them: filled here with their own colours.
    for (const i of order) dot((balls[i * 3]! + REACH) * scale, (balls[i * 3 + 2]! + REACH) * scale, r * 1.5, hexToCss(this.colours[i % this.colours.length]!));
    for (const i of order) {
      const x = (balls[i * 3]! + REACH) * scale;
      const y = (balls[i * 3 + 2]! + REACH) * scale;
      dot(x, y, r, hexToCss(PALETTE.ink));
      dot(x, y, r * 0.86, hexToCss(this.colours[i % this.colours.length]!));
    }
    return canvas;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.map.dispose();
  }
}
