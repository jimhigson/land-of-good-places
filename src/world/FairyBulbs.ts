import { Color, Group, Matrix4, Quaternion, Vector3, type BufferGeometry, type MeshToonMaterial } from 'three';
import { GLOW, toonMaterial } from '../art/style/materials';
import { bulb } from '../core/detail';
import { clamp01 } from '../core/mathUtils';
import { PALETTE } from '../core/palette';
import { TiledInstances } from '../core/tiledInstances';
import type { FrameContext } from '../core/types';
import { BulbGlow } from './bulbGlow';
import { tiltToSphere } from './terrain';

/** Some bulbs hung in the park: on one string or many, in the order they hang. */
export interface BulbRun {
  readonly points: readonly Vector3[];
  /** Against a bulb of the strings on the poles; its flare with it. */
  readonly size?: number;
  /** What it does for the things near it (`BulbLight.ts`): nothing, if left out. */
  readonly lights?: 'colour' | 'colour and shadows';
}

/** Metres, a bulb's radius. It is a little taller than it is wide, so it reads as a bead. */
const RADIUS = 0.145;
const TALL = 1.25;

const COLOURS = [PALETTE.fairyWarm, PALETTE.fairyPink, PALETTE.fairyMint, PALETTE.fairyBlue].map((hex) => new Color(hex));

/**
 * **Every fairy bulb in the park, and its flare**: the one owner, whoever hung
 * it: on the poles (`FairyLights.ts`), from tree to tree and round the trees
 * (`TreeLights.ts`), and on the arcade (`arcade/lights.ts`).
 *
 * All of them are one mesh, and their flares another: two draws however many
 * strings there are, of which `itemCull.ts` leaves out what is off the screen.
 * Nothing is written for them from one frame to the next. They twinkle in the
 * flare's own shader, and dim by day by their one material's colour.
 */
export class FairyBulbs {
  readonly group = new Group();
  readonly bulbs: TiledInstances;
  readonly runs: readonly BulbRun[];
  private readonly material: MeshToonMaterial;
  private readonly geometry: BufferGeometry;
  private readonly glow: BulbGlow;

  constructor(runs: readonly BulbRun[]) {
    this.runs = runs;
    this.group.name = 'fairy-bulbs';
    const matrices: Matrix4[] = [];
    const colors: Color[] = [];
    const turn = new Quaternion();
    const scale = new Vector3();
    for (const { points, size = 1 } of runs) {
      points.forEach((at, i) => {
        tiltToSphere(at.x, at.y, at.z, turn);
        matrices.push(new Matrix4().compose(at, turn, scale.set(size, size * TALL, size)));
        colors.push(COLOURS[i % COLOURS.length]!);
      });
    }
    // Glowing and opaque: see-through ones were ghostly grey discs by day.
    this.material = toonMaterial(0xffffff, { glow: GLOW });
    this.geometry = bulb(RADIUS);
    this.bulbs = new TiledInstances({ name: 'fairy-bulbs', geometry: this.geometry, material: this.material, matrices, colors });
    this.glow = new BulbGlow('fairy-bulb-glow', this.bulbs.tiles[0]!, { twinkles: true });
    this.group.add(this.bulbs.group, this.glow.mesh);
  }

  /** `night` is the park's lights' own factor: 0 off, 1 fully lit. */
  update(night: number, { elapsed }: FrameContext): void {
    const lit = clamp01(night);
    // Dull beads by day, bright once the sun goes down.
    this.material.color.setScalar(0.42 + lit * 0.58);
    this.glow.update(lit, elapsed);
  }

  dispose(): void {
    this.glow.dispose();
    this.material.dispose();
    this.geometry.dispose();
    for (const tile of this.bulbs.tiles) tile.dispose();
  }
}
