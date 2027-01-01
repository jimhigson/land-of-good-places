import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveSources } from '../../src/SaveSystem.ts';
import type { SaveFile } from '../../src/state/save.ts';
import type { SaveSlot } from '../../src/state/slots.ts';
import type { CharacterCreationChoice } from '../../src/state/store.ts';

/**
 * **Player two is the character she chose, and is saved back to her own
 * card** (1 January 2027): what "Who's playing?" leaves for the game
 * (`game/setup/secondCharacter.ts`), carried across the page opening itself
 * again, and made into her profile.
 *
 * The same stand-ins and the same two children as
 * `test/store/two-players-save.test.ts`, which proves two profiles on one
 * page write what each writes alone. This proves the thing in between: that
 * the profile the game is handed for player two **is** her slot's, and that a
 * child just made gets a save in her slot and nobody else's.
 */
const VERSION = 'test-build';

function constantFrom(file: string, name: string): string {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const start = source.indexOf(`const ${name} = `);
  if (start < 0) throw new Error(`${file} no longer holds ${name} where this test reads it`);
  return source.slice(start + `const ${name} = `.length);
}

/** The save captured from the live game on 20 Dec 2026: one copy, in `save-slots.test.ts`. */
const REAL_SAVE = JSON.parse(/^(".*");$/m.exec(constantFrom('../store/save-slots.test.ts', 'REAL_PRE_SLOTS_SAVE'))![1]!) as string;

/** The second child of `two-players-save.test.ts`, unlike the first in everything that could be mixed up. */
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
      'pet.bunny': { id: 'pet.bunny', name: 'Bunny', category: 'pet', count: 1, placement: 'parade', discovered: true },
    },
    inventory: [
      { uid: 'pet.bunny#2', id: 'pet.bunny', kind: 'pet', displayName: 'Bunny', icon: 'gift', category: 'pet', shopId: 'toy', acquiredAt: { day: 5, timeOfDay: 0.6 }, carryable: true, paradeable: true, following: true },
    ],
    carriedUid: null,
    wornFlowerUid: null,
    wornHatUid: null,
    wornJetpackUid: null,
    wornKeychainUid: null,
  },
  flags: { createdCharacter: true, arrivedByBus: true, dexPrizeSeen: false, hotelKey: true, bookPrizeSeen: false, keebKerbReached: 2 },
});

/** Whom a child makes on the creator, as it comes back out of the tab's storage. */
const MADE: CharacterCreationChoice = JSON.parse(
  JSON.stringify({
    name: 'Nia',
    skinColour: 0xf2c9a0,
    hairColour: 0x4fb7e8,
    hairStyle: 'bunches',
    outfitColour: 0x7ad9a8,
    outfitArmsColour: 0x7ad9a8,
    shirtKind: 'plain',
    footballKit: 'redWhite',
    footballNumber: 7,
    bottomKind: 'plain',
    skirtColour: 0x9a7bd8,
    hatColours: {},
    eyeColour: 0x4a3a52,
    backpackKind: 'satchel',
    backpackColour: 0xffd84d,
    shoeKind: 'plain',
    shoeColour: 0xffffff,
    glassesKind: null,
    wheelchair: false,
    hat: null,
    pet: { id: 'pet.duck', kind: 'pet', displayName: 'Duck', icon: 'gift', category: 'pet', shopId: 'toy', price: 0, carryable: true },
  }),
) as CharacterCreationChoice;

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
let tab: MemoryStorage;

/** A new page in the same tab: the same storage, and its own modules, since a page decides its slot once. */
function newPage(): void {
  vi.resetModules();
  (globalThis as { window?: unknown }).window = { localStorage: local, sessionStorage: tab, addEventListener: () => {}, removeEventListener: () => {} };
}

/** A new tab on a machine holding `stored`. */
function newTab(stored: Readonly<Record<string, string>>): void {
  local = new MemoryStorage();
  tab = new MemoryStorage();
  for (const [key, value] of Object.entries(stored)) local.setItem(key, value);
  newPage();
}

async function modules() {
  const [save, slots, profile, autosave, second] = await Promise.all([
    import('../../src/state/save.ts'),
    import('../../src/state/slots.ts'),
    import('../../src/state/profile.ts'),
    import('../../src/SaveSystem.ts'),
    import('../../src/game/setup/secondCharacter.ts'),
  ]);
  return { ...save, ...slots, ...profile, ...autosave, ...second };
}

const standingAt = (x: number, z: number): SaveSources => ({ position: () => ({ x, y: 0.5, z }), facing: () => 1.25, canSave: () => true });
const ELERI_STANDS = standingAt(3, 40);
const WREN_STANDS = standingAt(-12, 31);
const keyOf = (slot: SaveSlot): string => (slot === 1 ? 'lgp:save' : `lgp:save:${slot}`);

/** What `saved`'s own autosave writes when she is the only player, on a page whose slot is hers. */
async function writtenAlone(slot: SaveSlot, saved: string, stands: SaveSources): Promise<string> {
  newTab({ [keyOf(slot)]: saved, 'lgp:slot': String(slot) });
  const { loadSave, playerOne, SaveSystem } = await modules();
  const file = loadSave()!;
  playerOne.store.hydrate(file);
  playerOne.flags.hydrate(file.flags);
  new SaveSystem(stands).flush();
  return local.getItem(keyOf(slot))!;
}

/** Player one carries on her game on this page, as `continueGame` does. */
async function playerOneCarriesOn() {
  const all = await modules();
  const file = all.loadSave()!;
  all.playerOne.store.hydrate(file);
  all.playerOne.flags.hydrate(file.flags);
  return all;
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('player two, from the card she chose', () => {
  it.each([
    { name: 'the captured save is player one', one: { slot: 1, saved: REAL_SAVE, stands: ELERI_STANDS }, two: { slot: 3, saved: WREN_SAVE, stands: WREN_STANDS } },
    { name: 'the captured save is player two', one: { slot: 3, saved: WREN_SAVE, stands: WREN_STANDS }, two: { slot: 1, saved: REAL_SAVE, stands: ELERI_STANDS } },
  ] as const)('two saves in, both play, each written back as she writes alone: $name', async ({ one, two }) => {
    const oneAlone = await writtenAlone(one.slot, one.saved, one.stands);
    const twoAlone = await writtenAlone(two.slot, two.saved, two.stands);
    expect(oneAlone).not.toBe(twoAlone);

    newTab({ [keyOf(one.slot)]: one.saved, [keyOf(two.slot)]: two.saved, 'lgp:slot': String(one.slot) });
    const all = await playerOneCarriesOn();
    all.chooseSecondCharacter({ slot: two.slot });
    const hers = all.secondProfile(VERSION)!;
    expect(hers.slot).toBe(two.slot);
    expect(hers.store.get().player.name).toBe(JSON.parse(two.saved).game.player.name);
    expect(all.playerOne.store.get().player.name).toBe(JSON.parse(one.saved).game.player.name);

    new all.SaveSystem(one.stands, all.playerOne).flush();
    new all.SaveSystem(two.stands, hers).flush();
    expect(local.getItem(keyOf(one.slot))).toBe(oneAlone);
    expect(local.getItem(keyOf(two.slot))).toBe(twoAlone);
    expect(local.getItem('lgp:slot'), 'the game played last is still player one’s').toBe(String(one.slot));
    expect(local.keys()).toEqual([keyOf(one.slot), keyOf(two.slot), 'lgp:slot'].sort());
  });

  it('is still the child she chose after the page opens itself again', async () => {
    newTab({ 'lgp:save': REAL_SAVE, 'lgp:save:3': WREN_SAVE, 'lgp:slot': '1' });
    (await modules()).chooseSecondCharacter({ slot: 3 });

    newPage();
    const all = await playerOneCarriesOn();
    expect(all.secondCharacter(), 'nothing is read until the boot says a page left it').toBeNull();
    expect(all.resumeSecondCharacter()).toEqual({ slot: 3 });
    expect(all.secondProfile(VERSION)!.store.get().player.name).toBe('Wren');

    // A start that nobody left anything for forgets her.
    newPage();
    const fresh = await modules();
    fresh.forgetSecondCharacter();
    expect(fresh.resumeSecondCharacter()).toBeNull();
    expect(fresh.secondProfile(VERSION)).toBeNull();
  });

  it('gives a child just made a save in her own slot, and leaves player one’s alone', async () => {
    newTab({ 'lgp:save': REAL_SAVE, 'lgp:slot': '1' });
    (await modules()).chooseSecondCharacter({ slot: 4, made: { version: VERSION, choice: MADE } });

    // Player one's park was another seed: the page opened itself again.
    newPage();
    const all = await playerOneCarriesOn();
    all.resumeSecondCharacter();
    const hers = all.secondProfile(VERSION)!;
    expect(hers.slot).toBe(4);
    expect(hers.flags.createdCharacter).toBe(true);
    expect(hers.store.get().player.name).toBe('Nia');

    new all.SaveSystem(WREN_STANDS, hers).flush();
    const saved = JSON.parse(local.getItem('lgp:save:4')!) as SaveFile;
    expect(saved.flags.createdCharacter).toBe(true);
    expect(saved.game.player?.name).toBe('Nia');
    expect(saved.game.player?.outfitColour).toBe(0x7ad9a8);
    expect(saved.game.inventory?.map((item) => item.id)).toEqual(['pet.duck']);
    // Her own park starts at its first morning, not at player one's afternoon.
    expect(saved.game.world).toEqual({ timeOfDay: expect.any(Number), dayCount: 0, lightsOn: false });
    expect(local.getItem('lgp:save'), "player one's bytes are untouched").toBe(REAL_SAVE);
    expect(local.getItem('lgp:slot')).toBe('1');

    // The next page finds her save, and she is that, not made a second time.
    newPage();
    const next = await playerOneCarriesOn();
    next.resumeSecondCharacter();
    const again = next.secondProfile(VERSION)!;
    expect(again.store.get().inventory.map((item) => item.uid)).toEqual(saved.game.inventory?.map((item) => item.uid));
  });

  it('is nobody when her slot is player one’s, or when another build made her', async () => {
    newTab({ 'lgp:save': REAL_SAVE, 'lgp:slot': '1' });
    const all = await playerOneCarriesOn();
    expect(all.secondProfile(VERSION, { slot: 1 }), 'player one’s game is never hers to write').toBeNull();
    expect(all.secondProfile(VERSION, { slot: 2, made: { version: 'an older build', choice: MADE } })).toBeNull();
    expect(all.secondProfile(VERSION, { slot: 2 }), 'an empty card and nobody made').toBeNull();
    expect(all.secondProfile(VERSION, null)).toBeNull();
  });
});
