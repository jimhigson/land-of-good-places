import type { Fog } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { digestOfDay, loadDayNight, makeRig, runDay, STEPS } from './dayNightRig.ts';

/**
 * **`DayNight` with one player is what it was**, number for number.
 *
 * A scripted day and a bit on the real class, with a real `Sky`: into a room
 * and out, a nap and its end while still in the room, a fireworks look, a
 * climb towards space, and the haze and the shadow map fitted to a camera on
 * the ground and to one aloft. After every step everything it writes is
 * added to a digest: all four lights, the fog, every uniform of the sky, and
 * what it tells the park (night, lamps on).
 *
 * {@link GOLDEN} was recorded on the class as it stood at `513d16b67`, before
 * a second player's picture could ask it for another rig (`useRig`, `parkLit`,
 * a centre for `fitShadowsTo`). None of those is used here, so the digest
 * must not move.
 *
 * **Recorded again once, on purpose** (1 Jan 2027, `mp/s2-hotel`): a nap's
 * night sky left the sky's lowest band at the hour's own haze, and a room is
 * looked down into, so that band was all of it: a pale day behind her bed.
 * `applyNapNightSky` now writes `uLowest`, `uCloud` and `uFair` as well. With
 * those three lines taken out the digest was the old one
 * (`d24d7a869131f932…`), so nothing else in the day moved.
 */
const GOLDEN = 'ddd58a508079cf796c30440ed0f21cf6bd7c066a5260dbbb92303df168ce5fb7';

beforeAll(loadDayNight);

describe('DayNight, one player', () => {
  it('writes what it always did through a scripted day', () => {
    const rig = makeRig();
    const seen = { indoors: 0, night: 0, lampsOn: 0, fogMoved: new Set<number>() };
    const { digest, numbers } = digestOfDay(rig);
    // The script really went everywhere: run again, counting.
    const again = makeRig();
    runDay(again, () => {
      if (!again.dayNight.sunLight.visible) seen.indoors += 1;
      if (again.dayNight.nightFactor > 0.9) seen.night += 1;
      if (again.dayNight.lightsOn) seen.lampsOn += 1;
      seen.fogMoved.add(Math.round((again.scene.fog as Fog).far));
    });
    process.stderr.write(`dayNightGolden: ${numbers} numbers over ${STEPS} steps, digest ${digest}; indoors on ${seen.indoors} steps, deep night on ${seen.night}, lamps on ${seen.lampsOn}, ${seen.fogMoved.size} different fog ends\n`);
    expect(seen.indoors).toBe(100);
    expect(seen.night).toBeGreaterThan(50);
    expect(seen.lampsOn).toBeGreaterThan(50);
    expect(seen.fogMoved.size).toBeGreaterThan(20);
    expect(numbers).toBeGreaterThan(STEPS * 60);
    expect(digest).toBe(GOLDEN);
  });
});
