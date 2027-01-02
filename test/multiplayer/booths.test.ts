import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { IsoCamera } from '../../src/core/IsoCamera';
import type { BoothsHost } from '../../src/game/stalls/booths';
import type { MiniGame, MiniGameContext } from '../../src/minigames/types';
import type { CharacterStore } from '../../src/state/store';
import type { Actor } from '../../src/world/players';

/**
 * **A curtain game is the child's who went in** (`game/stalls/booths.ts`):
 * with two players each has a host of her own, played from her own controls
 * and her own saved character, and the same booth is first come, first
 * served. The real `Booths` and the real `MiniGameHost`, with a game that
 * only records what it is handed; no park and nothing drawn.
 *
 * **Seen red** (1 Jan 2027), each by taking its clause out: a second child's
 * game built round player one's store ("it is built round her own saved
 * character: expected [ { whose: +0 } ] to deeply equal [ { whose: 1 } ]");
 * the booth not refused while the other child is in it ("player one is not
 * let into the same booth: expected 1 to be +0"); her controls not taken for
 * it ("nothing in the park is hers to press: expected false to be true"); a
 * ride's booth offered to every child ("a booth that sells a ride is not
 * every child's here: expected true to be false"); with one player, player
 * one's host given a half ("expected { size: [Function size], …(6) } to be
 * undefined") and her controls silenced for her game ("expected 1 to be +0");
 * a booth not player one's until her curtain closes ("but the booth is hers
 * already: expected null to be { index: +0, …(2) }"); player one's game
 * running on under the real pause ("her game stands still: expected 2 to be
 * 1"); a child in a game left standing in the park ("she is in the booth,
 * not standing at it in the park: expected false to be true").
 */

let Booths: typeof import('../../src/game/stalls/booths').Booths;
let MiniGameHost: typeof import('../../src/minigames/MiniGameHost').MiniGameHost;
let SessionScreen: typeof import('../../src/game/session/SessionScreen').SessionScreen;
let Screens: typeof import('../../src/core/input/Screens').Screens;

beforeAll(async () => {
  const HEADLESS_DOM = '../../scripts/headless-dom.mjs';
  await import(/* @vite-ignore */ HEADLESS_DOM);
  ({ Booths } = await import('../../src/game/stalls/booths'));
  ({ MiniGameHost } = await import('../../src/minigames/MiniGameHost'));
  ({ SessionScreen } = await import('../../src/game/session/SessionScreen'));
  ({ Screens } = await import('../../src/core/input/Screens'));
});

/** What a game was started with, and whether it is still up. */
interface Played {
  readonly built: (CharacterStore | undefined)[];
  readonly contexts: MiniGameContext[];
  disposed: number;
}

function game(id: string, played: Played): MiniGame {
  return {
    id,
    title: id,
    scene: {} as MiniGame['scene'],
    camera: {} as MiniGame['camera'],
    init: (context) => void played.contexts.push(context),
    update: () => undefined,
    resize: () => undefined,
    dispose: () => void (played.disposed += 1),
  };
}

/** Controls that press nothing but what is put in `pressed`, and count how often they were silenced. */
function controls() {
  const pressed = new Set<string>();
  return {
    pressed,
    silenced: 0,
    isDown: () => false,
    justPressed: (action: string) => pressed.has(action),
    gamepadFrame: null,
    mouseInUse: false,
    silence() {
      this.silenced += 1;
    },
  };
}

function rig(players: 1 | 2) {
  const played: Played = { built: [], contexts: [], disposed: 0 };
  const stall = (id: string, withGame: boolean) => ({
    definition: { id, accent: 0xff00ff, ...(withGame && { create: async (store?: CharacterStore) => (played.built.push(store), game(id, played)) }) },
  });
  const stalls = {
    // The wheel's booth sells a ride, whatever else is behind it: its ride's to say whose it is.
    stalls: [stall('dodgems', true), stall('waterFight', true), stall('wheel', true), stall('sign', false)],
    forEveryone: null as ((id: string) => boolean) | null,
    playedBy: null as ((id: string) => Actor | null) | null,
  };
  /** Player one at a booth's door, on her way in (`Game.intoBooth`): set by the test as the game would. */
  const door = { goingIn: false };
  /** The real pause, and the page's button for it. */
  const pause = { on: false };
  const button = { pauseInstead: null as (() => boolean) | null };
  const engine = { width: 1280, height: 720, aspect: 16 / 9, renderer: {}, onResize: () => () => undefined };
  const session = (index: number) => {
    const screen = new SessionScreen({ wipe: null, wiping: false });
    screen.pane = document.createElement('div');
    if (index > 0) screen.buttons = new Screens({ focus: false });
    return {
      index,
      input: controls(),
      screen,
      store: { whose: index } as unknown as CharacterStore,
      hint: 'keyboard' as const,
      devices: { keyboard: index > 0, mouse: index === 0, gamepad: false as const },
      view: { rect: { x: index * 640, y: 0, width: 640, height: 720 } },
      tapNavigator: { cancel: () => undefined, walkFor: () => undefined },
      camera: new IsoCamera(),
      player: {
        position: new Vector3(),
        facing: 0,
        away: false,
        setAway(away: boolean) {
          this.away = away;
        },
      },
      parade: { group: { visible: true } },
    };
  };
  const all = players === 2 ? [session(0), session(1)] : [session(0)];
  const actors = all.map((one) => ({ index: one.index, player: { riding: false }, store: one.store }) as unknown as Actor);
  const first = new MiniGameHost({ engine: engine as never, input: all[0]!.input as never, uiRoot: document.createElement('div'), stalls: stalls.stalls as never, touch: false });
  const host = {
    engine,
    world: { stalls, sellsARide: (id: string) => id === 'wheel', players: { at: (i: number) => actors[i] ?? null } },
    sessions: { all, shared: players === 2, first: all[0], at: (i: number) => all[i] ?? null },
    views: { split: players === 2 },
    first,
    touch: false,
    paused: () => pause.on,
    goingIn: () => door.goingIn,
    setPaused: (on: boolean) => void (pause.on = on),
    controls: button,
  } as unknown as BoothsHost;
  return { booths: new Booths(host), first, all, actors, stalls, played, door, pause, button };
}

/** Frames until the curtain has closed and the game behind it has started, with the factory's promise let through. */
async function frames(step: () => void, seconds: number): Promise<void> {
  for (let t = 0; t < seconds; t += 1 / 30) {
    step();
    await Promise.resolve();
  }
}

describe('with two players, a curtain game for each', () => {
  it('a second child goes in: her own host, her own saved character, her own controls, and nothing of player one\'s', async () => {
    const { booths, first, all, actors, stalls, played } = rig(2);
    expect(booths.each).toBe(true);
    expect(stalls.forEveryone?.('dodgems'), 'a booth with a game is every child\'s').toBe(true);
    expect(stalls.forEveryone?.('wheel'), 'a booth that sells a ride is not every child\'s here').toBe(false);
    expect(stalls.forEveryone?.('sign'), 'nor one with nothing behind it').toBe(false);
    expect(first.place, 'player one\'s host has her half').toBeDefined();

    let ones = 0;
    booths.enter('dodgems', actors[1], () => (ones += 1));
    expect(ones, 'not by player one\'s way in').toBe(0);
    expect(booths.at(1)?.active, 'her curtain is not closing yet').toBe(false);
    expect(first.active, 'player one\'s host is not started').toBe(false);
    expect(stalls.playedBy?.('dodgems'), 'but the booth is hers already').toBe(actors[1]);
    // Her own camera comes in on her at the door first (`session/doorShot.ts`), and she does not walk meanwhile.
    const own = all[1]!.camera.targetZoom;
    booths.control(0.35);
    expect(booths.at(1)?.active).toBe(false);
    expect(all[1]!.camera.targetZoom, 'close on her').toBeGreaterThan(own);
    expect(all[1]!.screen.controlsTaken).toBe(true);
    booths.control(0.36);
    expect(booths.at(1)?.active, 'and then her curtain').toBe(true);

    // The same booth is first come, first served; another is free.
    booths.enter('dodgems', undefined, () => (ones += 1));
    expect(ones, 'player one is not let into the same booth').toBe(0);
    booths.enter('waterFight', actors[0], () => (ones += 1));
    expect(ones, 'but into another').toBe(1);

    await frames(() => booths.control(1 / 30), 3);
    expect(played.built, 'it is built round her own saved character').toEqual([all[1]!.store]);
    const [context] = played.contexts;
    expect(context?.store).toBe(all[1]!.store);
    expect(context?.buttons, 'its buttons are moved about by her controls').toBe(all[1]!.screen.buttons);
    expect(context?.hands?.keyboard, 'the keyboard is hers').toBe(true);
    expect(all[1]!.screen.controlsTaken, 'nothing in the park is hers to press').toBe(true);
    expect(all[1]!.screen.ownShot, 'and her half is her own').toBe(true);
    expect(all[1]!.player.away, 'she is in the booth, not standing at it in the park').toBe(true);
    expect(all[1]!.parade.group.visible, 'and her pets went in with her').toBe(false);
    expect(all[0]!.player.away).toBe(false);
    expect(all[0]!.screen.controlsTaken, 'player one plays on').toBe(false);
    expect(all[0]!.input.silenced).toBe(0);

    // She leaves by her own back button: the park is hers again.
    all[1]!.input.pressed.add('cancel');
    booths.control(1 / 30);
    all[1]!.input.pressed.clear();
    await frames(() => booths.control(1 / 30), 3);
    expect(booths.at(1)?.active).toBe(false);
    expect(all[1]!.camera.targetZoom, 'her camera is where she had it').toBeCloseTo(own, 5);
    expect(played.disposed).toBe(1);
    expect(all[1]!.screen.controlsTaken).toBe(false);
    expect(all[1]!.screen.ownShot).toBe(false);
    expect(all[1]!.player.away, 'she is back in the park').toBe(false);
    expect(all[1]!.parade.group.visible).toBe(true);
    expect(stalls.playedBy?.('dodgems')).toBeNull();
  });

  it('player one, in her own: her controls are the game\'s, not her feet\'s', async () => {
    const { booths, first, all } = rig(2);
    first.open('waterFight');
    first.update(1 / 30);
    booths.holdFirst();
    expect(all[0]!.input.silenced, 'she does not walk with what plays her game').toBe(1);
    expect(all[0]!.screen.controlsTaken).toBe(true);
    expect(all[0]!.screen.ownShot).toBe(true);
    expect(all[1]!.screen.controlsTaken, 'the other child plays on').toBe(false);
  });
});

describe('the real pause, with two players', () => {
  it('the page\'s pause button pauses while player one is in a game, and her game stands still with the park', async () => {
    const { booths, first, played, pause, button } = rig(2);
    expect(button.pauseInstead?.(), 'in the park it is left to press menu, as ever').toBe(false);
    first.open('waterFight');
    await frames(() => (first.update(1 / 30), booths.holdFirst()), 3);
    expect(first.hidesPark).toBe(true);
    let updates = 0;
    (first as unknown as { game: MiniGame }).game.update = () => void (updates += 1);
    first.update(1 / 30);
    expect(updates).toBe(1);

    expect(button.pauseInstead?.(), 'in her game the button is the pause itself, not her way out').toBe(true);
    expect(pause.on).toBe(true);
    first.update(1 / 30);
    expect(updates, 'her game stands still').toBe(1);
    expect(first.hidesPark, 'and she is still in it').toBe(true);
    expect(played.disposed).toBe(0);

    expect(button.pauseInstead?.()).toBe(true);
    expect(pause.on, 'pressed again: carry on').toBe(false);
    first.update(1 / 30);
    expect(updates).toBe(2);
  });

  it('with one player the button is only ever menu', () => {
    const { button } = rig(1);
    expect(button.pauseInstead).toBeNull();
  });
});

describe('the same booth, pressed by both close together', () => {
  it('is player one\'s from her press, while she is still walking in at its door', () => {
    const { booths, first, all, actors, door } = rig(2);
    // Her way in: the door's close shot, and her host started when she is at it.
    let started = 0;
    const walkIn = (): void => {
      door.goingIn = true;
    };
    booths.enter('waterFight', actors[0], walkIn);
    expect(first.active, 'her curtain is not closing yet').toBe(false);
    expect(booths.playedBy('waterFight'), 'but the booth is hers already').toBe(actors[0]);

    booths.enter('waterFight', actors[1], () => (started += 1));
    expect(booths.at(1)?.active ?? false, 'the other child is not let in meanwhile').toBe(false);
    booths.enter('dodgems', actors[1], () => (started += 1));
    expect(booths.playedBy('dodgems'), 'but into another').toBe(actors[1]);
    expect(started).toBe(0);

    // She turned away at the door (something else had her first): the booth is free again.
    door.goingIn = false;
    booths.holdFirst();
    expect(booths.playedBy('waterFight')).toBeNull();
    expect(all[0]!.screen.controlsTaken).toBe(false);
  });
});

describe('with one player, nothing is different', () => {
  it('no booth is every child\'s, player one\'s host has the whole screen, and her controls are left alone', async () => {
    const { booths, first, all, stalls } = rig(1);
    expect(booths.each).toBe(false);
    expect(stalls.forEveryone?.('dodgems')).toBe(false);
    expect(first.place).toBeUndefined();
    let ones = 0;
    booths.enter('dodgems', undefined, () => (ones += 1));
    expect(ones, 'her own way in, as ever').toBe(1);
    first.open('dodgems');
    first.update(1 / 30);
    for (let i = 0; i < 90; i += 1) {
      first.update(1 / 30);
      await Promise.resolve();
    }
    expect(first.inside).toBe(true);
    booths.holdFirst();
    booths.control(1 / 30);
    expect(all[0]!.player.away, 'she is not taken out of a park that stands still for her').toBe(false);
    expect(all[0]!.input.silenced).toBe(0);
    expect(all[0]!.screen.controlsTaken).toBe(false);
    expect(booths.at(1)).toBeNull();
  });
});
