import { describe, expect, it } from 'vitest';
import { PoolWaves, roundPool } from '../../src/world/parkWater/waves';

const SECOND = 60;
const run = (waves: PoolWaves, seconds: number): void => {
  for (let i = 0; i < seconds * SECOND; i += 1) waves.update(1 / SECOND);
};
/** How far the picture is from level at a spot, 0 to 1. */
const slopeAt = (waves: PoolWaves, x: number, z: number): number => {
  const { data, width } = waves.texture.image;
  const at = (Math.floor(((z + 4) / 8) * width) * width + Math.floor(((x + 4) / 8) * width)) * 4;
  return Math.hypot(data![at]! - 128, data![at + 1]! - 128) / 128;
};

describe('a pool’s ripples', () => {
  it('spread out from where she jumps in', () => {
    const waves = new PoolWaves(roundPool(4, 0.6));
    waves.push(2.5, 0, 0.42, 0.2);
    let there = 0;
    run(waves, 0.25);
    expect(slopeAt(waves, -2.5, 0)).toBe(0);
    for (let i = 0; i < 4 * SECOND; i += 1) {
      waves.update(1 / SECOND);
      there = Math.max(there, slopeAt(waves, -2.5, 0));
    }
    expect(there).toBeGreaterThan(0.01);
  });

  it('come back off the wall, for no water is lost at it', () => {
    const waves = new PoolWaves(roundPool(4, 0.6));
    waves.push(2, 1, 0.42, 0.2);
    const { sum } = waves.measure();
    run(waves, 3);
    expect(Math.abs(waves.measure().sum - sum)).toBeLessThan(0.01);
  });

  it('die away until nothing is worked out at all', () => {
    const waves = new PoolWaves(roundPool(4, 0.6));
    waves.push(2, 1, 0.42, 0.2);
    run(waves, 2);
    expect(waves.measure().most).toBeLessThan(0.02);
    run(waves, 18);
    expect(waves.still).toBe(true);
    expect(waves.measure().most).toBe(0);
  });

  it('never blow up, however much is thrown in', () => {
    const waves = new PoolWaves(roundPool(4, 0.6));
    for (let i = 0; i < 10 * SECOND; i += 1) {
      waves.push(Math.cos(i) * 3, Math.sin(i) * 3, 0.2, 0.05);
      waves.update(1 / 20);
    }
    expect(waves.measure().most).toBeLessThan(2);
  });
});
