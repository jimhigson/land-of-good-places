import { Color, DynamicDrawUsage, Group, InstancedBufferAttribute, Matrix4, Sphere, Vector3 } from 'three';
import { clamp01, Rng, TAU } from '../core/mathUtils';
import { PALETTE } from '../core/palette';
import type { TiledInstances } from '../core/tiledInstances';
import type { FrameContext, GameSystem } from '../core/types';
import { BulbGlow } from './bulbGlow';
import { distanceToPath, pathCentreline } from './pathGraph';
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
/** Metres between two such bushes, so that they are met one at a time. */
const APART = 12;
/** How far from the paving a bush may be. */
const BY_A_PATH = 6;
/** The stretch of path a bush is for: how near it she passes when she sees its flies. */
const SEEN_FROM = 14;

/** Metres clear of the leaves: the least, and how much further some go. */
const CLEAR = 0.25;
const FURTHER = 0.3;
/** How far up the ball round the bush they go, in radians: over its top half, where a camera looking down never loses one behind it. */
const RISE = 0.92;
const RISE_SWING = 0.27;
/** Metres a second. */
const SPEED = 0.6;
const DIM = 0.5;
/** Metres above a fly's highest that a bulb must hang: the strings' own flares would hide them. */
const UNDER_BULBS = 0.8;
/** Within this of a bulb a knot is mostly green: gold flies among gold bulbs are lost. */
const BY_THE_STRINGS = 6;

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
  readonly stagger: number;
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

    for (const { center: at, radius, byStrings } of bushesByPaths(scenery, strings)) {
      const breath = rng.range(1.3, 1.9);
      const greens = byStrings ? 3 : 1;
      const up = upAt(at.x, at.y, at.z);
      const across = new Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize();
      const along = new Vector3().crossVectors(up, across);
      for (let i = 0; i < PER_KNOT; i += 1) {
        const orbit = radius + CLEAR + rng.range(0, FURTHER);
        this.flies.push({
          at, across, along, up, orbit,
          turn: ((i % 2 === 0 ? 1 : -1) * SPEED * rng.range(0.7, 1.2)) / (orbit * Math.cos(RISE)),
          phase: ((i + rng.range(0, 0.6)) / PER_KNOT) * TAU,
          // One pace for the whole knot, each a fifth of a breath after the last: they never dim together.
          breath,
          stagger: ((i * 2) / PER_KNOT) * TAU,
          colour: new Color(i < greens ? PALETTE.fairyMint : PALETTE.fairyWarm),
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
      const { at, across, along, up, orbit, turn, phase, breath, stagger, colour } = this.flies[i]!;
      const round = phase + turn * elapsed;
      const rise = RISE + RISE_SWING * Math.sin(elapsed * 0.53 * breath + phase * 3);
      const a = Math.cos(round) * Math.cos(rise) * orbit;
      const b = Math.sin(round) * Math.cos(rise) * orbit;
      const c = Math.sin(rise) * orbit;
      places[i * 16 + 12] = at.x + across.x * a + along.x * b + up.x * c;
      places[i * 16 + 13] = at.y + across.y * a + along.y * b + up.y * c;
      places[i * 16 + 14] = at.z + across.z * a + along.z * b + up.z * c;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * breath + stagger);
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

interface Home {
  readonly center: Vector3;
  readonly radius: number;
  readonly byStrings: boolean;
}

/**
 * The bushes that between them are passed from the most of the paths: each in
 * turn is the one seen from the longest stretch that none before it is. None
 * whose flies would go through the leaves of another bush or a tree, or up among
 * the bulbs of a string.
 */
function bushesByPaths(scenery: Scenery, strings: readonly TiledInstances[]): Home[] {
  const leaves = scenery.bushes.map((_, i) => scenery.bushBounds(i, new Sphere()));
  const bushes = [...leaves];
  for (const { footX, footZ, centreY, radius } of scenery.foliageOccluders) leaves.push(new Sphere(new Vector3(footX, centreY, footZ), radius));
  const bulbs = strings.flatMap((string) => Array.from({ length: string.count }, (_, i) => new Vector3().setFromMatrixPosition(string.getMatrixAt(i, new Matrix4()))));

  const flown = new Sphere();
  const homes = bushes.filter((bush) => {
    if (distanceToPath(bush.center.x, bush.center.z) > BY_A_PATH) return false;
    // The ball that holds everywhere they go: a cap over the bush.
    const orbit = bush.radius + CLEAR + FURTHER;
    const low = RISE - RISE_SWING;
    upAt(bush.center.x, bush.center.y, bush.center.z, flown.center).multiplyScalar(orbit * Math.sin(low)).add(bush.center);
    flown.radius = orbit * Math.cos(low);
    return !leaves.some((other) => other !== bush && other.intersectsSphere(flown) && other.center.distanceTo(bush.center) > 0.01)
      && !bulbs.some((bulb) => bulb.distanceTo(flown.center) < flown.radius + UNDER_BULBS);
  });

  const paths = pathCentreline().map((at) => ({ at, seen: false }));
  const chosen: Home[] = [];
  while (chosen.length < KNOTS) {
    let best: Sphere | undefined;
    let most = 0;
    for (const home of homes) {
      if (chosen.some(({ center }) => center.distanceTo(home.center) < APART)) continue;
      let gained = 0;
      for (const { at, seen } of paths) if (!seen && Math.hypot(at.x - home.center.x, at.z - home.center.z) < SEEN_FROM) gained += 1;
      if (gained > most) { most = gained; best = home; }
    }
    if (!best) break;
    const { center, radius } = best;
    for (const path of paths) path.seen ||= Math.hypot(path.at.x - center.x, path.at.z - center.z) < SEEN_FROM;
    chosen.push({ center, radius, byStrings: bulbs.some((bulb) => bulb.distanceTo(center) < BY_THE_STRINGS) });
  }
  return chosen;
}
