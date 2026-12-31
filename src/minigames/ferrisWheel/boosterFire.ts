import { Color, Vector3 } from 'three';
import { buildSparkMesh, type Spark, type Sparks } from '../../art/effects/flyingSparks';
import { Rng } from '../../core/mathUtils';
import { BOOSTERS, type CarKind } from './carPlan';

/**
 * **The fire a car flies on**: puffs thrown down out of every booster, from white
 * and yellow through orange to a little smoke, and bright sparks among them (Jim,
 * 28 Dec 2026: *"Make the fire particle effects instead"*). The park's own flying
 * sparks (`art/effects/flyingSparks.ts`), in her car's level frame.
 *
 * As the car climbs, what it has thrown out is left behind. As it comes down the
 * fire goes ahead of it and never back up past her windows.
 *
 * And the fire under every jet pack in the park, small (Jim, 30 Dec 2026: *"make
 * the jet pack use the same flame effects as the ferris wheel cars"*).
 */

/** Every puff comes again after this long, seconds: the oldest smoke is gone by then. */
export const PERIOD = 1.4;
/** How much of what is behind it the fire hides. */
export const COVER = 0.85;
/** What there is to each car's fire. */
const FLAMES = 230;
const PUFFS = 110;
const SMOKE = 70;
const SPARKS = 50;

/** `share`: how much there is of it, for a car seen from further off. */
export function createBoosterFire(kind: CarKind, share = 1): Sparks {
  return buildSparkMesh(boosterSparks(BOOSTERS[kind], share), 'booster-fire', { period: PERIOD, cover: COVER });
}

/** Where fire comes out: the bearings of its mouths about the middle, how far out they are, how high, and their size (1 is a car's rocket). */
export interface Mouths {
  readonly bearings: readonly number[];
  readonly out: number;
  readonly lip: number;
  readonly size: number;
}

/** What is thrown out of `mouths`. */
export function boosterSparks({ bearings, out, lip, size }: Mouths, share: number): Spark[] {
  const rng = new Rng(0xf12e);
  const [flame, ember, smoke] = [new Color(0xff9426), new Color(0xe8491c), new Color(0xb9aeb4)];
  const sparks: Spark[] = [];
  const add = (many: number, wide: number, spread: number, fast: readonly [number, number], life: readonly [number, number], drag: number, tail: number, colours: readonly [Color, Color]): void => {
    for (let i = 0; i < many * share; i += 1) {
      const bearing = bearings[i % bearings.length]!;
      const wander = (most: number): number => rng.range(-most, most) * size;
      const outward = rng.range(0, 1.2) * size;
      sparks.push({
        origin: new Vector3(Math.sin(bearing) * out + wander(0.13), lip + 0.1 * size, Math.cos(bearing) * out + wander(0.13)),
        velocity: new Vector3(Math.sin(bearing) * outward + wander(spread), -rng.range(...fast) * Math.sqrt(size), Math.cos(bearing) * outward + wander(spread)),
        birth: rng.range(0, PERIOD),
        life: rng.range(...life),
        drag,
        gravity: 0,
        colour: colours[0],
        second: colours[1],
        width: wide * size * rng.range(0.75, 1.15),
        tail,
        twinkle: rng.unit(),
      });
    }
  };
  // Behind to in front: smoke, the puffs the fire breaks up into, the tongues of it, and sparks.
  add(SMOKE, 0.5, 0.9, [5, 8], [0.9, PERIOD], 2.2, 0, [smoke, smoke]);
  add(PUFFS, 0.36, 0.8, [6, 9], [0.35, 0.65], 1.6, 0, [flame, ember]);
  add(FLAMES, 0.34, 0.45, [7, 10], [0.22, 0.42], 1.2, 0.1, [flame, ember]);
  add(SPARKS, 0.06, 2.2, [9, 15], [0.4, 0.8], 0.8, 0.06, [flame, ember]);
  return sparks;
}
