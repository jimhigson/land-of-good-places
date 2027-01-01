import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveSources } from '../../src/SaveSystem.ts';
import type { SaveFile } from '../../src/state/save.ts';
import type { SaveSlot } from '../../src/state/slots.ts';
import { blankDrawing, packDrawing } from '../../src/state/shirtDrawing.ts';

/**
 * **Two children in one park, each saved to her own card, and neither file any
 * different for it.**
 *
 * Jim, 1 Jan 2027: each child *"picks her own saved character and keeps her
 * own things, saved to her own slot"*, in *"player one's park and clock"*. So
 * a page now has two autosaves, and the worry is every way one could leak into
 * the other: a field written into the wrong file, a field a single-player
 * write has that a two-player write has lost, the host's clock stamped into
 * the guest's park, and the last-played key flipping between the two cards
 * every five seconds.
 *
 * These drive the **real** `SaveSystem`, stores, flags and `writeSave` against
 * a `localStorage` stand-in, and compare what reaches it **as bytes** with what
 * the same child's game writes when she plays alone. Equal bytes is "no field
 * gained or lost" with nothing left to argue about: same fields, same values,
 * same order.
 *
 * One of the two children is the save captured from the live game on 20 Dec
 * 2026, which `save-slots.test.ts` holds byte for byte. It is read from that
 * file rather than copied here, so there is one copy of it.
 */
const REAL_SAVE = realCapturedSave();

function realCapturedSave(): string {
  const source = readFileSync(new URL('save-slots.test.ts', import.meta.url), 'utf8');
  const literal = /^const REAL_PRE_SLOTS_SAVE = (".*");$/m.exec(source)?.[1];
  if (literal === undefined) throw new Error('save-slots.test.ts no longer holds REAL_PRE_SLOTS_SAVE where this test reads it');
  return JSON.parse(literal) as string;
}

/**
 * A second child, unlike the first in everything that could be mixed up: her
 * name, her purse, a pet and a hat of her own (with uids the first child's
 * counter would also mint), a later day on her own park's clock with the
 * lights on, and flags the first child does not have.
 */
const WREN_SAVE = JSON.stringify({
  v: 2,
  at: 1_798_000_000_000,
  purchases: 3,
  game: {
    parkName: "Wren's Park",
    mode: 'normal',
    money: 320,
    splashPoints: 4,
    bestSplashPoints: 9,
    player: { name: 'Wren', kind: 'kid', hairStyle: 'bunches', wheelchair: true, facePaint: null, health: 5, maxHealth: 5 },
    world: { timeOfDay: 0.86, dayCount: 7, lightsOn: true },
    collection: {
      'hat.crown': { id: 'hat.crown', name: 'Crown', category: 'hat', count: 1, placement: 'worn', discovered: true },
      'pet.bunny': { id: 'pet.bunny', name: 'Bunny', category: 'pet', count: 1, placement: 'parade', discovered: true },
    },
    inventory: [
      { uid: 'hat.crown#1', id: 'hat.crown', kind: 'hat', displayName: 'Crown', icon: '👑', category: 'hat', shopId: 'hat', acquiredAt: { day: 2, timeOfDay: 0.4 }, carryable: true, paradeable: false, following: false },
      { uid: 'pet.bunny#2', id: 'pet.bunny', kind: 'pet', displayName: 'Bunny', icon: '🐰', category: 'pet', shopId: 'toy', acquiredAt: { day: 5, timeOfDay: 0.6 }, carryable: true, paradeable: true, following: true },
    ],
    carriedUid: null,
    wornFlowerUid: null,
    wornHatUid: 'hat.crown#1',
    wornJetpackUid: null,
    wornKeychainUid: null,
  },
  flags: { createdCharacter: true, arrivedByBus: true, dexPrizeSeen: false, hotelKey: true, bookPrizeSeen: false, keebKerbReached: 2 },
});

/** The node test env has no `window`; `save.ts` and `slots.ts` reach for storage on it. */
class MemoryStorage {
  private readonly entries = new Map<string, string>();
  getItem(key: string): string | null {
    return this.entries.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.entries.set(key, value);
  }
  removeItem(key: string): void {
    this.entries.delete(key);
  }
  keys(): string[] {
    return [...this.entries.keys()].sort();
  }
}

let local: MemoryStorage;

/**
 * As much of a `window` as the modules behind `SaveSystem` touch while they
 * load: storage, and somewhere to hang a listener (`core/uiScale.ts` listens
 * for a resize the moment there is a window at all).
 */
function pretendWindow(localStorage: unknown): void {
  (globalThis as { window?: unknown }).window = { localStorage, sessionStorage: new MemoryStorage(), addEventListener: () => {}, removeEventListener: () => {} };
}

/** A new page: its own storage, and its own module registry, since a page decides its slot once. */
function newPage(stored: Readonly<Record<string, string>>): void {
  vi.resetModules();
  local = new MemoryStorage();
  for (const [key, value] of Object.entries(stored)) local.setItem(key, value);
  pretendWindow(local);
}

async function modules() {
  const [save, slots, profile, autosave] = await Promise.all([
    import('../../src/state/save.ts'),
    import('../../src/state/slots.ts'),
    import('../../src/state/profile.ts'),
    import('../../src/SaveSystem.ts'),
  ]);
  return { ...save, ...slots, ...profile, ...autosave };
}

/** A child standing still in the garden, where saving is allowed. */
function standingAt(x: number, z: number): SaveSources {
  return { position: () => ({ x, y: 0.5, z }), facing: () => 1.25, canSave: () => true };
}

const ELERI_STANDS = standingAt(3, 40);
const WREN_STANDS = standingAt(-12, 31);

const keyOf = (slot: SaveSlot): string => (slot === 1 ? 'lgp:save' : `lgp:save:${slot}`);

/** What `saved`'s own autosave writes when she is the only player, on a page whose slot is hers. */
async function writtenAlone(slot: SaveSlot, saved: string, stands: SaveSources): Promise<string> {
  newPage({ [keyOf(slot)]: saved, 'lgp:slot': String(slot) });
  const { loadSave, playerOne, SaveSystem } = await modules();
  const file = loadSave()!;
  playerOne.store.hydrate(file);
  playerOne.flags.hydrate(file.flags);
  new SaveSystem(stands).flush();
  return local.getItem(keyOf(slot))!;
}

/** A page with player one in `hostSlot` and a second child in `guestSlot`, both hydrated, nothing written yet. */
async function together(host: { slot: SaveSlot; saved: string }, guest: { slot: SaveSlot; saved: string }) {
  newPage({ [keyOf(host.slot)]: host.saved, [keyOf(guest.slot)]: guest.saved, 'lgp:slot': String(host.slot) });
  const all = await modules();
  const hostFile = all.loadSave()!;
  all.playerOne.store.hydrate(hostFile);
  all.playerOne.flags.hydrate(hostFile.flags);
  const two = all.guestProfile(guest.slot);
  const guestFile = all.loadSave(guest.slot)!;
  two.store.hydrate(guestFile);
  two.flags.hydrate(guestFile.flags);
  return { ...all, one: all.playerOne, two };
}

beforeEach(() => {
  // `at` is the wall clock; held still so two writes of one state are one string.
  vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('two profiles on one page', () => {
  it.each([
    { name: 'the captured save hosting', host: { slot: 1, saved: REAL_SAVE, stands: ELERI_STANDS }, guest: { slot: 3, saved: WREN_SAVE, stands: WREN_STANDS } },
    { name: 'the captured save as the guest', host: { slot: 3, saved: WREN_SAVE, stands: WREN_STANDS }, guest: { slot: 1, saved: REAL_SAVE, stands: ELERI_STANDS } },
  ] as const)('write each child the very bytes she writes alone: $name', async ({ host, guest }) => {
    const hostAlone = await writtenAlone(host.slot, host.saved, host.stands);
    const guestAlone = await writtenAlone(guest.slot, guest.saved, guest.stands);
    // A control on the comparison: the two children really are different files.
    expect(hostAlone).not.toBe(guestAlone);
    expect(JSON.parse(hostAlone).game.player.name).not.toBe(JSON.parse(guestAlone).game.player.name);

    const { one, two, SaveSystem } = await together(host, guest);
    new SaveSystem(host.stands, one).flush();
    new SaveSystem(guest.stands, two).flush();

    expect(local.getItem(keyOf(host.slot))).toBe(hostAlone);
    expect(local.getItem(keyOf(guest.slot))).toBe(guestAlone);
    // And nothing else reached storage: two saves and the last-played key.
    expect(local.keys()).toEqual([keyOf(host.slot), keyOf(guest.slot), 'lgp:slot'].sort());
  });

  it('keeps every field of the captured save, as host and as guest', async () => {
    const captured = JSON.parse(REAL_SAVE) as SaveFile;
    for (const [host, guest] of [
      [{ slot: 1, saved: REAL_SAVE }, { slot: 3, saved: WREN_SAVE }],
      [{ slot: 3, saved: WREN_SAVE }, { slot: 1, saved: REAL_SAVE }],
    ] as const) {
      const { one, two, SaveSystem, loadSave } = await together(host, guest);
      new SaveSystem(ELERI_STANDS, one).flush();
      new SaveSystem(WREN_STANDS, two).flush();
      const after = loadSave(1)!;
      // Everything the live game wrote on 20 Dec 2026 is still there with its
      // value. (The file has more now: fields newer than the capture.)
      expect(after.game).toMatchObject(captured.game);
      expect(after.flags).toMatchObject(captured.flags);
      expect(after.purchases).toBe(captured.purchases);
    }
  });

  it("names only player one's slot as the last played, whoever wrote last", async () => {
    const { one, two, SaveSystem } = await together({ slot: 2, saved: REAL_SAVE }, { slot: 4, saved: WREN_SAVE });
    const first = new SaveSystem(ELERI_STANDS, one);
    const second = new SaveSystem(WREN_STANDS, two);

    second.flush();
    expect(local.getItem('lgp:save:4'), 'the second child was saved').not.toBeNull();
    expect(local.getItem('lgp:slot')).toBe('2');

    first.flush();
    expect(local.getItem('lgp:slot')).toBe('2');

    // She finds something, and her autosave is the last to write.
    two.store.earn(10);
    second.flush();
    expect(JSON.parse(local.getItem('lgp:save:4')!).game.money).toBe(330);
    expect(local.getItem('lgp:slot')).toBe('2');
  });

  it("does not set a last-played key at all from the second child's write", async () => {
    newPage({ 'lgp:save': REAL_SAVE, 'lgp:save:3': WREN_SAVE });
    const { guestProfile, loadSave, SaveSystem, activeSlot } = await modules();
    expect(activeSlot(), 'a profile from before slots plays slot 1').toBe(1);
    const two = guestProfile(3);
    two.store.hydrate(loadSave(3)!);
    new SaveSystem(WREN_STANDS, two).flush();

    expect(local.getItem('lgp:save:3')).not.toBe(WREN_SAVE);
    expect(local.getItem('lgp:slot')).toBeNull();
    expect(local.getItem('lgp:save'), "player one's bytes are untouched").toBe(REAL_SAVE);
  });

  it('saves each child only when something of hers changed', async () => {
    const { one, two, SaveSystem } = await together({ slot: 1, saved: REAL_SAVE }, { slot: 3, saved: WREN_SAVE });
    const first = new SaveSystem(ELERI_STANDS, one);
    const second = new SaveSystem(WREN_STANDS, two);
    first.flush();
    second.flush();

    const now = vi.mocked(Date.now);
    now.mockReturnValue(1_800_000_005_000);
    two.flags.markReptileBabyFound(1);
    first.flush();
    second.flush();

    expect(JSON.parse(local.getItem('lgp:save')!).at, 'nothing of hers changed').toBe(1_800_000_000_000);
    const hers = JSON.parse(local.getItem('lgp:save:3')!) as SaveFile;
    expect(hers.at).toBe(1_800_000_005_000);
    expect(hers.flags.reptileBabiesFound).toEqual([1]);
    expect(JSON.parse(local.getItem('lgp:save')!).flags.reptileBabiesFound, "her find is not in player one's file").toBeUndefined();
  });

  it("writes the guest her own park's clock, and the host the one they played by", async () => {
    const { one, two, SaveSystem } = await together({ slot: 1, saved: REAL_SAVE }, { slot: 3, saved: WREN_SAVE });
    // The afternoon goes by, on the host's clock: it is the only one running.
    one.store.setTimeOfDay(0.71, 2, true);
    const bought = two.store.buy({ id: 'toy.duck', kind: 'toy', displayName: 'Duck', icon: 'gift', category: 'toy', shopId: 'toy', price: 0, carryable: false });
    new SaveSystem(ELERI_STANDS, one).flush();
    new SaveSystem(WREN_STANDS, two).flush();

    const host = JSON.parse(local.getItem('lgp:save')!) as SaveFile;
    const guest = JSON.parse(local.getItem('lgp:save:3')!) as SaveFile;
    expect(host.game.world).toEqual({ timeOfDay: 0.71, dayCount: 2, lightsOn: true });
    expect(guest.game.world, 'her own park is where she left it').toEqual({ timeOfDay: 0.86, dayCount: 7, lightsOn: true });
    // What she got while visiting is hers, stamped with the day it happened on.
    expect(bought.outcome).toBe('kept');
    expect(guest.game.inventory?.at(-1)).toMatchObject({ uid: 'toy.duck#4', acquiredAt: { day: 2, timeOfDay: 0.71 } });
    expect(guest.purchases).toBe(4);
    expect(host.game.inventory?.some((item) => item.id === 'toy.duck'), 'and not her sister\u2019s').toBe(false);
    expect(host.purchases).toBe(2);
  });

  it('puts each autosave on the profile it was made for', async () => {
    const { one, two, SaveSystem } = await together({ slot: 1, saved: REAL_SAVE }, { slot: 3, saved: WREN_SAVE });
    expect(one.autosave).toBeNull();
    const first = new SaveSystem(ELERI_STANDS);
    const second = new SaveSystem(WREN_STANDS, two);
    expect(one.autosave, 'with no profile named, it is player one\u2019s').toBe(first);
    expect(two.autosave).toBe(second);
  });
});

describe("player one's profile", () => {
  it('is the store, the flags and the slot there were before there could be two', async () => {
    newPage({ 'lgp:slot': '2' });
    const { playerOne, activeSlot, setActiveSlot } = await modules();
    const { gameStore } = await import('../../src/state/store.ts');
    const { saveFlags } = await import('../../src/state/flags.ts');

    expect(playerOne.store).toBe(gameStore);
    expect(playerOne.flags).toBe(saveFlags);
    expect(playerOne.slot).toBe(activeSlot());
    expect(playerOne.slot).toBe(2);
    // The picker can still move the page before the park is made.
    setActiveSlot(5);
    expect(playerOne.slot).toBe(5);
  });

  it("is not what a guest's profile is made of", async () => {
    newPage({});
    const { playerOne, guestProfile } = await modules();
    const two = guestProfile(4);
    expect(two.slot).toBe(4);
    expect(two.store).not.toBe(playerOne.store);
    expect(two.flags).not.toBe(playerOne.flags);
    two.flags.giveHotelKey();
    expect(playerOne.flags.hasHotelKey()).toBe(false);
  });
});

describe('a save written with no slot named', () => {
  it("goes to the page's slot and marks it, as it always did", async () => {
    newPage({ 'lgp:slot': '3' });
    const { writeSave } = await modules();
    const file = { v: 2, at: 1, purchases: 0, game: { player: { name: 'Bea' } }, flags: { createdCharacter: true } };
    expect(writeSave(file)).toBe(true);
    expect(local.getItem('lgp:save:3')).toBe(JSON.stringify(file));
    expect(local.getItem('lgp:slot')).toBe('3');
    expect(local.keys()).toEqual(['lgp:save:3', 'lgp:slot']);
  });
});

describe('when storage is full', () => {
  const HEART = packDrawing(blankDrawing().map((_, i) => (i % 900 < 60 ? 6 : 0)));
  const STAR = packDrawing(blankDrawing().map((_, i) => (i % 777 < 90 ? 9 : 0)));
  const fileOf = (name: string, shirtDesigns: readonly string[], money: number): SaveFile =>
    ({ v: 2, at: 1, purchases: 0, game: { player: { name, shirtDesigns }, money }, flags: { createdCharacter: true } }) as SaveFile;

  it("a child keeps her own saved drawings, never the other child's", async () => {
    let room = Infinity;
    const entries = new Map<string, string>();
    vi.resetModules();
    pretendWindow({
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (value.length > room) throw new Error('QuotaExceededError');
        entries.set(key, value);
      },
      removeItem: (key: string) => void entries.delete(key),
    });
    const { writeSave, loadSave } = await modules();
    // Player one has drawn a heart, the second child a star; both are saved.
    expect(writeSave(fileOf('Eleri', [HEART, '', ''], 1))).toBe(true);
    expect(writeSave(fileOf('Wren', [STAR, '', ''], 1), 3)).toBe(true);
    // Room for the second child's file with her one saved drawing in it, and no more.
    room = JSON.stringify(fileOf('Wren', [STAR, '', ''], 99)).length + 20;
    // The control: her sister's drawing is the smaller, so a fallback that read
    // the wrong slot would fit too, and would be written without complaint.
    expect(HEART.length).toBeLessThan(STAR.length);

    expect(writeSave(fileOf('Wren', [STAR, HEART, HEART], 99), 3)).toBe(true);
    expect(loadSave(3)!.game).toMatchObject({ money: 99, player: { name: 'Wren', shirtDesigns: [STAR, '', ''] } });
    expect(loadSave(1)!.game).toMatchObject({ money: 1, player: { name: 'Eleri', shirtDesigns: [HEART, '', ''] } });
  });
});
