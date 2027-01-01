import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ownInsets } from '../../src/game/hud/ownPart';

/**
 * **Player one's own part of the screen** (`mp/s2-touch`), for what is
 * still the page's: the stall keeper's talk takes every press on it, and
 * with a half of the glass each it lay over player two's hop button (her
 * tap on hop moved player one's talk on).
 *
 * Seen red, 1 Jan 2027, each by breaking its clause:
 * - `ownInsets` answering the whole screen always: "expected { top: +0, right: +0, … } to deeply equal { top: +0, right: 422, … }".
 * - `.keeper-talk` back to `inset: 0`: "expected false to be true".
 */
const LEFT = { x: 0, y: 0, width: 422, height: 390 };
const RIGHT = { x: 422, y: 0, width: 422, height: 390 };
const TOP = { x: 0, y: 0, width: 390, height: 422 };
const BOTTOM = { x: 0, y: 422, width: 390, height: 422 };

describe('a child’s own part of the screen', () => {
  it('side by side: the other child’s half is kept out of', () => {
    expect(ownInsets(LEFT, [LEFT, RIGHT], true)).toEqual({ top: 0, right: 422, bottom: 0, left: 0 });
    expect(ownInsets(RIGHT, [LEFT, RIGHT], true)).toEqual({ top: 0, right: 0, bottom: 0, left: 422 });
  });

  it('one over the other: the same, up and down', () => {
    expect(ownInsets(TOP, [TOP, BOTTOM], true)).toEqual({ top: 0, right: 0, bottom: 422, left: 0 });
    expect(ownInsets(BOTTOM, [TOP, BOTTOM], true)).toEqual({ top: 422, right: 0, bottom: 0, left: 0 });
  });

  it('in one picture of them both, and with the whole screen, it is the whole screen', () => {
    const whole = { x: 0, y: 0, width: 844, height: 390 };
    expect(ownInsets(LEFT, [whole], false)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(ownInsets(whole, [whole], true)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it('the stall keeper’s talk keeps inside it', () => {
    const css = readFileSync(new URL('../../src/style.css', import.meta.url), 'utf8');
    const rule = /\.keeper-talk \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(['top', 'right', 'bottom', 'left'].every((side) => rule.includes(`var(--own-part-${side}, 0px)`))).toBe(true);
  });
});
