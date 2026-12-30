import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * **Five saved games, and the one that was already there loses nothing.**
 *
 * Jim, 20 Dec 2026: *"multiple saved games. Like, 5 slots."* Every child
 * already playing has exactly one save, under the key the game has always
 * used. Slot 1 *is* that key (`state/slots.ts`), so the "migration" into slot
 * 1 is the identity — and this proves it against a real save rather than a
 * hand-written one.
 *
 * {@link REAL_PRE_SLOTS_SAVE} was **captured from the live game**, the
 * pre-slots build deployed at `landofgoodplaces.blockstack.ing` on 20 Dec
 * 2026: a fresh profile opened at `/spawn`, left for its first autosaves, and
 * `localStorage` read back byte for byte. Its park seed was `6`. It is the
 * exact string a real browser holds today, place, flags, worn hat and walking
 * RiPika included.
 */
const REAL_PRE_SLOTS_SAVE = "{\"v\":2,\"at\":1797801356436,\"purchases\":2,\"game\":{\"parkName\":\"Land of Good Places\",\"mode\":\"normal\",\"money\":500,\"splashPoints\":0,\"bestSplashPoints\":0,\"player\":{\"name\":\"Eleri\",\"kind\":\"kid\",\"skinColour\":16767422,\"hairColour\":9132604,\"hairStyle\":\"bunches\",\"outfitColour\":16752580,\"outfitArmsColour\":16752580,\"eyeColour\":7293850,\"backpackKind\":\"satchel\",\"backpackColour\":8381376,\"shoeKind\":\"plain\",\"shoeColour\":8373503,\"glassesKind\":null,\"wheelchair\":false,\"health\":5,\"maxHealth\":5,\"facePaint\":null},\"world\":{\"timeOfDay\":0.369551777777778,\"dayCount\":0,\"lightsOn\":false},\"collection\":{\"hat.party\":{\"id\":\"hat.party\",\"name\":\"Party Hat\",\"category\":\"hat\",\"count\":1,\"placement\":\"worn\",\"discovered\":true},\"pet.ripika\":{\"id\":\"pet.ripika\",\"name\":\"RiPika\",\"category\":\"pet\",\"count\":1,\"placement\":\"parade\",\"discovered\":true}},\"inventory\":[{\"uid\":\"hat.party#1\",\"id\":\"hat.party\",\"kind\":\"hat\",\"displayName\":\"Party Hat\",\"icon\":\"🎉\",\"category\":\"hat\",\"shopId\":\"hat\",\"acquiredAt\":{\"day\":0,\"timeOfDay\":0.34},\"carryable\":true,\"paradeable\":false,\"following\":false},{\"uid\":\"pet.ripika#2\",\"id\":\"pet.ripika\",\"kind\":\"pet\",\"displayName\":\"RiPika\",\"icon\":\"⚡\",\"category\":\"pet\",\"shopId\":\"toy\",\"acquiredAt\":{\"day\":0,\"timeOfDay\":0.34},\"carryable\":true,\"paradeable\":true,\"following\":true}],\"carriedUid\":null,\"wornFlowerUid\":null,\"wornHatUid\":\"hat.party#1\",\"wornJetpackUid\":null,\"wornKeychainUid\":null},\"flags\":{\"createdCharacter\":true,\"arrivedByBus\":false,\"dexPrizeSeen\":false,\"hotelKey\":false,\"bookPrizeSeen\":false,\"whatsNewSeenId\":24},\"place\":{\"space\":\"garden\",\"x\":-1.5988240575080794,\"y\":-6.253051162216757,\"z\":51.60241447360754,\"facing\":-3.141592653589793,\"seed\":6,\"park\":\"ed999619bde5a3c7\"}}";
const REAL_PRE_SLOTS_SEED = '6';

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
let session: MemoryStorage;

/**
 * The modules, fresh: `activeSlot()` is decided once per page, so each test
 * gets a new "page" — a new module registry over its own storage.
 */
async function modules() {
  const [save, slots, pool] = await Promise.all([
    import('../../src/state/save.ts'),
    import('../../src/state/slots.ts'),
    import('../../src/world/parkSeedPool.ts'),
  ]);
  return { ...save, ...slots, ...pool };
}

/** A profile as it stands the moment this build first loads on it. */
function preSlotsProfile(): void {
  local.setItem('lgp:save', REAL_PRE_SLOTS_SAVE);
  local.setItem('lgp:parkSeed', REAL_PRE_SLOTS_SEED);
}

beforeEach(() => {
  vi.resetModules();
  local = new MemoryStorage();
  session = new MemoryStorage();
  (globalThis as { window?: unknown }).window = { localStorage: local, sessionStorage: session };
});

describe('a save from before slots, on its first load', () => {
  it("keeps the clothes a pet chose at the pets' wardrobe, and leaves a pet from an older save bare", async () => {
    preSlotsProfile();
    const { loadSave, writeSave } = await modules();
    const file = loadSave(1)!;
    const pet = file.game.inventory!.find((item) => item.id === 'pet.ripika')!;
    expect(pet.outfit).toBeUndefined();
    const outfit = { hat: 'petHat.sun', dress: 'petDress.party', shoes: 'petShoes.wellies' };
    pet.outfit = { ...outfit };
    expect(writeSave(file)).toBe(true);
    expect(loadSave(1)!.game.inventory!.find((item) => item.id === 'pet.ripika')!.outfit).toEqual(outfit);
  });

  it('is slot 1, read back exactly as it was written — not a field lost or changed', async () => {
    preSlotsProfile();
    const { loadSave, activeSlot } = await modules();

    expect(activeSlot()).toBe(1);
    // Deep equality with the raw blob: every field the old build wrote comes
    // back with the same value, and nothing is added. This is "lossless".
    expect(loadSave(1)).toEqual(JSON.parse(REAL_PRE_SLOTS_SAVE));
    expect(loadSave()).toEqual(JSON.parse(REAL_PRE_SLOTS_SAVE));
  });

  it('leaves the stored bytes untouched, so an older bundle or a revert still finds her game', async () => {
    preSlotsProfile();
    const { loadSlots } = await modules();
    loadSlots();

    expect(local.getItem('lgp:save')).toBe(REAL_PRE_SLOTS_SAVE);
    expect(local.getItem('lgp:parkSeed')).toBe(REAL_PRE_SLOTS_SEED);
    expect(local.keys()).toEqual(['lgp:parkSeed', 'lgp:save']);
  });

  it('shows as one filled card and four empty ones', async () => {
    preSlotsProfile();
    const { loadSlots } = await modules();
    const slots = loadSlots();

    expect(slots.map((entry) => entry.slot)).toEqual([1, 2, 3, 4, 5]);
    expect(slots[0]?.save?.game.player?.name).toBe('Eleri');
    expect(slots.slice(1).every((entry) => entry.save === null)).toBe(true);
  });

  it('keeps her park: slot 1 builds the seed she was already playing', async () => {
    preSlotsProfile();
    const { parkSeedFor, parkSeedSource, parkChangedUnderSave, CANONICAL_PARK_SEED } = await modules();
    // The save's own park is retired (below), so this is the same profile in a park that is still shipped.
    local.setItem('lgp:parkSeed', String(CANONICAL_PARK_SEED));

    expect(parkSeedFor(local as unknown as Storage)).toBe(CANONICAL_PARK_SEED);
    expect(parkSeedSource()).toBe('remembered');
    expect(parkChangedUnderSave()).toBe(false);
  });

  // Park 6, the one this save was made in, was retired on 25 Dec 2026.
  it('moves her to the default park when hers has been retired, and says it changed', async () => {
    preSlotsProfile();
    const { parkSeedFor, parkSeedSource, parkChangedUnderSave, CANONICAL_PARK_SEED, PARK_SEED_POOL } = await modules();

    expect(PARK_SEED_POOL).not.toContain(Number(REAL_PRE_SLOTS_SEED));
    expect(parkSeedFor(local as unknown as Storage)).toBe(CANONICAL_PARK_SEED);
    expect(parkSeedSource()).toBe('remembered');
    expect(parkChangedUnderSave()).toBe(true);
    expect(local.getItem('lgp:parkSeed')).toBe(String(CANONICAL_PARK_SEED));
    expect(local.getItem('lgp:save')).toBe(REAL_PRE_SLOTS_SAVE);
  });

  it('hydrates into the same character, pets and Cute-o-dex', async () => {
    preSlotsProfile();
    const { loadSave } = await modules();
    const { stateFromSave } = await import('../../src/state/store.ts');
    const state = stateFromSave(loadSave(1)!);

    expect(state.player.name).toBe('Eleri');
    expect(state.player.hairStyle).toBe('bunches');
    expect(state.inventory.find((item) => item.id === 'pet.ripika')?.following).toBe(true);
    expect(state.inventory.find((item) => item.uid === state.wornHatUid)?.id).toBe('hat.party');
    expect(Object.keys(state.collection).sort()).toEqual(['hat.party', 'pet.ripika']);
  });
});

describe('five slots, one page', () => {
  it('autosaves into the active slot only', async () => {
    preSlotsProfile();
    const { setActiveSlot, writeSave, loadSave } = await modules();
    setActiveSlot(3);
    const file = { v: 2, at: 1, purchases: 0, game: { player: { name: 'Bea' } }, flags: { createdCharacter: true } };

    expect(writeSave(file)).toBe(true);
    expect(local.getItem('lgp:save:3')).toBe(JSON.stringify(file));
    expect(local.getItem('lgp:save')).toBe(REAL_PRE_SLOTS_SAVE);
    expect(loadSave(3)?.game.player?.name).toBe('Bea');
    expect(local.getItem('lgp:slot')).toBe('3');
  });

  it('marks the slot it writes as the last played, so the newest save is always the marked one', async () => {
    local.setItem('lgp:slot', '3');
    const { activeSlot, writeSave } = await modules();
    expect(activeSlot()).toBe(3);
    // Another tab chooses slot 4 …
    local.setItem('lgp:slot', '4');
    // … and then this page, still playing slot 3, autosaves.
    writeSave({ v: 2, at: 2, purchases: 0, game: {}, flags: { createdCharacter: true } });
    expect(local.getItem('lgp:save:3')).not.toBeNull();
    expect(local.getItem('lgp:save:4')).toBeNull();
    expect(local.getItem('lgp:slot')).toBe('3');
  });

  it('decides its slot once: another tab choosing a slot does not redirect this one', async () => {
    local.setItem('lgp:slot', '2');
    const { activeSlot } = await modules();
    expect(activeSlot()).toBe(2);
    local.setItem('lgp:slot', '4');
    expect(activeSlot()).toBe(2);
  });

  it('reads a missing or nonsense last-played slot as slot 1', async () => {
    const { readActiveSlot } = await modules();
    expect(readActiveSlot(local as unknown as Storage)).toBe(1);
    local.setItem('lgp:slot', '9');
    expect(readActiveSlot(local as unknown as Storage)).toBe(1);
    local.setItem('lgp:slot', '5');
    expect(readActiveSlot(local as unknown as Storage)).toBe(5);
  });

  it('gives each slot a park of its own, and forgetting one forgets only that', async () => {
    preSlotsProfile();
    const { parkSeedFor, parkSeedSource, forgetParkSeed, PARK_SEED_POOL } = await modules();

    const drawn = parkSeedFor(local as unknown as Storage, 4);
    expect(parkSeedSource()).toBe('drawn');
    expect(PARK_SEED_POOL).toContain(drawn);
    expect(local.getItem('lgp:parkSeed:4')).toBe(String(drawn));
    expect(local.getItem('lgp:parkSeed')).toBe(REAL_PRE_SLOTS_SEED);

    (globalThis as { localStorage?: unknown }).localStorage = local;
    try {
      forgetParkSeed(4);
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
    expect(local.getItem('lgp:parkSeed:4')).toBeNull();
    expect(local.getItem('lgp:parkSeed')).toBe(REAL_PRE_SLOTS_SEED);
  });

  it('deletes one slot without touching another', async () => {
    preSlotsProfile();
    local.setItem('lgp:save:2', REAL_PRE_SLOTS_SAVE);
    const { clearSave, loadSlots } = await modules();
    clearSave(2);

    expect(local.getItem('lgp:save:2')).toBeNull();
    expect(local.getItem('lgp:save')).toBe(REAL_PRE_SLOTS_SAVE);
    expect(loadSlots().filter((entry) => entry.save).map((entry) => entry.slot)).toEqual([1]);
  });

  it('counts a save with no character made as an empty slot', async () => {
    const half = JSON.parse(REAL_PRE_SLOTS_SAVE) as { flags: Record<string, unknown> };
    half.flags['createdCharacter'] = false;
    local.setItem('lgp:save:5', JSON.stringify(half));
    const { loadSave, playableSave, loadSlots } = await modules();

    expect(loadSave(5)).not.toBeNull();
    expect(playableSave(loadSave(5))).toBeNull();
    expect(loadSlots().every((entry) => entry.save === null)).toBe(true);
  });
});

describe('the picker reloading into a slot', () => {
  it('leaves a note the next page carries out once, and only for that slot', async () => {
    local.setItem('lgp:slot', '3');
    session.setItem('lgp:slotIntent', JSON.stringify({ slot: 3, action: 'resume' }));
    const { takeSlotIntent } = await modules();

    expect(takeSlotIntent()).toEqual({ slot: 3, action: 'resume' });
    // One-shot: an ordinary reload afterwards asks again.
    expect(takeSlotIntent()).toBeNull();
  });

  it('ignores a note for a slot this page is not playing', async () => {
    local.setItem('lgp:slot', '2');
    session.setItem('lgp:slotIntent', JSON.stringify({ slot: 3, action: 'new' }));
    const { takeSlotIntent } = await modules();
    expect(takeSlotIntent()).toBeNull();
  });
});
