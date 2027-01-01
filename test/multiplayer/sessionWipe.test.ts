import { describe, expect, it } from 'vitest';
import type { PlayerSession } from '../../src/game/session/PlayerSession';
import { giveWipe, takeWipe } from '../../src/game/session/sessionWipe';

/** As much of a session as the iris asks: the two members the seam gave it, and `wiping` as the session works it out. */
function session(): PlayerSession {
  const made: { wipe: unknown; wipeUp: (() => boolean) | null; readonly wiping: boolean } = {
    wipe: null,
    wipeUp: null,
    get wiping(): boolean {
      return made.wipeUp !== null && made.wipeUp();
    },
  };
  return made as unknown as PlayerSession;
}

/** An iris as far as a session asks one: it is up from a wipe's start until it is told it has opened. */
function iris(): { irisWipe: (...args: unknown[]) => void; wiping: boolean; calls: unknown[][]; open(): void } {
  return {
    wiping: false,
    calls: [],
    irisWipe(...args: unknown[]) {
      this.calls.push(args);
      this.wiping = true;
    },
    open() {
      this.wiping = false;
    },
  };
}

describe('an iris for each half', () => {
  it('with no pane there is no iris of her own: null, and never wiping', () => {
    const one = session();
    expect(one.wipe).toBeNull();
    expect(one.wipeUp).toBeNull();
    expect(one.wiping).toBe(false);
  });

  it('her pane\'s iris is what her session wipes with, and its answer is what session.wiping reads', () => {
    const one = session();
    const pane = iris();
    giveWipe(one, pane as never);
    expect(one.wiping).toBe(false);
    const midpoint = (): void => undefined;
    const opened = (): void => undefined;
    const ready = Promise.resolve();
    const opening = (): void => undefined;
    one.wipe!(midpoint, opened, ready, opening);
    // The same four, in the iris's own order.
    expect(pane.calls).toEqual([[midpoint, opened, ready, opening]]);
    expect(one.wiping).toBe(true);
    pane.open();
    expect(one.wiping).toBe(false);
  });

  it('one child\'s iris is not the other\'s', () => {
    const first = session();
    const second = session();
    const paneOne = iris();
    const paneTwo = iris();
    giveWipe(first, paneOne as never);
    giveWipe(second, paneTwo as never);
    first.wipe!(() => undefined);
    expect([first.wiping, second.wiping]).toEqual([true, false]);
    expect(paneTwo.calls).toEqual([]);
  });

  it('taken away, she is back to none', () => {
    const one = session();
    const pane = iris();
    giveWipe(one, pane as never);
    one.wipe!(() => undefined);
    takeWipe(one);
    expect(one.wipe).toBeNull();
    expect(one.wiping).toBe(false);
  });
});
