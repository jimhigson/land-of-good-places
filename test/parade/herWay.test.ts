import { describe, expect, it } from 'vitest';
import { HerWay, LOOK_AHEAD_SECONDS, type WayPoint } from '../../src/entities/parade/herWay.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';

/**
 * **Where she is about to walk**, as her line reads it (`herWay.ts`): how far
 * along her way and how far off it a pet is, which side, and where a spot
 * beside her way is. Every pet's choice to get out of her way is made from
 * these answers (`ParadeMember.giveWay`), so a sign slip here sends a pet the
 * wrong way across her path: each answer is asked of a way laid out by hand.
 */
const at = (): WayPoint => ({ along: 0, off: 0, side: 0 });

describe('HerWay', () => {
  it('straight on: along, off and side of points ahead, beside and behind her', () => {
    const way = new HerWay();
    way.setStraight(10, 20, 0, 3, 3); // walking +z from (10, 20) at 3 m/s
    expect(way.moving).toBe(true);
    expect(way.length).toBeCloseTo(Math.max(2.5, 3 * LOOK_AHEAD_SECONDS), 6);
    const ahead = way.project(10.4, 21.5, at());
    expect(ahead.along).toBeCloseTo(1.5, 6);
    expect(ahead.off).toBeCloseTo(0.4, 6);
    const other = way.project(9.6, 21.5, at());
    expect(other.off).toBeCloseTo(0.4, 6);
    expect(other.side).toBe(-ahead.side);
    // Behind her middle: along is negative, measured from her feet.
    const behind = way.project(10, 18.8, at());
    expect(behind.along).toBeCloseTo(-1.2, 6);
  });

  it('beside() lands a spot `across` off her way, on the side asked, as project() reads it', () => {
    const way = new HerWay();
    way.setStraight(0, 0, 1, 1, 7.4);
    for (const side of [1, -1]) {
      const spot = { x: 0, z: 0 };
      way.beside(2, 1.3, side, spot);
      const read = way.project(spot.x, spot.z, at());
      expect(read.along).toBeCloseTo(2, 6);
      expect(read.off).toBeCloseTo(1.3, 6);
      expect(read.side).toBe(side);
    }
  });

  it('a tap route with a corner: a point past the corner is along the second leg, not off the first', () => {
    const way = new HerWay();
    // From (0, 0) 2 m along +x, then 3 m along +z.
    way.setRoute([0, 0, 2, 0, 2, 3], 3, 7.4);
    expect(way.length).toBeCloseTo(5, 6);
    const p = way.project(2.3, 2, at());
    expect(p.along).toBeCloseTo(4, 6);
    expect(p.off).toBeCloseTo(0.3, 6);
    const spot = { x: 0, z: 0 };
    way.beside(4, 1, p.side, spot);
    expect(spot.x).toBeCloseTo(3, 6);
    expect(spot.z).toBeCloseTo(2, 6);
  });

  it('nothing asked of her is no way at all; her lane is her body, a pet and the slack', () => {
    const way = new HerWay();
    way.setStraight(0, 0, 0, 0, 0);
    expect(way.moving).toBe(false);
    way.setRoute([1, 1], 1, 5);
    expect(way.moving).toBe(false);
    expect(HerWay.lane(0.3)).toBeGreaterThan(PLAYER_RADIUS + 0.3);
    expect(HerWay.reachFor(100)).toBeLessThanOrEqual(7);
    expect(HerWay.reachFor(0)).toBeGreaterThanOrEqual(2.5);
  });
});
