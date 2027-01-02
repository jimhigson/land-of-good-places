import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputSystem } from '../../src/core/input/InputSystem';
import { PadsInPlay } from '../../src/game/session/padsInPlay';
import { PadWatch } from '../../src/game/session/padWatch';
import type { PlayerSessions } from '../../src/game/session/PlayerSessions';
import { machine, PAD, press, type FakePad } from '../input/machine';

/**
 * **A controller that goes away in play and comes back** (`mp/s2-touch`):
 * whose it is, the park stopped for it, and carrying on without it.
 *
 * Seen red, 1 Jan 2027, each by breaking its clause:
 * - `givePad(NO_PAD)` taken out where a seat is lost: "expected 1 to be +0" (the other child's pad walks her).
 * - the name test taken out of "back where it was": "expected -1 to be +0" (and the one above).
 * - `seat.missed` always true: "expected +0 to be -1".
 * - `PadsInPlay` not putting the pause back: "expected true to be false".
 * - the card kept up over a park carried on from a pause that was on before it (as it was until the review): "expected false to be true".
 */
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Named = FakePad & { id: string };

function rig(names: readonly [string, string] = ['Pad A', 'Pad B']) {
  const m = machine();
  const one = new InputSystem({ devices: m.devices, keyboard: false, mouse: false, gamepad: 0 });
  const two = new InputSystem({ devices: m.devices, keyboard: false, mouse: false, gamepad: 1 });
  const plug = (index: number, name: string): Named => Object.assign(m.plug(index), { id: name });
  const pads = [plug(0, names[0]), plug(1, names[1])];
  const frame = (): void => {
    one.update();
    two.update();
  };
  return { m, one, two, pads, plug, frame, hub: m.devices.gamepads };
}

describe('whose controller is whose', () => {
  it('each child has her own while both are there, and nobody is missed', () => {
    const { one, two, frame, hub } = rig();
    const watch = new PadWatch([one, two]);
    frame();
    expect(watch.update(hub)).toBe(-1);
    expect([one.padSeat, two.padSeat]).toEqual([0, 1]);
  });

  it('one that goes is missed, and the same one back at its number is hers again with nothing pressed', () => {
    const { m, one, two, plug, frame, hub } = rig();
    const watch = new PadWatch([one, two]);
    frame();
    watch.update(hub);
    m.unplug(1);
    frame();
    expect(watch.update(hub)).toBe(1);
    expect(watch.lost(0)).toBe(false);
    plug(1, 'Pad B');
    frame();
    expect(watch.update(hub)).toBe(-1);
    expect(two.padSeat).toBe(1);
    expect(two.gamepadConnected).toBe(true);
  });

  it('another child’s controller at her old number never walks her', () => {
    const { m, one, two, plug, frame, hub } = rig();
    const watch = new PadWatch([one, two]);
    frame();
    watch.update(hub);
    m.unplug(0);
    m.unplug(1);
    frame();
    expect(watch.update(hub)).toBe(0);
    // Player two's comes back first, with player one's old number.
    const stray = plug(0, 'Pad B');
    stray.axes[0] = 1;
    frame();
    watch.update(hub);
    frame();
    expect(one.moveX).toBe(0);
  });

  it('two that come back with each other’s numbers are each given to the child who had it, at its first press', () => {
    const { m, one, two, plug, frame, hub } = rig();
    const watch = new PadWatch([one, two]);
    frame();
    watch.update(hub);
    m.unplug(0);
    m.unplug(1);
    frame();
    watch.update(hub);
    const wasTwos = plug(0, 'Pad B');
    const wasOnes = plug(1, 'Pad A');
    frame();
    expect(watch.update(hub)).toBe(0);
    press(wasTwos, PAD.A);
    press(wasOnes, PAD.A);
    frame();
    expect(watch.update(hub)).toBe(-1);
    expect([one.padSeat, two.padSeat]).toEqual([1, 0]);
    wasOnes.axes[0] = 1;
    frame();
    expect([one.moveX, two.moveX]).toEqual([1, 0]);
  });

  it('two of the same make that come back with swapped numbers keep their children (mp/s3-pause)', () => {
    const { m, one, two, plug, frame, hub } = rig(['Same', 'Same']);
    const watch = new PadWatch([one, two]);
    frame();
    watch.update(hub);
    m.unplug(0);
    m.unplug(1);
    frame();
    expect(watch.update(hub), 'the card names player one').toBe(0);
    // Both wake, each with the other's old number. Nothing is handed back by number: the name says nothing.
    const wasTwos = plug(0, 'Same');
    const wasOnes = plug(1, 'Same');
    wasTwos.axes[0] = 1;
    frame();
    expect(watch.update(hub)).toBe(0);
    expect([watch.lost(0), watch.lost(1)]).toEqual([true, true]);
    frame();
    expect([one.moveX, two.moveX], 'the other child’s, at her old number, walks nobody').toEqual([0, 0]);
    // The child the card names presses a button on the one in her hands: hers, whatever its number.
    press(wasOnes, PAD.A);
    frame();
    expect(watch.update(hub), 'now the card names player two').toBe(1);
    expect(one.padSeat).toBe(1);
    wasOnes.buttons[PAD.A] = { pressed: false, value: 0 };
    press(wasTwos, PAD.A);
    frame();
    expect(watch.update(hub)).toBe(-1);
    expect([one.padSeat, two.padSeat]).toEqual([1, 0]);
    frame();
    expect([one.moveX, two.moveX]).toEqual([0, 1]);
  });

  it('one of two of the same make that goes, the other staying, is back by its number with nothing pressed', () => {
    const { m, one, two, plug, frame, hub } = rig(['Same', 'Same']);
    const watch = new PadWatch([one, two]);
    frame();
    watch.update(hub);
    m.unplug(0);
    frame();
    expect(watch.update(hub)).toBe(0);
    plug(0, 'Same');
    frame();
    expect(watch.update(hub)).toBe(-1);
    expect([one.padSeat, two.padSeat]).toEqual([0, 1]);
  });

  it('a new controller with another number is hers once it presses a button', () => {
    const { m, one, two, plug, frame, hub } = rig();
    const watch = new PadWatch([one, two]);
    frame();
    watch.update(hub);
    m.unplug(1);
    frame();
    watch.update(hub);
    const fresh = plug(3, 'Pad C');
    frame();
    expect(watch.update(hub)).toBe(1);
    press(fresh, PAD.A);
    frame();
    expect(watch.update(hub)).toBe(-1);
    expect(two.padSeat).toBe(3);
    // And never the controller the other child is playing with.
    expect(one.padSeat).toBe(0);
  });

  it('a controller that goes while she plays with something else stops nothing', () => {
    const m = machine();
    const one = new InputSystem({ devices: m.devices, keyboard: true, mouse: false, gamepad: 0 });
    one.attach(m.window);
    Object.assign(m.plug(0), { id: 'Pad A' });
    const watch = new PadWatch([one]);
    one.update();
    watch.update(m.devices.gamepads);
    m.tap('KeyW');
    one.update();
    expect(one.lastDevice).toBe('keyboard');
    m.unplug(0);
    one.update();
    expect(watch.update(m.devices.gamepads)).toBe(-1);
    expect(watch.lost(0)).toBe(true);
    one.detach();
  });
});

/** Enough of a page for the card: nothing is laid out. */
function fakePage(): { clicks: (() => void)[]; hidden: () => boolean; words: () => string } {
  const clicks: (() => void)[] = [];
  const made: { className: string; hidden: boolean; textContent: string }[] = [];
  const element = () => {
    const one = {
      className: '',
      hidden: false,
      textContent: '',
      innerHTML: '',
      type: '',
      style: { setProperty: () => {} },
      setAttribute: () => {},
      append: () => {},
      remove: () => {},
      addEventListener: (_type: string, listener: () => void) => clicks.push(listener),
    };
    made.push(one);
    return one;
  };
  vi.stubGlobal('document', { createElement: element });
  return {
    clicks,
    hidden: () => made.find((one) => one.className === 'pad-lost')!.hidden,
    words: () => made.find((one) => one.className === 'pad-lost__whose')!.textContent,
  };
}

describe('the park stops for a controller that went in play', () => {
  function play() {
    const page = fakePage();
    const r = rig();
    const session = (input: InputSystem, name: string) => ({ input, profile: { store: { get: () => ({ player: { name } }) } } });
    const all = [session(r.one, 'Eleri'), session(r.two, '')];
    const sessions = { all, first: all[0], at: (i: number) => all[i] ?? null } as unknown as PlayerSessions;
    let paused = false;
    const store = { get: () => ({ paused }), setPaused: (to: boolean) => void (paused = to) };
    const pads = new PadsInPlay(sessions, { append: () => {} } as unknown as HTMLElement, store);
    let now = 0;
    const frame = (): void => {
      r.frame();
      now += 16;
      pads.update(now);
    };
    return { ...r, pads_: r.pads, page, pads, frame, paused: () => paused, pause: (to: boolean) => void (paused = to), wait: (ms: number) => void (now += ms) };
  }

  it('stops, says whose, and goes on by itself when it is back', () => {
    const g = play();
    g.frame();
    expect(g.paused()).toBe(false);
    g.m.unplug(1);
    g.frame();
    expect(g.paused()).toBe(true);
    expect(g.page.hidden()).toBe(false);
    expect(g.page.words()).toBe('Player 2’s controller has gone to sleep');
    g.plug(1, 'Pad B');
    g.frame();
    expect(g.paused()).toBe(false);
    expect(g.page.hidden()).toBe(true);
  });

  it('says her name where she has one', () => {
    const g = play();
    g.frame();
    g.m.unplug(0);
    g.frame();
    expect(g.page.words()).toBe('Eleri’s controller has gone to sleep');
  });

  it('the card’s button carries on without it, says nothing more, and it is hers when it wakes', () => {
    const g = play();
    g.frame();
    g.m.unplug(1);
    g.frame();
    g.page.clicks[0]!();
    expect(g.paused()).toBe(false);
    expect(g.page.hidden()).toBe(true);
    g.frame();
    g.frame();
    expect(g.paused()).toBe(false);
    expect(g.page.hidden()).toBe(true);
    const back = g.plug(1, 'Pad B');
    back.axes[0] = 1;
    g.frame();
    g.frame();
    expect(g.two.moveX).toBe(1);
  });

  it('either child’s pause carries on without it too', () => {
    const g = play();
    g.frame();
    g.m.unplug(1);
    g.frame();
    // Player one's pause button, as the game hears it: the park's pause comes off.
    g.pause(false);
    g.frame();
    expect(g.page.hidden()).toBe(true);
    expect(g.paused()).toBe(false);
  });

  it('where nobody’s pause is heard, the other child’s hop carries on, but not the press she was already making', () => {
    const g = play();
    g.frame();
    g.m.unplug(1);
    press(g.pads_[0]!, PAD.A);
    g.frame();
    expect(g.paused()).toBe(true);
    press(g.pads_[0]!, PAD.A, false);
    g.frame();
    g.wait(700);
    press(g.pads_[0]!, PAD.A);
    g.frame();
    expect(g.paused()).toBe(false);
  });

  it('two of the same make asleep: the hop that wakes one child’s does not carry on without the other’s', () => {
    const g = play();
    g.plug(0, 'Same');
    g.plug(1, 'Same');
    g.frame();
    expect(g.one.padSeat).toBe(0);
    g.m.unplug(0);
    g.m.unplug(1);
    g.frame();
    expect(g.paused()).toBe(true);
    g.wait(3000);
    // One comes back, at the other's number, and A is what wakes it.
    const back = g.plug(1, 'Same');
    press(back, PAD.A);
    for (let i = 0; i < 4; i += 1) g.frame();
    press(back, PAD.A, false);
    g.frame();
    expect(g.one.padSeat).toBe(1);
    expect(g.paused()).toBe(true);
    expect(g.page.hidden()).toBe(false);
    expect(g.page.words()).toBe('Player 2’s controller has gone to sleep');
    // Her next one, made with the card about her sister in front of her, does.
    g.wait(700);
    press(back, PAD.A);
    g.frame();
    expect(g.paused()).toBe(false);
  });

  it('a park that was already stopped stays stopped when the controller is back', () => {
    const g = play();
    g.frame();
    g.pause(true);
    g.m.unplug(1);
    g.frame();
    expect(g.page.hidden()).toBe(false);
    g.plug(1, 'Pad B');
    g.frame();
    expect(g.page.hidden()).toBe(true);
    expect(g.paused()).toBe(true);
  });

  it('a park that was already stopped, then carried on by a child’s pause, is not left running under the card', () => {
    const g = play();
    g.frame();
    g.pause(true);
    g.m.unplug(1);
    g.frame();
    expect(g.page.hidden()).toBe(false);
    // Her pause again, as the game hears it: the park goes on, and so the card goes.
    g.pause(false);
    g.frame();
    expect(g.paused()).toBe(false);
    expect(g.page.hidden()).toBe(true);
    // Nothing more is said while it is away, and it is hers when it wakes.
    g.frame();
    expect(g.page.hidden()).toBe(true);
    expect(g.paused()).toBe(false);
    const back = g.plug(1, 'Pad B');
    back.axes[0] = 1;
    g.frame();
    g.frame();
    expect(g.two.moveX).toBe(1);
  });
});
