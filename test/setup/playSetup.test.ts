import { describe, expect, it } from 'vitest';
import {
  controlsOf,
  isValidSetup,
  moveDevice,
  ONE_PLAYER,
  ownerOf,
  readSetup,
  setupProblems,
  sharedTouch,
  twoPlayerChoices,
  twoPlayerDefault,
  withPresent,
  type DeviceChoice,
  type DevicesPresent,
  type PlaySetup,
} from '../../src/game/setup/playSetup';

/**
 * **Who plays with what** (two players, 1 January 2027): the defaults Jim
 * asked for, for each kind of machine, and the rules no setup may break.
 */
const present = (over: Partial<DevicesPresent> = {}): DevicesPresent => ({ keyboard: false, mouse: false, touch: false, pads: [], ...over });
const DESK = present({ keyboard: true, mouse: true });
const PHONE = present({ touch: true });
const none: DeviceChoice = { keyboard: false, mouse: false, gamepad: null, touch: null };
const seats = (setup: PlaySetup | null): (DeviceChoice | undefined)[] => [setup?.devices[0], setup?.devices[1]];

describe('the defaults', () => {
  it('one player has everything, as ever', () => {
    expect(ONE_PLAYER).toEqual({ players: 1, devices: [{ keyboard: true, mouse: true, gamepad: 'first', touch: 'whole' }] });
    expect(isValidSetup(ONE_PLAYER)).toBe(true);
    expect(controlsOf(ONE_PLAYER.devices[0])).toEqual({ keyboard: true, mouse: true, gamepad: 'first' });
  });

  it('a mouse and a keyboard and no controller: the mouse is player one, the keyboard player two', () => {
    expect(seats(twoPlayerDefault(DESK))).toEqual([{ ...none, mouse: true }, { ...none, keyboard: true }]);
  });

  it('one controller: player one has the keyboard and the mouse, player two the controller', () => {
    expect(seats(twoPlayerDefault({ ...DESK, pads: [2] }))).toEqual([{ ...none, keyboard: true, mouse: true }, { ...none, gamepad: 2 }]);
  });

  it('only a keyboard and a controller: those two', () => {
    expect(seats(twoPlayerDefault(present({ keyboard: true, pads: [0] })))).toEqual([{ ...none, keyboard: true }, { ...none, gamepad: 0 }]);
  });

  it('two controllers: one each, lowest first', () => {
    expect(seats(twoPlayerDefault({ ...DESK, pads: [1, 3] }))).toEqual([{ ...none, keyboard: true, mouse: true, gamepad: 1 }, { ...none, gamepad: 3 }]);
    expect(seats(twoPlayerDefault(present({ pads: [0, 1] })))).toEqual([{ ...none, gamepad: 0 }, { ...none, gamepad: 1 }]);
  });

  it('a phone with a controller: the screen and the controller', () => {
    expect(seats(twoPlayerDefault({ ...PHONE, pads: [0] }))).toEqual([{ ...none, touch: 'whole' }, { ...none, gamepad: 0 }]);
  });

  it('a phone with no controller cannot, until asked to share: then a half each', () => {
    expect(twoPlayerDefault(PHONE)).toBeNull();
    expect(seats(sharedTouch(PHONE))).toEqual([{ ...none, touch: 'first' }, { ...none, touch: 'second' }]);
    expect(isValidSetup(sharedTouch(PHONE)!)).toBe(true);
    expect(sharedTouch(DESK)).toBeNull();
  });

  it('one thing alone is not enough for two', () => {
    for (const alone of [present({ keyboard: true }), present({ mouse: true }), present({ pads: [0] }), present()]) expect(twoPlayerDefault(alone)).toBeNull();
  });

  it('a tablet with a keyboard: the screen and the keyboard', () => {
    expect(seats(twoPlayerDefault(present({ touch: true, keyboard: true })))).toEqual([{ ...none, touch: 'whole' }, { ...none, keyboard: true }]);
  });

  it('every default can start, on every machine', () => {
    let count = 0;
    for (const keyboard of [false, true]) {
      for (const mouse of [false, true]) {
        for (const touch of [false, true]) {
          for (const pads of [[], [0], [0, 1], [1, 2, 3]]) {
            const here = { keyboard, mouse, touch, pads };
            const setup = twoPlayerDefault(here);
            if (!setup) continue;
            count += 1;
            expect(setupProblems(setup), JSON.stringify(here)).toEqual([]);
            expect(setup.devices[0].mouse, JSON.stringify(here)).toBe(mouse);
          }
        }
      }
    }
    // Of 32 machines: five with no controller and one with only a controller cannot.
    expect(count).toBe(26);
  });
});

describe('the rules', () => {
  const two = (one: Partial<DeviceChoice>, other: Partial<DeviceChoice>): PlaySetup => ({ players: 2, devices: [{ ...none, ...one }, { ...none, ...other }] });

  it('the mouse is only ever player one', () => {
    expect(setupProblems(two({ keyboard: true }, { mouse: true }))).toEqual(['the mouse is not player one’s']);
  });

  it('nothing is given to both', () => {
    expect(setupProblems(two({ keyboard: true }, { keyboard: true }))).toEqual(['the keyboard is given twice']);
    expect(setupProblems(two({ gamepad: 1 }, { gamepad: 1 }))).toEqual(['a controller is given twice']);
    expect(setupProblems(two({ gamepad: 'first' }, { keyboard: true }))).toEqual(['any controller is only for one player']);
    expect(setupProblems(two({ touch: 'whole' }, { touch: 'whole' }))).toEqual(['the touch screen is given twice']);
    expect(setupProblems(two({ touch: 'whole' }, { touch: 'second' }))).toEqual(['the touch screen is given twice']);
    expect(setupProblems(two({ touch: 'second' }, { touch: 'first' }))).toEqual(['the touch screen is given twice']);
  });

  it('each player has something', () => {
    expect(setupProblems(two({ keyboard: true, mouse: true }, {}))).toEqual(['a player has nothing to play with']);
    expect(setupProblems({ players: 1, devices: [none] })).toEqual(['a player has nothing to play with']);
  });

  it('as many sets of devices as players', () => {
    expect(setupProblems({ players: 2, devices: [ONE_PLAYER.devices[0]] })).toEqual(['wrong number of players']);
    expect(setupProblems({ players: 1, devices: [{ ...none, mouse: true }, { ...none, keyboard: true }] })).toEqual(['wrong number of players']);
    expect(setupProblems({ players: 1, devices: [{ ...none, touch: 'first' }] })).toEqual(['a half of the screen is only for two players']);
  });
});

describe('moving things', () => {
  const withPad = { ...DESK, pads: [0] };

  it('the controller to player one sends the keyboard to player two: the other way to play', () => {
    const moved = moveDevice(twoPlayerDefault(withPad)!, 0, 0, withPad);
    expect(seats(moved)).toEqual([{ ...none, mouse: true, gamepad: 0 }, { ...none, keyboard: true }]);
  });

  it('and the keyboard back to player one sends the controller back: the default again', () => {
    const start = twoPlayerDefault(withPad)!;
    expect(moveDevice(moveDevice(start, 0, 0, withPad), 'keyboard', 0, withPad)).toEqual(start);
  });

  it('the mouse and the touch screen do not move', () => {
    const setup = twoPlayerDefault(withPad)!;
    expect(moveDevice(setup, 'mouse', 1, withPad)).toBe(setup);
    const phone = { ...PHONE, pads: [0] };
    const onPhone = twoPlayerDefault(phone)!;
    expect(moveDevice(onPhone, 'touch', 1, phone)).toBe(onPhone);
    // ...and the controller cannot leave player two with nothing.
    expect(moveDevice(onPhone, 0, 0, phone)).toBe(onPhone);
  });

  it('a controller given to a player who has one swaps them', () => {
    const here = present({ pads: [0, 1] });
    expect(seats(moveDevice(twoPlayerDefault(here)!, 0, 1, here))).toEqual([{ ...none, gamepad: 1 }, { ...none, gamepad: 0 }]);
  });

  it('a spare controller takes a seat, and the one that was there is spare', () => {
    const here = present({ pads: [0, 1, 2] });
    const moved = moveDevice(twoPlayerDefault(here)!, 2, 1, here);
    expect(seats(moved)).toEqual([{ ...none, gamepad: 0 }, { ...none, gamepad: 2 }]);
    expect(ownerOf(moved, 1)).toBeNull();
  });

  it('the keyboard leaving a player with nothing is refused, unless a spare controller can take its place', () => {
    const setup = twoPlayerDefault(DESK)!;
    expect(moveDevice(setup, 'keyboard', 0, DESK)).toBe(setup);
    expect(moveDevice(setup, 'keyboard', 1, DESK)).toBe(setup);
  });

  it('every way to play can be reached by moving things, and every move keeps the rules', () => {
    for (const here of [DESK, withPad, { ...DESK, pads: [0, 1] }, present({ pads: [0, 1] }), present({ keyboard: true, pads: [3] }), { ...PHONE, pads: [0] }, present({ touch: true, keyboard: true, pads: [0, 1] }), { ...DESK, pads: [0, 1, 2] }]) {
      const choices = twoPlayerChoices(here);
      expect(choices[0]).toEqual(twoPlayerDefault(here));
      const reached = new Map<string, PlaySetup>([[JSON.stringify(choices[0]), choices[0]!]]);
      const queue = [choices[0]!];
      for (let setup = queue.shift(); setup; setup = queue.shift()) {
        for (const device of ['keyboard', 'mouse', 'touch', ...here.pads] as const) {
          for (const to of [0, 1] as const) {
            const next = moveDevice(setup, device, to, here);
            expect(setupProblems(next)).toEqual([]);
            const key = JSON.stringify(next);
            if (reached.has(key)) continue;
            reached.set(key, next);
            queue.push(next);
          }
        }
      }
      expect([...reached.keys()].sort(), JSON.stringify(here)).toEqual(choices.map((each) => JSON.stringify(each)).sort());
    }
  });

  it('the one-controller computer has exactly the default and the other way round... and the keyboard with the controller', () => {
    expect(twoPlayerChoices(withPad).map(seats)).toEqual([
      [{ ...none, keyboard: true, mouse: true }, { ...none, gamepad: 0 }],
      [{ ...none, mouse: true }, { ...none, keyboard: true, gamepad: 0 }],
      [{ ...none, mouse: true, gamepad: 0 }, { ...none, keyboard: true }],
    ]);
  });
});

describe('things plugged in and taken away', () => {
  it('a controller that goes takes nothing else with it, and its player is given the keyboard', () => {
    const before = twoPlayerDefault({ ...DESK, pads: [0] })!;
    expect(seats(withPresent(before, DESK))).toEqual([{ ...none, mouse: true }, { ...none, keyboard: true }]);
  });

  it('with nothing to give back, two cannot play', () => {
    expect(withPresent(twoPlayerDefault({ ...PHONE, pads: [0] })!, PHONE)).toBeNull();
  });

  it('a new controller goes to whoever has none', () => {
    const chosen = moveDevice(twoPlayerDefault({ ...DESK, pads: [0] })!, 0, 0, { ...DESK, pads: [0] });
    expect(seats(withPresent(chosen, { ...DESK, pads: [0, 1] }))).toEqual([{ ...none, mouse: true, gamepad: 0 }, { ...none, keyboard: true, gamepad: 1 }]);
    // A third is spare.
    const three = withPresent(chosen, { ...DESK, pads: [0, 1, 2] })!;
    expect(ownerOf(three, 2)).toBeNull();
  });

  it('a keyboard found on a phone goes to player one, who keeps the screen', () => {
    const before = twoPlayerDefault({ ...PHONE, pads: [0] })!;
    expect(seats(withPresent(before, { ...PHONE, keyboard: true, pads: [0] }))).toEqual([{ ...none, keyboard: true, touch: 'whole' }, { ...none, gamepad: 0 }]);
  });

  it('a half each stays a half each', () => {
    const halves = sharedTouch(PHONE)!;
    expect(withPresent(halves, { ...PHONE, pads: [0] })).toEqual({ players: 2, devices: [{ ...none, touch: 'first' }, { ...none, gamepad: 0, touch: 'second' }] });
  });
});

describe('a setup kept and read back', () => {
  it('comes back the same', () => {
    for (const setup of [ONE_PLAYER, twoPlayerDefault(DESK)!, sharedTouch(PHONE)!, twoPlayerDefault({ ...DESK, pads: [1, 3] })!]) expect(readSetup(JSON.parse(JSON.stringify(setup)))).toEqual(setup);
  });

  it('is nothing if it is not one, or breaks a rule', () => {
    const bad: unknown[] = [null, 3, {}, { players: 2, devices: [] }, { players: 3, devices: [none] }, { players: 2, devices: [{ ...none, keyboard: true }, { ...none, mouse: true }] }, { players: 1, devices: [{ ...none, gamepad: -1 }] }, { players: 1, devices: [{ ...none, touch: 'half' }] }];
    for (const value of bad) expect(readSetup(value)).toBeNull();
  });
});
