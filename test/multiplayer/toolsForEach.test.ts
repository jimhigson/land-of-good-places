import { describe, expect, it, vi } from 'vitest';
import { CharacterStore, gameStore, type CharacterCreationChoice } from '../../src/state';
import { SaveFlags, saveFlags } from '../../src/state/flags';
import { awardKeebKerbKeychain, hasKeebKerbKeychain, keebKerbProgress, reachKeebKerbLevel } from '../../src/world/arcade/keebKerbKeychain';
import type { CuteODex } from '../../src/ui/CuteODex';
import { openDrawShirt } from '../../src/drawShirt/openDrawShirt';
import { shopItem } from '../../src/world/building/shops/catalogue';

/** A whole, valid choice, as `test/store/live-look.test.ts` makes one. */
function defaultCharacterChoice(): CharacterCreationChoice {
  const pet = shopItem('pet.bunny');
  if (!pet) throw new Error('test fixture missing from the catalogue: pet.bunny');
  return {
    name: 'Wren',
    skinColour: 0xffccaa,
    hairColour: 0x4b2e19,
    hairStyle: 'bob',
    outfitColour: 0xff8844,
    outfitArmsColour: 0xff8844,
    shirtKind: 'plain',
    footballKit: 'redWhite',
    footballNumber: 10,
    bottomKind: 'plain',
    skirtColour: 0x9b7bea,
    hatColours: {},
    eyeColour: 0x3355aa,
    backpackKind: 'satchel',
    backpackColour: 0x44aa88,
    shoeKind: 'plain',
    shoeColour: 0xffffff,
    glassesKind: null,
    wheelchair: false,
    hat: null,
    pet,
  };
}

/**
 * **Each child's own tools** (`HANDOFF-mp-s3-tools.md`): what can be asked
 * with no park and no page.
 *
 * **Seen red** (2 Jan 2027): with the clause in
 * `CharacterStore.completeCharacterCreation` taken out, "the T-shirt she drew
 * in her own creator is hers: expected '' to be 'abc'".
 */
describe('a T-shirt drawn in one of two creators side by side', () => {
  it('goes on to her own store in her choice, and never by way of player one\'s', () => {
    const hers = new CharacterStore();
    const other = new CharacterStore();
    hers.completeCharacterCreation({ ...defaultCharacterChoice(), shirtKind: 'mine', shirtDesigns: ['', 'abc', ''], shirtDesign: 1 });
    const { shirtDesigns, shirtDesign, shirtKind } = hers.get().player;
    expect(shirtDesigns[1], 'the T-shirt she drew in her own creator is hers').toBe('abc');
    expect(shirtDesign).toBe(1);
    expect(shirtKind).toBe('mine');
    expect(other.get().player.shirtDesigns.every((design) => design === ''), 'the control: another store has none').toBe(true);
  });

  it('a choice that says nothing of drawings keeps the ones her store has (one player: drawn straight into it)', () => {
    const hers = new CharacterStore();
    hers.setShirtDesigns(['xyz', '', ''], 0);
    hers.completeCharacterCreation(defaultCharacterChoice());
    expect(hers.get().player.shirtDesigns[0]).toBe('xyz');
  });
});

/**
 * **Seen red** (2 Jan 2027): with `awardKeebKerbKeychain` granting into
 * `gameStore` whatever store it is given, "the keychain is in her own
 * things: expected false to be true"; with `reachKeebKerbLevel` writing
 * `saveFlags` whatever flags it is given, "her own save remembers the level:
 * expected 0 to be 2".
 */
describe("the Keeb-Kerb cabinet, played by a child who is not player one", () => {
  it('remembers how far she got in her own save, and opens her where she left it', () => {
    const hers = new CharacterStore();
    const flags = new SaveFlags();
    const before = saveFlags.keebKerbReached;
    reachKeebKerbLevel(2, flags);
    expect(flags.keebKerbReached, 'her own save remembers the level').toBe(2);
    expect(saveFlags.keebKerbReached, "player one's save is not told").toBe(before);
    expect(keebKerbProgress(hers.get(), flags)).toEqual({ reachedLevel: 2, finished: false });
  });

  it('gives the keychain to her, once, and not to player one', () => {
    const hers = new CharacterStore();
    const first = awardKeebKerbKeychain(hers);
    expect(first.first).toBe(true);
    expect(hasKeebKerbKeychain(hers.get()), 'the keychain is in her own things').toBe(true);
    expect(hers.get().wornKeychainUid, 'and on her backpack').toBe(first.item.uid);
    expect(hasKeebKerbKeychain(gameStore.get()), "the control: player one's things have none").toBe(false);
    expect(awardKeebKerbKeychain(hers).first, 'a second finish is no second prize').toBe(false);
    expect(keebKerbProgress(hers.get(), new SaveFlags()).finished).toBe(true);
  });
});

/** What `pressChosen` asks of a Cute-o-dex with one celebration up over it and no page to build one on. */
async function bookUnderPrize(half: boolean): Promise<{ closed: number; press(): void }> {
  // The book's own module says what page it is on as it loads (`core/blackBox.ts`).
  vi.stubGlobal('__APP_VERSION__', 'test');
  vi.stubGlobal('location', { pathname: '/', search: '' });
  const { CuteODex } = await import('../../src/ui/CuteODex');
  const seen = { closed: 0, press: (): void => CuteODex.prototype.pressChosen.call(book as unknown as CuteODex) };
  const prize = { isOpen: true, close: () => void (seen.closed += 1) };
  const book = { half, open: false, prizes: new Map([['copy', prize]]), prizeShowing: () => true };
  return seen;
}

/**
 * **Seen red** (2 Jan 2027): with the clause in `CuteODex.pressChosen` taken
 * out, "her own button presses OK: expected +0 to be 1". On the screen: her
 * controller's A, and her E, did nothing to "You won a keychain!"; only B or
 * Escape shut it.
 */
describe('a prize card in a child\'s own half', () => {
  it('is shut by her own button, which has no browser focus to press OK with', async () => {
    const hers = await bookUnderPrize(true);
    hers.press();
    expect(hers.closed, 'her own button presses OK').toBe(1);
  });
});

/**
 * **Seen red** (2 Jan 2027): with one "on its way" for both children, "the
 * second child's too: expected [ 'one' ] to deeply equal [ 'one', 'two' ]".
 * On the screen: two children who pressed in the same moment, one drawing
 * screen.
 */
describe('two children asking to draw a T-shirt in the same moment', () => {
  it('each gets hers; one child asking twice gets one', async () => {
    const asked: string[] = [];
    // Asked once it has come, and refusing there: no page to build one on.
    const options = (who: string) => ({ cloth: 0, look: () => ({}) as never, onDone: () => {}, mayOpen: () => (asked.push(who), false) });
    const [one, two] = [{} as HTMLElement, {} as HTMLElement];
    await Promise.all([openDrawShirt(one, options('one')), openDrawShirt(two, options('two')), openDrawShirt(one, options('one again'))]);
    expect(asked, "the second child's too").toEqual(['one', 'two']);
    await openDrawShirt(one, options('one'));
    expect(asked, 'and again once it has been').toHaveLength(3);
  });
});
