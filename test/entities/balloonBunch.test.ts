import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ANIMAL_BALLOON } from '../../src/art/models/balloonShape';
import { BalloonBunch, CARRIED_OVER, STRING_POINTS, TetheredBalloon, type BunchAir } from '../../src/entities/balloonBunch';

/**
 * The balloons in her hand, on their own: a hand is led about, and what the
 * strings and the balloons do is measured. (`check:held-balloons` has the real
 * child in the real park.)
 */

const STRING = 2.6;
/** Her two paces, metres a second. */
const WALK = 7.4;
const RUN = 11.1;

function bunchOf(count: number): { bunch: BalloonBunch; air: BunchAir } {
  const bunch = new BalloonBunch();
  for (let i = 0; i < count; i += 1) bunch.balloons.push(new TetheredBalloon({ ...ANIMAL_BALLOON, string: STRING }, i * 1.7));
  const air = { hand: new Vector3(), up: new Vector3(0, 1, 0), wind: new Vector3(0.4, 0, 0.2), head: new Vector3(), headTop: new Vector3(), headRadius: 0.7, her: null, facing: 0 }; // flat-ok: a hand on its own, with no ground
  return { bunch, air };
}

/** Her hand at `x` and `lift` metres up, and the head that goes with it. */
function put(air: BunchAir, x: number, lift = 0): void {
  air.hand.set(x + 0.2, 1 + lift, 0.7);
  air.head.set(x, 1.36 + lift, 0);
  air.headTop.set(x, 2.27 + lift, 0);
}

const room = (): number => 9;

/** Stand 2 s, walk 2 s, run 2 s, stop; a hop at 8 s. `each` sees every frame. */
function outing(count: number, fps: number, each: (seconds: number, bunch: BalloonBunch, air: BunchAir) => void): void {
  const { bunch, air } = bunchOf(count);
  for (let frame = 0; frame <= 11 * fps; frame += 1) {
    const t = frame / fps;
    const x = t < 2 ? 0 : t < 4 ? (t - 2) * WALK : t < 6 ? 2 * WALK + (t - 4) * RUN : 2 * WALK + 2 * RUN;
    const hop = t > 8 && t < 8.7 ? Math.max(0, 9 * (t - 8) - 12.86 * (t - 8) ** 2) : 0;
    put(air, x, hop);
    bunch.update(1 / fps, air, room);
    each(t, bunch, air);
  }
}

const stringOf = (balloon: TetheredBalloon, i: number): Vector3 => new Vector3().fromArray(balloon.string as unknown as number[], i * 3);
/** Degrees from upright of the line from the hand to the knot. */
const lean = (balloon: TetheredBalloon): number => balloon.knot.clone().sub(stringOf(balloon, 0)).angleTo(new Vector3(0, 1, 0)) * (180 / Math.PI); // flat-ok: a hand on its own, with no ground

describe('balloons on strings', () => {
  it.each([1, 3, 6])('%i: every string starts in the hand, ends at its knot, and keeps its length', (count) => {
    let fromHand = 0;
    let fromKnot = 0;
    let stretch = 0;
    outing(count, 60, (_, bunch, air) => {
      for (const balloon of bunch.balloons) {
        fromHand = Math.max(fromHand, stringOf(balloon, 0).distanceTo(air.hand));
        fromKnot = Math.max(fromKnot, stringOf(balloon, STRING_POINTS - 1).distanceTo(balloon.knot));
        let long = 0;
        for (let i = 1; i < STRING_POINTS; i += 1) long += stringOf(balloon, i).distanceTo(stringOf(balloon, i - 1));
        stretch = Math.max(stretch, Math.abs(long / STRING - 1));
      }
    });
    expect(fromHand, 'string to hand, metres').toBeLessThan(0.01);
    expect(fromKnot, 'string to knot, metres').toBeLessThan(0.03);
    expect(stretch, 'change of length').toBeLessThan(0.02);
  });

  it('goes the same way at 30, 60 and 120 frames a second', () => {
    const track = (fps: number): Vector3[] => {
      const out: Vector3[] = [];
      outing(3, fps, (t, bunch) => {
        if (Math.abs(t * 10 - Math.round(t * 10)) < 1e-6) out.push(bunch.balloons[0]!.knot.clone());
      });
      return out;
    };
    const fine = track(120);
    for (const fps of [30, 60]) {
      const coarse = track(fps);
      expect(coarse.length).toBe(fine.length);
      expect(Math.max(...coarse.map((at, i) => at.distanceTo(fine[i]!))), `${fps} against 120, metres`).toBeLessThan(0.1);
    }
  });

  // Jim, 26 Dec 2026: "a little more vertical in the strings".
  it('stays upright: little lean standing, more at a run, and settles after a stop', () => {
    const at = { stand: 0, walk: 0, run: 0, settled: 0 };
    outing(1, 60, (t, bunch) => {
      const now = lean(bunch.balloons[0]!);
      if (t > 1 && t < 2) at.stand = Math.max(at.stand, now);
      if (t > 3.5 && t < 4) at.walk = Math.max(at.walk, now);
      if (t > 5.5 && t < 6) at.run = Math.max(at.run, now);
      if (t > 7.8 && t < 8) at.settled = Math.max(at.settled, now);
    });
    expect(at.stand).toBeLessThan(6);
    expect(at.walk).toBeGreaterThan(8);
    expect(at.walk).toBeLessThan(19);
    expect(at.run).toBeGreaterThan(at.walk);
    expect(at.run).toBeLessThan(32);
    expect(at.settled).toBeLessThan(8);
  });

  it('is not thrown by a long stop, or by her being put somewhere else', () => {
    const { bunch, air } = bunchOf(6);
    put(air, 0);
    for (let i = 0; i < 120; i += 1) bunch.update(1 / 60, air, room);
    bunch.update(600, air, room);
    bunch.update(Number.NaN, air, room);
    put(air, CARRIED_OVER * 40);
    bunch.update(1 / 60, air, room);
    for (let i = 0; i < 60; i += 1) {
      bunch.update(1 / 60, air, room);
      for (const balloon of bunch.balloons) {
        const far = balloon.knot.distanceTo(air.hand);
        expect(far, 'hand to knot, metres').toBeLessThan(STRING * 1.02);
        expect(lean(balloon), 'degrees').toBeLessThan(45);
      }
    }
  });

  it('six are a bunch: none inside another once they have settled', () => {
    const { bunch, air } = bunchOf(6);
    put(air, 0);
    for (let i = 0; i < 300; i += 1) bunch.update(1 / 60, air, room);
    let least = Infinity;
    for (const [i, a] of bunch.balloons.entries()) {
      for (const b of bunch.balloons.slice(i + 1)) least = Math.min(least, a.middle(new Vector3()).distanceTo(b.middle(new Vector3())));
    }
    expect(least, 'nearest two middles, metres').toBeGreaterThan(ANIMAL_BALLOON.radius * 1.5);
  });

  it('a wall keeps its balloon out', () => {
    const { bunch, air } = bunchOf(1);
    const balloon = bunch.balloons[0]!;
    // Something solid from x = 1.5 on, and the hand led up to it.
    Object.assign(balloon.walls[0]!, { x: 1.5, y: 0, z: 0, nx: -1, ny: 0, nz: 0 });
    balloon.wallCount = 1;
    let most = -Infinity;
    for (let i = 0; i < 240; i += 1) {
      put(air, Math.min(1.1, i * 0.02));
      air.wind.set(3, 0, 0);
      balloon.wallCount = 1;
      bunch.update(1 / 60, air, room);
      most = Math.max(most, balloon.middle(new Vector3()).x);
    }
    expect(most, 'metres into the wall').toBeLessThan(1.5 - ANIMAL_BALLOON.radius + 0.02);
  });
});
