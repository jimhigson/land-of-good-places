import { Color, DynamicDrawUsage, Group, InstancedBufferAttribute, Matrix4, Sphere, Vector3 } from 'three';
import { clamp01, Rng, TAU } from '../core/mathUtils';
import { PALETTE } from '../core/palette';
import type { TiledInstances } from '../core/tiledInstances';
import type { FrameContext, GameSystem } from '../core/types';
import { BulbGlow } from './bulbGlow';
import { distanceToPath } from './pathGraph';
import type { Scenery } from './Scenery';
import { upAt } from './terrain';

/**
 * Fireflies: a few going round the bushes after dark. Jim, 26 Dec 2026: *"put a
 * small number of fireflies in the game, flying around the bushes at night"*.
 *
 * - **Each knot has a bush**, one that is drawn, by a path, where she will see
 *   it. They go round it and just over it, outside its leaves.
 * - **They never go out.** Each breathes between {@link DIM} and full. Real ones
 *   do blink off, and it looks unsettling: something moving in the dark.
 * - **They are gone by morning**, and light nothing: a spark, not a lantern.
 *
 * One draw call, the strings' flare in small (`bulbGlow.ts`), and nothing
 * allocated once built: where a fly is, is a sum of sines of `elapsed`.
 */

/** Bushes with fireflies, at most, and how many go round each. */
const KNOTS = 16;
const PER_KNOT = 5;
/** Metres between two such bushes, so that they are met one at a time along the paths. */
const APART = 9;
/** How far from the paving a bush may be. */
const BY_A_PATH = 8;
/** And how far from a string of lights: gold flies among gold bulbs are lost. */
const OFF_THE_STRINGS = 5;
/** The widest clump a knot goes round, in metres from its middle. */
const WIDEST = 3.4;

/** Metres clear of the leaves: the least, and how much further some go. */
const CLEAR = 0.3;
const FURTHER = 0.45;
/** Metres a second. */
const SPEED = 0.75;
const DIM = 0.5;

/** Warm gold with the odd green one. */
const FLY_COLOURS = [PALETTE.fairyWarm, PALETTE.fairyWarm, PALETTE.fairyWarm, PALETTE.fairyMint];

interface Fly {
  /** The middle of its bush. */
  readonly at: Vector3;
  /** Two directions across the bush, and the ground's own up there. */
  readonly across: Vector3;
  readonly along: Vector3;
  readonly up: Vector3;
  /** Its distance from the middle, always outside the leaves. */
  readonly orbit: number;
  /** Radians a second; half go the other way. */
  readonly turn: number;
  readonly phase: number;
  readonly breath: number;
  readonly colour: Color;
}

export class Fireflies implements GameSystem {
  readonly name = 'fireflies';
  readonly group = new Group();

  /** 0 = off (daytime), 1 = fully out. Set by World from DayNight. */
  nightFactor = 0;

  private readonly flies: Fly[] = [];
  private readonly places: InstancedBufferAttribute;
  private readonly colours: InstancedBufferAttribute;
  private readonly glow: BulbGlow;

  constructor(scenery: Scenery, strings: readonly TiledInstances[]) {
    this.group.name = 'fireflies';
    const rng = new Rng(0xf1efa1);

    for (const bush of bushesByPaths(scenery, strings)) {
      const { center: at, radius } = bush;
      const up = upAt(at.x, at.y, at.z);
      const across = new Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize();
      const along = new Vector3().crossVectors(up, across);
      for (let i = 0; i < PER_KNOT; i += 1) {
        const orbit = radius + CLEAR + rng.range(0, FURTHER);
        this.flies.push({
          at, across, along, up, orbit,
          turn: ((i % 2 === 0 ? 1 : -1) * SPEED * rng.range(0.7, 1.2)) / orbit,
          phase: ((i + rng.range(0, 0.6)) / PER_KNOT) * TAU,
          breath: rng.range(1.3, 2.2),
          colour: new Color(rng.pick(FLY_COLOURS)),
        });
      }
    }

    const count = this.flies.length;
    this.places = new InstancedBufferAttribute(new Float32Array(count * 16), 16);
    this.colours = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
    this.places.setUsage(DynamicDrawUsage);
    this.colours.setUsage(DynamicDrawUsage);
    // Upright and full size: only where it is changes.
    for (let i = 0; i < count; i += 1) for (const d of [0, 5, 10, 15]) this.places.array[i * 16 + d] = 1;
    this.fly(0);
    this.glow = new BulbGlow('firefly-sparks', { instanceMatrix: this.places, instanceColor: this.colours, count }, { reach: 0.85, middle: 0.13, front: 0, up: 0, strength: 1 });
    // All over the park: some are always in view.
    this.glow.mesh.frustumCulled = false;
    this.group.add(this.glow.mesh);
    this.group.visible = false;
  }

  update({ elapsed }: FrameContext): void {
    const lit = clamp01(this.nightFactor);
    this.group.visible = lit > 0.02 && this.flies.length > 0;
    if (!this.group.visible) return;
    this.glow.update(lit);
    this.fly(elapsed);
    this.places.needsUpdate = true;
    this.colours.needsUpdate = true;
  }

  private fly(elapsed: number): void {
    const places = this.places.array;
    const colours = this.colours.array;
    for (let i = 0; i < this.flies.length; i += 1) {
      const { at, across, along, up, orbit, turn, phase, breath, colour } = this.flies[i]!;
      const round = phase + turn * elapsed;
      // Between a little over the bush's middle and nearly its top, on the ball round it:
      // so never in the leaves, and never near the ground.
      const rise = 0.62 + 0.4 * Math.sin(elapsed * 0.53 * breath + phase * 3);
      const a = Math.cos(round) * Math.cos(rise) * orbit;
      const b = Math.sin(round) * Math.cos(rise) * orbit;
      const c = Math.sin(rise) * orbit;
      places[i * 16 + 12] = at.x + across.x * a + along.x * b + up.x * c;
      places[i * 16 + 13] = at.y + across.y * a + along.y * b + up.y * c;
      places[i * 16 + 14] = at.z + across.z * a + along.z * b + up.z * c;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * breath + phase);
      const bright = DIM + (1 - DIM) * pulse * pulse;
      colours[i * 3] = colour.r * bright;
      colours[i * 3 + 1] = colour.g * bright;
      colours[i * 3 + 2] = colour.b * bright;
    }
  }

  dispose(): void {
    this.glow.dispose();
  }
}

/**
 * The balls round the bushes nearest the paving, {@link APART} from one another.
 * Bushes that touch are one bush here; and each stands clear of every other
 * thing with leaves, so a fly round one is never in the leaves of another.
 */
function bushesByPaths(scenery: Scenery, strings: readonly TiledInstances[]): Sphere[] {
  const bushes = scenery.bushes.map((_, i) => scenery.bushBounds(i, new Sphere()));
  const trees = scenery.foliageOccluders;
  const bulbs = strings.flatMap((string) => Array.from({ length: string.count }, (_, i) => new Vector3().setFromMatrixPosition(string.getMatrixAt(i, new Matrix4()))));
  const room = CLEAR + FURTHER;
  const near = scenery.bushes
    .map(({ x, z }, i) => ({ i, off: distanceToPath(x, z) }))
    .filter(({ off }) => off < BY_A_PATH)
    .sort((a, b) => a.off - b.off || a.i - b.i);
  const chosen: Sphere[] = [];
  for (const { i } of near) {
    if (chosen.length === KNOTS) break;
    const clump = bushes[i]!.clone();
    for (let grown = true; grown && clump.radius <= WIDEST;) {
      grown = false;
      for (const bush of bushes) {
        // Not one already inside it, and none it would not come near.
        const apart = clump.center.distanceTo(bush.center);
        if (apart + bush.radius <= clump.radius + 1e-3 || apart > clump.radius + bush.radius + room) continue;
        clump.union(bush);
        grown = true;
      }
    }
    if (clump.radius > WIDEST) continue;
    if (chosen.some((other) => other.center.distanceTo(clump.center) < APART)) continue;
    if (bulbs.some((bulb) => bulb.distanceTo(clump.center) < clump.radius + OFF_THE_STRINGS)) continue;
    if (trees.some(({ footX, footZ, centreY, radius }) => Math.hypot(footX - clump.center.x, centreY - clump.center.y, footZ - clump.center.z) < clump.radius + radius + room)) continue;
    chosen.push(clump);
  }
  return chosen;
}
