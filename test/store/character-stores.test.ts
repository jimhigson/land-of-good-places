import { beforeEach, describe, expect, it } from 'vitest';
import { CharacterStore, ParkSession, gameStore, parkSession, stateFromSave, type GameState, type PurchaseSpec } from '../../src/state';
import type { SaveFile } from '../../src/state/save.ts';

/**
 * **Two children, two stores, one park.**
 *
 * The store used to hold one character and the park's clock and pause in one
 * object. Now each child has a `CharacterStore` and they share a
 * `ParkSession`. These hold the two halves of that to account:
 *
 * - **what is hers is hers alone**: nothing one child does to her store shows
 *   in the other's, and no object is shared between them that could make it;
 * - **what is the park's is one thing**: both stores show the same clock, pause
 *   and overlay, the very same object where there is one, whichever store was
 *   asked to change it.
 *
 * And the third thing, which is what lets 250 old call sites stay as they are:
 * **`gameStore` still answers exactly as it did**. Its `get()` is one object,
 * with `paused`, `debugOverlay` and `world` on it like any other field.
 */

const DUCK: PurchaseSpec = { id: 'toy.duck', kind: 'toy', displayName: 'Duck', icon: 'gift', category: 'toy', shopId: 'toy', price: 0, carryable: false };
const CROWN: PurchaseSpec = { id: 'hat.crown', kind: 'hat', displayName: 'Crown', icon: 'gift', category: 'hat', shopId: 'hat', price: 0, carryable: true };

/** A save with a clock and a character in it, and as little else as a real one may have. */
function saveOf(name: string, world: { timeOfDay: number; dayCount: number; lightsOn: boolean }): SaveFile {
  return { v: 2, at: 1, purchases: 0, game: { player: { name }, world }, flags: { createdCharacter: true } };
}

/** Lets the store's coalesced notification run. */
const settle = (): Promise<void> => new Promise((resolve) => queueMicrotask(resolve));

/** How many times a store's subscribers were told, not counting the call `subscribe` itself makes. */
function countTold(store: CharacterStore): { readonly told: number } {
  let told = -1;
  store.subscribe(() => {
    told += 1;
  });
  return {
    get told() {
      return told;
    },
  };
}

describe('two stores in one park', () => {
  let session: ParkSession;
  let one: CharacterStore;
  let two: CharacterStore;

  beforeEach(() => {
    session = new ParkSession();
    one = new CharacterStore(session);
    two = new CharacterStore(session, 'guest');
  });

  it('keep each child\u2019s things apart', () => {
    one.setPlayerName('Bea');
    one.earn(70);
    one.buy(DUCK);
    const crown = one.buy(CROWN);
    if (crown.outcome !== 'kept') throw new Error('the crown was not kept');
    one.setWornHat(crown.item.uid);
    one.setFacePaint('tiger');
    one.setSplashPoints(12, 12);

    const hers = two.get();
    expect(hers.player.name).not.toBe('Bea');
    expect(hers.money).toBe(500);
    expect(hers.inventory).toEqual([]);
    expect(hers.collection).toEqual({});
    expect(hers.wornHatUid).toBeNull();
    expect(hers.carriedUid).toBeNull();
    expect(hers.player.facePaint).toBeNull();
    expect(hers.splashPoints).toBe(0);
    expect(two.purchases).toBe(0);
    // The control: all of that did happen, to the one it was done to.
    expect(one.get()).toMatchObject({ money: 570, wornHatUid: crown.item.uid, splashPoints: 12, player: { name: 'Bea', facePaint: 'tiger' } });
    expect(one.get().inventory).toHaveLength(2);
    expect(one.purchases).toBe(2);
  });

  it('share no object that is one child\u2019s', () => {
    const a = one.get();
    const b = two.get();
    expect(a).not.toBe(b);
    expect(a.player).not.toBe(b.player);
    expect(a.inventory).not.toBe(b.inventory);
    expect(a.collection).not.toBe(b.collection);
    expect(a.player.hatColours).not.toBe(b.player.hatColours);
    expect(a.player.shirtDesigns).not.toBe(b.player.shirtDesigns);
  });

  it('mint their own uids, so the second child\u2019s first thing is her #1', () => {
    one.buy(DUCK);
    one.buy(DUCK);
    const hers = two.buy(DUCK);
    expect(hers).toMatchObject({ outcome: 'kept', item: { uid: 'toy.duck#1' } });
  });

  it('do not wake each other, or count each other\u2019s changes', async () => {
    const first = countTold(one);
    const second = countTold(two);
    const before = two.revision;

    one.buy(DUCK);
    await settle();

    expect(first.told).toBe(1);
    expect(second.told, 'her sister shopping is no news to her HUD').toBe(0);
    expect(two.revision, 'nor a reason to save her').toBe(before);
  });

  it('show one pause, whichever store was asked', () => {
    expect(one.get().paused).toBe(false);
    expect(two.get().paused).toBe(false);

    two.setPaused(true);
    expect(one.get().paused).toBe(true);
    expect(two.get().paused).toBe(true);
    expect(session.paused).toBe(true);

    one.setPaused(false);
    expect(two.get().paused).toBe(false);
    expect(session.paused).toBe(false);
  });

  it('show one debug overlay', () => {
    one.toggleDebugOverlay();
    expect(two.get().debugOverlay).toBe(true);
    two.toggleDebugOverlay();
    expect(one.get().debugOverlay).toBe(false);
  });

  it('show one clock: the session\u2019s own object, in both', () => {
    expect(one.get().world).toBe(session.world);
    expect(two.get().world).toBe(session.world);

    one.setTimeOfDay(0.62, 3, true);
    expect(two.get().world).toEqual({ timeOfDay: 0.62, dayCount: 3, lightsOn: true });
    expect(two.gameTime()).toEqual({ day: 3, timeOfDay: 0.62 });
    expect(one.get().world, 'still the one object, written in place').toBe(session.world);
  });

  it('are both told when the park changes, once each', async () => {
    const first = countTold(one);
    const second = countTold(two);
    const revisions = [one.revision, two.revision];

    one.setPaused(true);
    await settle();
    expect([first.told, second.told]).toEqual([1, 1]);
    expect([one.revision, two.revision]).toEqual([revisions[0]! + 1, revisions[1]! + 1]);

    // The clock ticking on within the minute wakes nobody, as it never did.
    one.setTimeOfDay(session.world.timeOfDay + 0.0001, session.world.dayCount, session.world.lightsOn);
    await settle();
    expect([first.told, second.told]).toEqual([1, 1]);

    // The lights coming on is news to both.
    one.setTimeOfDay(session.world.timeOfDay, session.world.dayCount, true);
    await settle();
    expect([first.told, second.told]).toEqual([2, 2]);
  });

  it('asking for the pause it already has tells nobody', async () => {
    const first = countTold(one);
    const before = one.revision;
    one.setPaused(false);
    await settle();
    expect(first.told).toBe(0);
    expect(one.revision).toBe(before);
  });

  it('a store that has left the park no longer hears of it', () => {
    const before = two.revision;
    two.dispose();
    one.setPaused(true);
    expect(two.revision).toBe(before);
    expect(one.get().paused).toBe(true);
  });
});

describe('loading a game into a shared park', () => {
  it('a host\u2019s save sets the park\u2019s clock, and starts it running', () => {
    const session = new ParkSession();
    const host = new CharacterStore(session);
    const guest = new CharacterStore(session, 'guest');
    const world = session.world;
    host.setPaused(true);
    host.toggleDebugOverlay();

    host.hydrate(saveOf('Eleri', { timeOfDay: 0.44, dayCount: 9, lightsOn: false }));

    expect(session.world, 'the same object, written in place').toBe(world);
    expect(guest.get().world).toEqual({ timeOfDay: 0.44, dayCount: 9, lightsOn: false });
    expect(host.get().paused).toBe(false);
    expect(host.get().debugOverlay).toBe(false);
    expect(host.get().world).toBe(world);
  });

  it('a host\u2019s save with no clock in it is a new park\u2019s first morning', () => {
    const host = new CharacterStore();
    const fresh = { ...new CharacterStore().get().world };
    host.setTimeOfDay(0.9, 4, true);
    host.hydrate({ v: 2, at: 1, purchases: 0, game: { player: { name: 'Eleri' } }, flags: {} });
    expect(host.get().world).toEqual(fresh);
  });

  it('a guest\u2019s save leaves the park\u2019s clock and pause alone, and tells only her own subscribers', async () => {
    const session = new ParkSession();
    const host = new CharacterStore(session);
    const guest = new CharacterStore(session, 'guest');
    host.hydrate(saveOf('Eleri', { timeOfDay: 0.44, dayCount: 9, lightsOn: false }));
    host.setPaused(true);
    await settle();
    const hostTold = countTold(host);
    const hostRevision = host.revision;

    guest.hydrate(saveOf('Wren', { timeOfDay: 0.86, dayCount: 7, lightsOn: true }));
    await settle();

    expect(guest.get().player.name).toBe('Wren');
    expect(guest.get().world).toEqual({ timeOfDay: 0.44, dayCount: 9, lightsOn: false });
    expect(guest.get().paused).toBe(true);
    expect(hostTold.told).toBe(0);
    expect(host.revision).toBe(hostRevision);
  });

  it('a guest is saved with her own park\u2019s clock, a host with the session\u2019s', () => {
    const session = new ParkSession();
    const host = new CharacterStore(session);
    const guest = new CharacterStore(session, 'guest');
    host.hydrate(saveOf('Eleri', { timeOfDay: 0.44, dayCount: 9, lightsOn: false }));
    guest.hydrate(saveOf('Wren', { timeOfDay: 0.86, dayCount: 7, lightsOn: true }));
    host.setTimeOfDay(0.5, 10, false);

    expect(host.savedGame().world).toEqual({ timeOfDay: 0.5, dayCount: 10, lightsOn: false });
    expect(host.savedGame().world, 'aliased, not copied: the autosave allocates no clock').toBe(session.world);
    expect(guest.savedGame().world).toEqual({ timeOfDay: 0.86, dayCount: 7, lightsOn: true });
    // A child made as a guest has never had a park of her own: hers starts at its first morning.
    expect(new CharacterStore(session, 'guest').savedGame().world).toEqual({ ...new ParkSession().world });
  });

  it('a host\u2019s load is one change to a guest\u2019s store too, since her clock moved', async () => {
    const session = new ParkSession();
    const host = new CharacterStore(session);
    const guest = new CharacterStore(session, 'guest');
    const guestTold = countTold(guest);
    const revisions = [host.revision, guest.revision];

    host.hydrate(saveOf('Eleri', { timeOfDay: 0.44, dayCount: 9, lightsOn: false }));
    await settle();

    expect(host.revision, 'one change, as a load always was').toBe(revisions[0]! + 1);
    expect(guest.revision).toBe(revisions[1]! + 1);
    expect(guestTold.told).toBe(1);
  });
});

describe('gameStore, as everything has always used it', () => {
  beforeEach(() => {
    gameStore.setPaused(false);
  });

  it('is player one\u2019s store in this page\u2019s park', () => {
    expect(gameStore).toBeInstanceOf(CharacterStore);
    expect(gameStore.get().world).toBe(parkSession.world);
    gameStore.setPaused(true);
    expect(parkSession.paused).toBe(true);
    parkSession.setPaused(false);
    expect(gameStore.get().paused).toBe(false);
  });

  it('hands back one state object, whatever changes: nothing is made per call', () => {
    const state = gameStore.get();
    gameStore.setPaused(true);
    gameStore.setTimeOfDay(0.3, 1, false);
    gameStore.earn(1);
    expect(gameStore.get()).toBe(state);
    expect(gameStore.get().world).toBe(state.world);
    // A reader that kept the object sees the park as it is now, not as it was.
    expect(state.paused).toBe(true);
    expect(state.world.timeOfDay).toBe(0.3);
  });

  it('still has paused, debugOverlay and world as fields of its state', () => {
    const state: Readonly<GameState> = gameStore.get();
    gameStore.setPaused(true);
    expect(Object.keys(state)).toEqual(expect.arrayContaining(['paused', 'debugOverlay', 'world', 'player', 'inventory']));
    // A copy, a spread and a serialisation all find them, as they would a plain field.
    expect({ ...state }.paused).toBe(true);
    expect(JSON.parse(JSON.stringify(state))).toMatchObject({ paused: true, debugOverlay: false, world: { ...parkSession.world } });
    expect(structuredClone(state).paused).toBe(true);
  });

  it('keeps its state in V8\u2019s fast shape, so reading it every frame costs what it did', async () => {
    // `gameStore.get()` is read by about 250 call sites, some every frame. The
    // two park flags on it are accessors, and the obvious way to write them
    // (getters in the object literal) makes V8 keep the whole object as a hash
    // table: measured on Node 26, 35 ns for a `get()` and four reads against
    // 0.5 ns, on every field, her purse and inventory included. Nothing in the
    // language can see that, so this asks V8.
    const { setFlagsFromString } = await import('node:v8');
    setFlagsFromString('--allow-natives-syntax');
    const hasFastProperties = new Function('o', 'return %HasFastProperties(o)') as (o: object) => boolean;

    // Controls on the instrument: it can say yes, and it can say no.
    expect(hasFastProperties({ a: 1, b: 2 })).toBe(true);
    const table: Record<string, number> = {};
    for (let i = 0; i < 3000; i += 1) table[`key${i}`] = i;
    expect(hasFastProperties(table)).toBe(false);

    expect(hasFastProperties(gameStore.get())).toBe(true);
    // And after a load, which makes the state afresh; and on a slot card's.
    const loaded = new CharacterStore(new ParkSession());
    loaded.hydrate(saveOf('Wren', { timeOfDay: 0.86, dayCount: 7, lightsOn: true }));
    expect(hasFastProperties(loaded.get())).toBe(true);
    expect(hasFastProperties(stateFromSave(saveOf('Wren', { timeOfDay: 0.86, dayCount: 7, lightsOn: true })))).toBe(true);
  });

  it('counts a pause as one change and tells its subscribers once, as before', async () => {
    const told = countTold(gameStore);
    const before = gameStore.revision;
    gameStore.setPaused(true);
    await settle();
    expect(gameStore.revision).toBe(before + 1);
    expect(told.told).toBe(1);
  });

  it('is not touched by a slot card being read', () => {
    gameStore.setPaused(true);
    gameStore.setTimeOfDay(0.25, 6, false);
    const name = gameStore.get().player.name;

    const card = stateFromSave(saveOf('Wren', { timeOfDay: 0.86, dayCount: 7, lightsOn: true }));

    expect(card.player.name).toBe('Wren');
    expect(card.world, 'the card shows its own save\u2019s clock').toEqual({ timeOfDay: 0.86, dayCount: 7, lightsOn: true });
    expect(card.paused).toBe(false);
    expect(gameStore.get().player.name).toBe(name);
    expect(gameStore.get().paused).toBe(true);
    expect({ ...parkSession.world }).toEqual({ timeOfDay: 0.25, dayCount: 6, lightsOn: false });
  });

  it('a store made with no park has one of its own', () => {
    const alone = new CharacterStore();
    alone.setPaused(true);
    alone.setTimeOfDay(0.9, 40, true);
    expect(gameStore.get().paused).toBe(false);
    expect(parkSession.world.dayCount).not.toBe(40);
  });
});
