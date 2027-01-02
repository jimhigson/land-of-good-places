import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GamepadFrame } from '../../src/core/input/PlayerControls';
import type { GameAction } from '../../src/core/input/actions';
import { inHands, type PlayerHands } from '../../src/core/input/heldStick';
import { markParkPress } from '../../src/core/input/parkPress';
import { createControls as keebControls } from '../../src/minigames/keebKerb/controls';
import { createControls as waterControls } from '../../src/minigames/waterFight/controls';

/**
 * **A press for the park's pause is not also a press in the game under it**
 * (mp/s3-pause, 2 Jan 2027). The Water Fight hears the glass on the window
 * before any button can stop a press, so her press on the pause in her corner
 * was a tap on the grass, and she walked off when the park carried on; and in
 * Keeb-Kerb's cabinet the RB that carried the park on stopped her own game.
 */
const hands: PlayerHands = { keyboard: false, gamepad: false, area: () => ({ left: 0, top: 0, width: 640, height: 720 }) };

/** An element that knows its marks, inside another or not. */
class Thing {
  readonly marks = new Set<string>();
  readonly inside: Thing | null;
  constructor(inside: Thing | null = null) {
    this.inside = inside;
  }
  setAttribute(name: string): void {
    this.marks.add(name);
  }
  closest(selector: string): Thing | null {
    const name = selector.slice(1, -1);
    return this.marks.has(name) ? this : (this.inside?.closest(selector) ?? null);
  }
}
const asElement = (thing: Thing): HTMLElement => thing as unknown as HTMLElement;

describe('a press on the park’s pause (mp/s3-pause)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is in no child’s hands, and one beside it is', () => {
    const button = new Thing();
    markParkPress(asElement(button));
    const at = { clientX: 588, clientY: 53 };
    expect(inHands(hands, { ...at, target: asElement(new Thing(button)) })).toBe(false);
    expect(inHands(hands, { ...at, target: asElement(new Thing()) })).toBe(true);
    // With one player nothing asks.
    expect(inHands(undefined, { ...at, target: asElement(button) })).toBe(true);
  });

  it('is no tap on the Water Fight’s grass', () => {
    const heard = new Map<string, (event: unknown) => void>();
    vi.stubGlobal('window', { addEventListener: (type: string, listener: (event: unknown) => void) => heard.set(type, listener), removeEventListener: () => {} });
    const controls = waterControls(hands);
    const button = new Thing();
    markParkPress(asElement(button));
    const press = (target: Thing): void => heard.get('pointerdown')!({ pointerType: 'mouse', button: 0, clientX: 588, clientY: 53, target });
    press(button);
    expect(controls.pointerPressed).toBe(false);
    press(new Thing());
    expect(controls.pointerPressed).toBe(true);
    controls.dispose();
  });

  it('RB stops Keeb-Kerb’s own game only where there is one player; Start does with two', () => {
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });
    const pad = (...held: GameAction[]): GamepadFrame => ({ x: 0, y: 0, held: new Set(held) });
    const alone = keebControls(false);
    alone.feedPad(pad('menu'));
    expect(alone.takeStart()).toBe(true);
    const two = keebControls(false, true);
    two.feedPad(pad('menu'));
    expect(two.takeStart()).toBe(false);
    two.feedPad(pad('inventory'));
    expect(two.takeStart()).toBe(true);
  });
});
