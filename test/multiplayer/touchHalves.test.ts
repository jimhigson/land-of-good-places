import { describe, expect, it } from 'vitest';
import type { PointerView } from '../../src/core/input/PointerControls';
import { fingersAreHers, playersFromLink, playersFromSetup, splitForTwo, touchAlone } from '../../src/game/session/deviceSplit';
import { mayPause } from '../../src/game/session/pauseForAll';
import { PointerViews } from '../../src/game/session/pointerViews';
import { sharedTouch, twoPlayerDefault } from '../../src/game/setup/playSetup';
import type { GameViews } from '../../src/game/views/GameViews';
import { pointerRig } from '../input/pointerRig';

/**
 * **The glass with two players** (`mp/s2-touch`): whose a finger is, who has
 * buttons on the screen, and whose pause is whose.
 *
 * Seen red, 1 Jan 2027, each by breaking its clause:
 * - `fingerAt` answering as `viewAt` does: "expected [ 'p2 tap 0.00,0.00' ] to deeply equal []".
 * - `holds` true for player one's hop button only (as `Game` had it): "expected [] to deeply equal [ 'p2 steer 0.00,0.00' ]".
 * - `touch: choice.touch !== null` taken out of `playersFromSetup`: "expected true to be false".
 * - `mayPause` without the claim clause: "expected true to be false".
 */

const machine = { mouse: true, gamepads: 0 };

describe('which child has the glass', () => {
  it('a link for a half each gives both children their fingers, and player two nothing else', () => {
    const [one, two] = playersFromLink('?players=2&p2=touch', machine)!;
    expect(fingersAreHers(one!)).toBe(true);
    expect(fingersAreHers(two!)).toBe(true);
    expect(touchAlone(two!)).toBe(true);
    expect(touchAlone(one!)).toBe(false);
  });

  it('beside a child with the keyboard or a controller, the glass is player one’s alone', () => {
    for (const asked of ['keyboard', 'pad0', 'pad1'] as const) {
      const [one, two] = splitForTwo(machine, asked);
      expect(fingersAreHers(one)).toBe(true);
      expect(fingersAreHers(two)).toBe(false);
      expect(touchAlone(two)).toBe(false);
    }
  });

  it('the start screen’s answer says so too: a phone shared by touch, and a phone with one controller', () => {
    const phone = { keyboard: false, mouse: false, touch: true, pads: [] as number[] };
    const halves = playersFromSetup(sharedTouch(phone)!)!;
    expect(touchAlone(halves[0])).toBe(true);
    expect(touchAlone(halves[1])).toBe(true);

    const withPad = playersFromSetup(twoPlayerDefault({ ...phone, pads: [0] })!)!;
    const padChild = withPad.find((devices) => devices.gamepad !== false)!;
    const glassChild = withPad.find((devices) => devices.gamepad === false)!;
    expect(fingersAreHers(padChild)).toBe(false);
    expect(fingersAreHers(glassChild)).toBe(true);
  });

  it('devices that do not say are hers to touch, as every player’s were', () => {
    expect(fingersAreHers({ keyboard: true, mouse: true, gamepad: 'first' })).toBe(true);
  });
});

/** The rig's 400 by 800, split across: player one the top, player two the bottom. */
const TOP: PointerView = { owner: 0, left: 0, top: 0, width: 400, height: 400 };
const BOTTOM: PointerView = { owner: 1, left: 0, top: 400, width: 400, height: 400 };
const viewAt = (_x: number, y: number): PointerView | null => (y < 400 ? TOP : BOTTOM);

describe('a finger on the half of a child who has none of the glass', () => {
  const fingerAt = (x: number, y: number): PointerView | null => {
    const view = viewAt(x, y);
    return view && view.owner === 0 ? view : null;
  };

  it('is nobody’s: no tap, and player one’s own half still taps', () => {
    const { canvas, said, tap, done } = pointerRig({ owners: true, controls: { viewAt, fingerAt } });
    tap(canvas, 1, 200, 600);
    expect(said).toEqual([]);
    tap(canvas, 2, 200, 200);
    expect(said).toEqual(['p1 tap 0.00,0.00']);
    done();
  });

  it('PointerViews asks the sessions whose the glass is', () => {
    const rects = [
      { x: 0, y: 0, width: 400, height: 400 },
      { x: 0, y: 400, width: 400, height: 400 },
    ];
    const views = { count: 2, at: (i: number) => ({ rect: rects[i]! }), angledOwner: () => -1 } as unknown as GameViews;
    const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0 }) } as unknown as HTMLCanvasElement;
    const pad = new PointerViews(canvas, () => views, (owner) => owner === 0);
    expect(pad.fingerAt(200, 600)).toBeNull();
    expect(pad.fingerAt(200, 200)?.owner).toBe(0);
    // The wheel and the mouse still ask whose picture it is.
    expect(pad.viewAt(200, 600)?.owner).toBe(1);
    const halves = new PointerViews(canvas, () => views);
    expect(halves.options.fingerAt!(200, 600)?.owner).toBe(1);
  });
});

describe('a half each: the hop button held in her own half steers her', () => {
  it('player two’s own button, and a finger on her park', () => {
    const hops = [new EventTarget(), new EventTarget()];
    // What `PlayerHalves.holds` answers: any child's hop button.
    const holds = (target: EventTarget | null): boolean => hops.includes(target as EventTarget);
    const { canvas, said, send, done } = pointerRig({ owners: true, controls: { viewAt, holds } });
    send('pointerdown', hops[1]!, 1, 380, 780);
    send('pointerdown', canvas, 2, 200, 600);
    expect(said).toEqual(['p2 steer 0.00,0.00']);
    // Player one, meanwhile, taps in her own half and walks.
    send('pointerdown', canvas, 3, 200, 200);
    send('pointerup', canvas, 3, 200, 200);
    expect(said).toEqual(['p2 steer 0.00,0.00', 'p1 tap 0.00,0.00']);
    send('pointerup', canvas, 2, 200, 600);
    send('pointerup', hops[1]!, 1, 380, 780);
    expect(said.at(-1)).toBe('p2 steer ends');
    done();
  });
});

describe('a second child’s pause is the park’s', () => {
  const free = { screen: { controlsTaken: false, claim: null }, wiping: false, unseen: false };
  type Asked = Parameters<typeof mayPause>[0];

  it('she may pause on foot with nothing of hers up', () => {
    expect(mayPause(free as Asked, true)).toBe(true);
  });

  it('not where player one could not, under her own panel, on a ride, behind her iris or off the screen', () => {
    expect(mayPause(free as Asked, false)).toBe(false);
    expect(mayPause({ ...free, screen: { controlsTaken: true, claim: null } } as Asked, true)).toBe(false);
    expect(mayPause({ ...free, screen: { controlsTaken: false, claim: {} } } as unknown as Asked, true)).toBe(false);
    expect(mayPause({ ...free, wiping: true } as Asked, true)).toBe(false);
    expect(mayPause({ ...free, unseen: true } as Asked, true)).toBe(false);
  });
});
