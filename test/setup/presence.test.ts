import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputSystem } from '../../src/core/input/InputSystem';
import { choosePlaySetup, forgetPlaySetup, playSetup, resumePlaySetup } from '../../src/game/setup/chosenPlaySetup';
import { Presence } from '../../src/game/setup/devicesPresent';
import { ONE_PLAYER, twoPlayerDefault } from '../../src/game/setup/playSetup';
import { machine } from '../input/machine';

/**
 * **What there is to play with, as far as a page can tell**, and the setup
 * the page is playing with (two players, 1 January 2027).
 */
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('what is there', () => {
  it('a computer has a keyboard and a mouse; its controllers are the ones the browser shows', () => {
    const m = machine();
    const reader = new InputSystem({ devices: m.devices });
    reader.attach(m.window);
    const presence = new Presence(m.devices, false);
    reader.update();
    expect(presence.read()).toEqual({ keyboard: true, mouse: true, touch: false, pads: [] });
    m.plug(2);
    m.plug(0);
    reader.update();
    expect(presence.read().pads).toEqual([0, 2]);
    m.unplug(0);
    reader.update();
    expect(presence.read().pads).toEqual([2]);
  });

  it('a phone has neither until a key goes down', () => {
    const m = machine();
    const reader = new InputSystem({ devices: m.devices });
    reader.attach(m.window);
    const presence = new Presence(m.devices, true, false);
    expect(presence.read()).toEqual({ keyboard: false, mouse: false, touch: true, pads: [] });
    // A finger is not a mouse.
    m.pointer('touch', 10, 10);
    expect(presence.read().mouse).toBe(false);
    m.tap('KeyQ');
    expect(presence.read()).toEqual({ keyboard: true, mouse: false, touch: true, pads: [] });
    m.pointer('mouse', 10, 10);
    expect(presence.read().mouse).toBe(true);
  });

  it('stops listening when closed', () => {
    const m = machine();
    const reader = new InputSystem({ devices: m.devices });
    reader.attach(m.window);
    const presence = new Presence(m.devices, true, false);
    presence.close();
    m.tap('KeyQ');
    expect(presence.read().keyboard).toBe(false);
  });
});

describe('the setup the page plays with', () => {
  const tab = (): Map<string, string> => {
    const kept = new Map<string, string>();
    vi.stubGlobal('window', { sessionStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) } });
    return kept;
  };

  it('is one player until somebody chooses, and again once forgotten', () => {
    tab();
    forgetPlaySetup();
    expect(playSetup()).toBe(ONE_PLAYER);
    const two = twoPlayerDefault({ keyboard: true, mouse: true, touch: false, pads: [] })!;
    choosePlaySetup(two);
    expect(playSetup()).toBe(two);
    forgetPlaySetup();
    expect(playSetup()).toBe(ONE_PLAYER);
  });

  it('a page that opens itself again comes back with what it left with', () => {
    const kept = tab();
    const two = twoPlayerDefault({ keyboard: true, mouse: true, touch: false, pads: [1] })!;
    choosePlaySetup(two);
    forgetPlaySetup();
    kept.set('lgp:play-setup', JSON.stringify(two));
    expect(resumePlaySetup()).toEqual(two);
    expect(playSetup()).toEqual(two);
  });

  it('what was kept and cannot start is one player', () => {
    const kept = tab();
    for (const bad of ['{', 'null', JSON.stringify({ players: 2, devices: [ONE_PLAYER.devices[0]] })]) {
      kept.set('lgp:play-setup', bad);
      expect(resumePlaySetup()).toBe(ONE_PLAYER);
    }
    kept.clear();
    expect(resumePlaySetup()).toBe(ONE_PLAYER);
  });
});
