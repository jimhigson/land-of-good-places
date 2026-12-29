import { describe, expect, it } from 'vitest';
import { bulkOf } from '../src/art/models/balloons';
import { BalloonBunch, SAIL, TetheredBalloon, type BunchAir } from '../src/entities/balloonBunch';
import { BREEZE, BREEZE_WAY, gustAt, windAt, type Wind } from '../src/world/wind';
import { Vector3 } from 'three';

/**
 * The park's wind, and a bunch of balloons out in it. Jim, 29 December 2026:
 * *"balloons should sway in a variable wind which varies but never goes to zero
 * with stochastic gusts"*.
 */

/** An hour, ten times a second. */
const HOUR = Array.from({ length: 36000 }, (_, i) => i / 10);
const at = (seconds: number, x = 0, z = 0): Wind => windAt(x, z, seconds, { x: 0, z: 0 });
const speed = (wind: Wind): number => Math.hypot(wind.x, wind.z);

describe('the wind', () => {
  it('always blows a little, and never hard', () => {
    const speeds = HOUR.map((t) => speed(at(t)));
    expect(Math.min(...speeds), 'metres a second at the least').toBeGreaterThan(0.4);
    expect(Math.max(...speeds), 'at the most').toBeLessThan(6);
    const mean = speeds.reduce((sum, v) => sum + v, 0) / speeds.length;
    expect(mean).toBeGreaterThan(BREEZE * 0.8);
    expect(mean).toBeLessThan(BREEZE * 1.6);
  });

  it('is never the same for long: the breeze itself comes and goes', () => {
    const breeze = HOUR.filter((t) => speed(gustAt(0, 0, t, { x: 0, z: 0 })) === 0).map((t) => speed(at(t)));
    expect(breeze.length).toBeGreaterThan(1000);
    expect(Math.max(...breeze) / Math.min(...breeze)).toBeGreaterThan(2);
  });

  it('gusts at no regular time, and no two alike', () => {
    const peaks: { t: number; strong: number }[] = [];
    const gust = HOUR.map((t) => speed(gustAt(0, 0, t, { x: 0, z: 0 })));
    for (let i = 1; i < gust.length - 1; i += 1) if (gust[i]! > 0.4 && gust[i]! >= gust[i - 1]! && gust[i]! > gust[i + 1]!) peaks.push({ t: HOUR[i]!, strong: gust[i]! });
    const between = peaks.slice(1).map((peak, i) => peak.t - peaks[i]!.t);
    const mean = between.reduce((sum, v) => sum + v, 0) / between.length;
    const spread = Math.sqrt(between.reduce((sum, v) => sum + (v - mean) ** 2, 0) / between.length);
    expect(peaks.length).toBeGreaterThan(200);
    expect(spread / mean, 'how uneven the times between them are').toBeGreaterThan(0.45);
    expect(Math.max(...between), 'the longest lull, seconds').toBeGreaterThan(20);
    const strengths = peaks.map(({ strong }) => strong).sort((a, b) => a - b);
    expect(strengths.at(-20)! / strengths[20]!, 'a strong one against a weak one').toBeGreaterThan(2.5);
  });

  it('changes smoothly, and is the same for the same place and moment', () => {
    let jump = 0;
    for (let t = 0; t < 600; t += 1 / 60) {
      const [a, b] = [at(t), at(t + 1 / 60)];
      jump = Math.max(jump, Math.hypot(a.x - b.x, a.z - b.z));
    }
    expect(jump, 'most in a sixtieth of a second, metres a second').toBeLessThan(0.2);
    expect(at(1234.5, 12, -40)).toEqual(at(1234.5, 12, -40));
    // It comes to what is upwind first.
    const later = at(100 + 3, BREEZE_WAY.x * 27, BREEZE_WAY.z * 27);
    expect(later.x).toBeCloseTo(at(100).x, 6);
    expect(later.z).toBeCloseTo(at(100).z, 6);
  });
});

/** Degrees off upright of each of `count` balloons in a still hand, ten times a second for `seconds`. */
function leans(count: number, seconds: number, eddies = 1): number[][] {
  const hand = new Vector3(0, 1, 0); // flat-ok: a hand on its own, with no ground
  const air: BunchAir = { hand, up: new Vector3(0, 1, 0), wind: new Vector3(), eddies, head: hand, headTop: hand, headRadius: 0, her: null, facing: 0 }; // flat-ok: the same
  const bunch = new BalloonBunch();
  for (let i = 0; i < count; i += 1) bunch.balloons.push(new TetheredBalloon({ ...bulkOf('snake'), string: 2.6 + i * 0.05 }, i * 1.7));
  const out: number[][] = bunch.balloons.map(() => []);
  for (let frame = 0; frame < seconds * 60; frame += 1) {
    const wind = at(frame / 60);
    air.wind.set(wind.x * SAIL, 0, wind.z * SAIL);
    bunch.update(1 / 60, air, () => 9);
    if (frame % 6 !== 0 || frame < 120) continue;
    for (const [i, { knot }] of bunch.balloons.entries()) out[i]!.push((Math.atan2((knot.x - hand.x) * BREEZE_WAY.x + (knot.z - hand.z) * BREEZE_WAY.z, knot.y - hand.y) * 180) / Math.PI); // flat-ok: the same
  }
  return out;
}

describe('balloons in it', () => {
  it('one leans away, more in a gust, and is never still', () => {
    const [lean] = leans(1, 180) as [number[]];
    const mean = lean.reduce((sum, v) => sum + v, 0) / lean.length;
    expect(mean, 'degrees downwind on the whole').toBeGreaterThan(2);
    expect(mean).toBeLessThan(12);
    expect(Math.max(...lean), 'in the best gust').toBeGreaterThan(10);
    expect(Math.max(...lean)).toBeLessThan(30);
    // In no three seconds does it hang where it was.
    let stillest = Infinity;
    for (let i = 0; i + 30 < lean.length; i += 10) stillest = Math.min(stillest, Math.max(...lean.slice(i, i + 30)) - Math.min(...lean.slice(i, i + 30)));
    expect(stillest, 'degrees, in the stillest three seconds').toBeGreaterThan(0.4);
  });

  it('a bunch does not move as one', () => {
    const all = leans(4, 120);
    const [a, b] = [all[1]!, all[3]!];
    const apart = a.map((v, i) => v - b[i]!);
    const mean = apart.reduce((sum, v) => sum + v, 0) / apart.length;
    const spread = Math.sqrt(apart.reduce((sum, v) => sum + (v - mean) ** 2, 0) / apart.length);
    expect(spread, 'degrees one moves against another').toBeGreaterThan(0.6);
  });
});
