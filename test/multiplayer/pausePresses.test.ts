import { beforeEach, describe, expect, it } from 'vitest';
import type { GameAction, InteractFreeAction } from '../../src/core/input/actions';
import { PAUSE_KEY, PausePresses, type PauseControls } from '../../src/game/menus/pausePresses';
import { realPause } from '../../src/game/menus/realPause';
import { gameStore } from '../../src/state';

/** One child's controls for a frame: what she pressed, and whether anything later still hears it. */
class Hands implements PauseControls {
  pressed = new Set<InteractFreeAction>();
  keys = new Set<string>();
  padHeld = new Set<GameAction>();
  hasPad = false;
  swallowed = false;
  get gamepadFrame() {
    return this.hasPad ? { held: this.padHeld } : null;
  }
  justPressed(action: InteractFreeAction): boolean {
    return !this.swallowed && this.pressed.has(action);
  }
  keyJustPressed(code: string): boolean {
    return !this.swallowed && this.keys.has(code);
  }
  takePress(action: InteractFreeAction): void {
    this.pressed.delete(action);
  }
  swallow(): void {
    this.swallowed = true;
  }
  takeAnyPress(): void {}
  /** The next frame: nothing pressed, what is held stays held. */
  next(): void {
    this.pressed.clear();
    this.keys.clear();
    this.swallowed = false;
  }
}

describe('each child has a pause that is only a pause (mp/s3-pause)', () => {
  let one: Hands;
  let two: Hands;
  let presses: PausePresses;
  const frame = (): void => {
    presses.hear();
  };
  const next = (): void => {
    one.next();
    two.next();
  };

  beforeEach(() => {
    gameStore.setPaused(false);
    realPause.by = -1;
    one = new Hands();
    two = new Hands();
    presses = new PausePresses([one, two]);
  });

  it('the keyboard child’s O stops the park from anywhere, names her, and is heard by nothing else', () => {
    two.keys.add(PAUSE_KEY);
    frame();
    expect(gameStore.get().paused).toBe(true);
    expect(realPause.holder).toBe(1);
    expect(two.swallowed).toBe(true);
    expect(one.swallowed).toBe(true);
  });

  it('a pad’s RB stops the park and is not a way out as well', () => {
    one.hasPad = true;
    one.padHeld.add('menu');
    one.pressed.add('menu');
    frame();
    expect(gameStore.get().paused).toBe(true);
    expect(realPause.holder).toBe(0);
    expect(one.pressed.has('menu')).toBe(false);
    // Still held on the next frame: one press, one pause.
    next();
    frame();
    expect(gameStore.get().paused).toBe(true);
  });

  it('Escape in a running park is left to whatever it is the way out of', () => {
    two.pressed.add('menu');
    frame();
    expect(gameStore.get().paused).toBe(false);
    expect(two.swallowed).toBe(false);
    expect(two.justPressed('menu')).toBe(true);
  });

  it('Escape carries on from a pause button’s pause, and leaves nothing: the press is swallowed', () => {
    realPause.toggle(0);
    two.pressed.add('menu');
    two.pressed.add('cancel');
    frame();
    expect(gameStore.get().paused).toBe(false);
    expect(two.justPressed('menu')).toBe(false);
    expect(two.justPressed('cancel')).toBe(false);
  });

  it('while a pause button holds the park no press of anybody’s is for anything', () => {
    realPause.toggle(1);
    one.pressed.add('jump');
    one.pressed.add('cancel');
    frame();
    expect(gameStore.get().paused).toBe(true);
    expect(one.justPressed('cancel')).toBe(false);
    expect(one.justPressed('jump')).toBe(false);
  });

  it('a park something else holds still is not a pause to carry on from, nor to swallow under', () => {
    gameStore.setPaused(true);
    two.keys.add(PAUSE_KEY);
    two.pressed.add('menu');
    frame();
    expect(gameStore.get().paused).toBe(true);
    expect(realPause.holder).toBe(-1);
    expect(two.justPressed('menu')).toBe(true);
  });

  it('RB that is a game’s own (Keeb-Kerb) is left to the game', () => {
    presses = new PausePresses([one, two], (index) => index === 0);
    one.hasPad = true;
    one.padHeld.add('menu');
    one.pressed.add('menu');
    frame();
    expect(gameStore.get().paused).toBe(false);
    expect(one.pressed.has('menu')).toBe(true);
  });

  it('the button in her corner (realPause.press) stops, carries on, and does nothing over a book', () => {
    expect(realPause.press(1)).toBe(true);
    expect(realPause.holder).toBe(1);
    expect(realPause.press(0)).toBe(true);
    expect(gameStore.get().paused).toBe(false);
    gameStore.setPaused(true);
    expect(realPause.press(0)).toBe(false);
    expect(gameStore.get().paused).toBe(true);
  });
});
