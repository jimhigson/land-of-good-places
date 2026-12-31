import { PALETTE } from '../../../core/palette';
import { isChristmas } from '../../../core/season';
import { Rng } from '../../../core/mathUtils';
import { Group } from 'three';
import { arrive } from '../../../core/arrivals';
import type { AssetHandle } from '../../../art/style/asset';
import { createRipika, WILD_RIPIKA_PALETTE } from '../../../art/models/ripika';
import { createBiscuit } from '../../../art/models/biscuit';
import { createBalloon, TOY_BALLOONS_GLB } from '../../../art/models/balloons';
import { createHat, createSnakeHat, HAT_COLOURS, type PlainHatKind } from '../../../art/models/hats';
import { REPTILE_CREATURES_GLB } from '../../../art/models/reptileCreaturesAssets';
import { drawnWith } from './drawnWith';
import { createNoodlePlush, createPetSnake } from '../../../art/models/snake';
import { ART } from '../../../art/style/artPalette';
import { createJellySnakes } from '../../../art/models/snakeToys';
import { createJetpack } from '../../../art/models/jetpack';
import { createPet, PET_KINDS, PUFF_DISPLAY_NAME, type PetKind } from '../../../art/models/pets';
import {
  createCandyFloss,
  createIceCream,
  createStarToy,
  createStickerSheet,
  createSurpriseEgg,
} from '../../../art/models/shopItems';
import { createSpookyCandy } from '../../../minigames/spookyHouse/candyModel';
import { AXOLOTL_PET } from './axolotlPet';
import { KEEB_KERB_PET } from './keebKerbPet';
import {
  createKeychain,
  EXCLUSIVE_KEYCHAIN_KINDS,
  KEYCHAIN_KINDS,
  type KeychainKind,
} from '../../../art/models/keychains';
import { CHIP_STALL_MODEL, chipStallModel } from '../../chipStall/model';
import type { CuteCategory, GameState, InventoryKind } from '../../../state';
import { opensWhenBought } from '../../../state/store';
import type { HatOn, HatWearer } from '../../../entities/kidDressing';
import { PENGUIN_HOUSE_IN_PARK } from '../../penguinHouse/dimensions';
import { PENGUIN_SUIT } from '../../penguinHouse/suit';
import type { LazyPart } from '../../LazyPart';
import type { IconName } from '../../../core/icons';

/**
 * What the seven shops sell.
 *
 * One table, read by three things that must never disagree: the fit-out that
 * puts the stock on the shelves, the purchase panel that lists it, and the
 * carried-item system that puts the bought one in the player's hands. Each entry
 * carries its own model factory, so "the toy on the shelf" and "the toy you are
 * holding" are the same asset at two scales.
 *
 * Prices are here for flavour and for Mayhem mode. In normal mode the purse is
 * bottomless (`gameStore.spend`) and the HUD hides the money pill entirely —
 * which is why the panel says *Collect* rather than *Buy* there (see
 * `state/wording.ts`).
 */
/**
 * Name and blurb for each keyring, kept beside the kinds they name.
 *
 * `check:brevity` holds these to a title of 24 characters and a blurb of one
 * sentence of 50 — do not add `KNOWN_LONG` entries to buy room, write shorter.
 */
const KEYCHAIN_COPY: Record<KeychainKind, { displayName: string; blurb: string; hint: string; icon: IconName }> = {
  ripika: { displayName: 'RiPika Keychain', blurb: 'A tiny RiPika for your bag.', hint: 'A tiny yellow friend hangs at the keychain stall.', icon: 'paw' },
  star: {
    displayName: 'Star Keychain',
    blurb: 'A little star that swings when you walk.',
    hint: 'A little star swings at the keychain stall.',
    icon: 'star',
  },
  strawberry: {
    displayName: 'Strawberry Keychain',
    blurb: 'A tiny strawberry, never squashy.',
    hint: 'The keychain stall has a fruit you cannot eat.',
    icon: 'berry',
  },
  rainbow: {
    displayName: 'Rainbow Keychain',
    blurb: 'A whole rainbow, small enough to carry.',
    hint: 'The keychain stall has all the colours at once.',
    icon: 'rainbow',
  },
  heart: { displayName: 'Heart Keychain', blurb: 'A little heart bouncing on your bag.', hint: 'Somebody left their heart at the keychain stall.', icon: 'heart' },
  rumi: { displayName: 'Rumi Keychain', blurb: 'A tiny Rumi doll, ponytail and all.', hint: 'A tiny doll is waiting at the keychain stall.', icon: 'heart' },
  keebKerb: { displayName: 'Keeb-Kerb Keychain', blurb: "Won by finishing Keeb-Kerb's adventure!", hint: 'Finish the big adventure in the arcade.', icon: 'leaf' },
};

export type ShopId =
  | 'toy'
  | 'balloon'
  | 'candyFloss'
  | 'iceCream'
  | 'hat'
  | 'stickerPet'
  | 'surpriseEgg';

export interface ShopItem {
  /** Stable catalogue id, and the Cute-o-dex key. */
  readonly id: string;
  /**
   * Which shop unit sells it — or `'spookyHouse'` for the one entry that
   * isn't sold anywhere, only found (see the `candy.spookyHouse` entry in
   * `SHOP_ITEMS` below). Kept as
   * a union with `ShopId` rather than folded into it, so the exhaustive
   * `Record<ShopId, …>` tables in `fitouts.ts`/`Shops.ts` never have to know
   * about a shop that doesn't physically exist.
   */
  readonly shopId: ShopId | 'christmas' | 'spookyHouse' | 'keychainStall' | 'roofGarden' | 'reptileStall' | 'reptileNursery' | 'arcade' | 'fountain' | 'chipStall' | 'penguinStall';
  readonly displayName: string;
  /** One cheerful line under the name in the purchase panel. */
  readonly blurb: string;
  /**
   * What the Cute-o-dex says about it until she has one: where to look, never
   * the answer (Jim, 25 Dec 2026: *"don't give the game away but also don't
   * leave the player confused"*). One short, true sentence for a six-year-old.
   */
  readonly hint: string;
  /** Emoji for the panel and the inventory drawer. */
  readonly icon: IconName;
  readonly price: number;
  readonly kind: InventoryKind;
  readonly category: CuteCategory;
  /** Can be held in the hand (and later join the parade). */
  readonly carryable: boolean;
  /**
   * Fresh model, origin at the base, facing +Z; `null` while its {@link body}
   * is still on its way: {@link whenHere} waits for it, {@link modelWhenHere}
   * puts it in when it comes.
   */
  readonly model: (colour?: number | null) => AssetHandle | null;
  /** The colour it comes in, for a thing she can choose the colour of: the plain hats (`HAT_COLOURS`). */
  readonly ownColour?: number;
  /** Scale to use when it is in the player's hand. */
  readonly heldScale: number;
  /** True for stock that is only on sale sometimes — the rainbow floss. */
  readonly rare: boolean;
  /**
   * **A body that is a lazy file of its own** — Keeb-Kerb's and the axolotl's
   * (`KEEB_KERB_PET_BODY`, `AXOLOTL_PET_BODY`, `art/models/pets.ts`). `model()` builds only once
   * this has loaded. Omitted for everything whose body is code in the boot,
   * which is everything else. Anything building one she owns asks
   * {@link modelReady} first, and loads this when the answer is no.
   */
  readonly body?: LazyPart<unknown>;
  /** A `hat` that is a whole outfit with a hood: how she puts it on, or `null` while its {@link body} is on its way. */
  readonly outfit?: (her: HatWearer) => HatOn | null;
}

export const ICE_SCOOPS = {
  bubblegum: [PALETTE.markerPink],
  custard: [PALETTE.flowerYellow],
  minty: [PALETTE.markerMint],
  rainbow: [PALETTE.markerPink, PALETTE.flowerYellow, PALETTE.markerSky],
} as const;

/**
 * **Scales & Tails and the Nursery** — the Reptile House's stall and its
 * adoption stand (`world/reptileHouse/stall.ts`). Neither is a `ShopId`:
 * they are not castle units, so the exhaustive castle tables never hear of
 * them, exactly as `'keychainStall'` and `'roofGarden'` are not. The three
 * pets are the same `createPetSnake` the nursery's hatchlings are made of —
 * **the pet she adopts is the pet she saw** — and `kind: 'pet'` is what walks
 * them in the parade and seats them in the Cute-o-dex.
 */
export const REPTILE_ITEMS: readonly ShopItem[] = [
  {
    id: 'toy.noodlePlush',
    shopId: 'reptileStall',
    displayName: 'Noodle Plush',
    blurb: 'Soft, stripy and very huggable.',
    hint: 'The Reptile House shop has a long cuddly friend.',
    icon: 'teddy',
    price: 30,
    kind: 'toy',
    category: 'toy',
    carryable: true,
    ...drawnWith(REPTILE_CREATURES_GLB, (creatures) => createNoodlePlush(creatures)),
    heldScale: 0.4,
    rare: false,
  },
  {
    id: 'hat.snake',
    shopId: 'reptileStall',
    displayName: 'Snake Hat',
    blurb: 'A snake that sits on your head and smiles.',
    hint: 'A hat in the Reptile House shop smiles at you.',
    icon: 'snake',
    price: 35,
    kind: 'hat',
    category: 'hat',
    carryable: true,
    ...drawnWith(REPTILE_CREATURES_GLB, createSnakeHat),
    heldScale: 0.7,
    rare: false,
  },
  {
    id: 'balloon.snake',
    shopId: 'reptileStall',
    displayName: 'Snake Balloon',
    blurb: 'A long wobbly snake on a string.',
    hint: 'The Reptile House shop sells one on a string.',
    icon: 'balloon',
    price: 10,
    kind: 'balloon',
    category: 'balloon',
    carryable: true,
    ...drawnWith(TOY_BALLOONS_GLB, (toys) => createBalloon(toys, 'snake')),
    heldScale: 0.5,
    rare: false,
  },
  {
    id: 'candy.jellySnakes',
    shopId: 'reptileStall',
    displayName: 'Jelly Snakes',
    blurb: 'A bag of three, best eaten slowly.',
    hint: 'The Reptile House shop has a wobbly snack.',
    icon: 'candy',
    price: 10,
    kind: 'treat',
    category: 'candyfloss',
    carryable: true,
    model: () => createJellySnakes(),
    heldScale: 1,
    rare: false,
  },
  {
    // The snake egg (Jim, 2 October 2026: "put the two rides in" — the
    // other being the tortoise — and the spec's surprise-egg ask). Sold at
    // the stall, it hatches in the shop panel into one of the egg-only
    // hatchlings in `EGG_PRIZES` below, a baby snake in a colourway the
    // nursery does not sell.
    id: 'egg.snake',
    shopId: 'reptileStall',
    displayName: 'Snake Egg',
    blurb: 'Something small and wiggly is inside.',
    hint: 'The Reptile House shop sells a wiggly egg.',
    icon: 'egg',
    price: 20,
    kind: 'egg',
    category: 'egg',
    carryable: true,
    model: () => createSurpriseEgg(ART.snakeMint, PALETTE.markerLilac),
    heldScale: 0.7,
    rare: false,
  },
  {
    id: 'pet.snakeMint',
    shopId: 'reptileNursery',
    displayName: 'Minty Snake',
    blurb: 'A wiggly friend who follows you everywhere.',
    hint: 'A green baby in the Reptile House wants a home.',
    icon: 'snake',
    price: 30,
    kind: 'pet',
    category: 'pet',
    carryable: true,
    ...drawnWith(REPTILE_CREATURES_GLB, (creatures) => createPetSnake(creatures, 'mint')),
    heldScale: 0.45,
    rare: false,
  },
  {
    id: 'pet.snakeCoral',
    shopId: 'reptileNursery',
    displayName: 'Coral Snake',
    blurb: 'A wiggly friend who follows you everywhere.',
    hint: 'A peachy baby in the Reptile House wants a home.',
    icon: 'snake',
    price: 30,
    kind: 'pet',
    category: 'pet',
    carryable: true,
    ...drawnWith(REPTILE_CREATURES_GLB, (creatures) => createPetSnake(creatures, 'coral')),
    heldScale: 0.45,
    rare: false,
  },
  {
    id: 'pet.snakeRainbow',
    shopId: 'reptileNursery',
    displayName: 'Rainbow Snake',
    blurb: 'Very rare, and every colour at once.',
    hint: 'A rare baby is sometimes at the Reptile House.',
    icon: 'rainbow',
    price: 30,
    kind: 'pet',
    category: 'pet',
    carryable: true,
    ...drawnWith(REPTILE_CREATURES_GLB, (creatures) => createPetSnake(creatures, 'rainbow')),
    heldScale: 0.45,
    rare: true,
  },
];

/** The Penguin House's stall (`world/penguinHouse/stall.ts`), and what it sells. */
export const PENGUIN_SUIT_ITEM: ShopItem = {
  id: 'hat.penguinSuit',
  shopId: 'penguinStall',
  displayName: 'Penguin Suit',
  blurb: 'Put it on and waddle!',
  hint: 'The penguins know a stall with one your size.',
  icon: 'penguin',
  price: 40,
  kind: 'hat',
  category: 'hat',
  carryable: true,
  ...drawnWith(PENGUIN_SUIT, (suit) => suit.createPenguinSuit()),
  outfit: (her) => PENGUIN_SUIT.loaded?.wearPenguinSuit(her) ?? null,
  heldScale: 0.4,
  rare: false,
};

/** The Santa hat's catalogue id. */
const SANTA_HAT_ID = 'hat.santa';

/** A hat's model, and the colour it comes in where she can choose one. */
function hat(kind: PlainHatKind): Pick<ShopItem, 'model' | 'ownColour'> {
  const ownColour = HAT_COLOURS[kind];
  return { model: (colour) => createHat(kind, colour), ...(ownColour === undefined ? {} : { ownColour }) };
}

export const SHOP_ITEMS: readonly ShopItem[] = [
  // ------------------------------------------------------------------- toys
  /**
   * **RiPika, and she is a pet.**
   *
   * She was `toy.ripika`, `kind: 'toy'`, `category: 'toy'` — while being the
   * companion every player starts with and the first entry in the character
   * creator's *starting pet* list. Jim ruled on 30 August 2026 that the id
   * should say what she is.
   *
   * `shopId` stays `'toy'`: she is a pet, but she is still bought at the toy
   * shop, and moving stock between shops is a different change nobody asked
   * for. `petKindsForShop` reads the *species* off the id, so this entry does
   * not put her in the sticker & pet shop's pen.
   *
   * **Saves written before the rename keep her**: they carry an item whose id
   * is `toy.ripika`, and `state/save.ts`'s `renameRipikaToPet` — the `1 → 2`
   * step behind {@link SAVE_VERSION} — rewrites it, in the inventory *and* in
   * the Cute-o-dex, on load. Nothing is lost and nobody starts again. If you
   * are here because a returning save is behaving oddly, that migration is
   * where to look, not this entry.
   */
  {
    id: 'pet.ripika',
    shopId: 'toy',
    displayName: 'RiPika',
    blurb: 'The electric yellow mouse!',
    hint: 'A yellow friend sits with the toys in the castle.',
    icon: 'bolt',
    price: 40,
    kind: 'pet',
    category: 'pet',
    carryable: true,
    model: () => createRipika(),
    heldScale: 0.3,
    rare: false,
  },
  {
    id: 'toy.biscuit',
    shopId: 'toy',
    displayName: 'Biscuit',
    blurb: 'A teddy in a red jumper with two hearts.',
    hint: 'Somebody in the castle sells cuddly friends.',
    icon: 'teddy',
    price: 45,
    kind: 'toy',
    category: 'toy',
    carryable: true,
    model: () => createBiscuit(),
    heldScale: 0.32,
    rare: false,
  },
  {
    id: 'toy.star',
    shopId: 'toy',
    displayName: 'Twinkle Star',
    blurb: 'A squishy star with a very small smile.',
    hint: 'Something squishy twinkles in the castle toy shop.',
    icon: 'star',
    price: 20,
    kind: 'toy',
    category: 'toy',
    carryable: true,
    model: () => createStarToy(PALETTE.flowerYellow),
    heldScale: 0.62,
    rare: false,
  },

  // The toy shop's one gadget, and Eleri's own ask: *"add a shop that sells a
  // jet pack, and when you use it your pet gets one too."* Not `carryable` —
  // it goes straight onto her back on purchase (`GameStore.buy`) rather than
  // into her hands, because a child who has just bought a jet pack wants to
  // fly, and a rocket carried like a shopping bag is nobody's idea of one.
  {
    id: 'gear.jetpack',
    shopId: 'toy',
    displayName: 'Jet Pack',
    blurb: 'Press fly and off you go!',
    hint: 'The castle toy shop sells a way to fly!',
    icon: 'rocket',
    price: 60,
    kind: 'jetpack',
    // Filed under Toys in the Cute-o-dex, which is where it is sold and what it
    // is: a toy rocket. A section of its own would be a page with one thing on.
    category: 'toy',
    carryable: false,
    model: () => createJetpack(),
    // Never in a hand, so this is only ever read by code that does not run for
    // it. Kept at the neutral 1 rather than 0, so a future carried-gear feature
    // starts from life size rather than from a thing that has vanished.
    heldScale: 1,
    rare: false,
  },

  // --------------------------------------------------------------- balloons
  {
    id: 'balloon.dalmatian',
    shopId: 'balloon',
    displayName: 'Fire Pup',
    blurb: 'A fire-fighting dalmatian pup balloon.',
    hint: 'A spotty pup floats at the castle balloon stall.',
    icon: 'paw',
    price: 25,
    kind: 'balloon',
    category: 'balloon',
    carryable: true,
    ...drawnWith(TOY_BALLOONS_GLB, (toys) => createBalloon(toys, 'dalmatian')),
    heldScale: 0.72,
    rare: false,
  },
  {
    id: 'balloon.corgi',
    shopId: 'balloon',
    displayName: 'Flying Corgi',
    blurb: 'Pink flying glasses. Hold on tight and float!',
    hint: 'Somebody in the castle sells a pup who can fly.',
    icon: 'paw',
    price: 30,
    kind: 'balloon',
    category: 'balloon',
    carryable: true,
    ...drawnWith(TOY_BALLOONS_GLB, (toys) => createBalloon(toys, 'corgi')),
    heldScale: 0.72,
    rare: false,
  },
  {
    id: 'balloon.chicken',
    shopId: 'balloon',
    displayName: 'Chicken-looter',
    blurb: 'A white and red chicken. Watch your snacks!',
    hint: 'Look up for a cheeky bird at a castle stall.',
    icon: 'paw',
    price: 28,
    kind: 'balloon',
    category: 'balloon',
    carryable: true,
    ...drawnWith(TOY_BALLOONS_GLB, (toys) => createBalloon(toys, 'chicken')),
    heldScale: 0.72,
    rare: false,
  },
  {
    id: 'balloon.keebKerb',
    shopId: 'balloon',
    displayName: 'Keeb-Kerb Balloon',
    blurb: 'Puffier than ever!',
    hint: 'Somebody puffy floats at the castle balloon stall.',
    icon: 'leaf',
    price: 30,
    kind: 'balloon',
    category: 'balloon',
    carryable: true,
    ...drawnWith(TOY_BALLOONS_GLB, (toys) => createBalloon(toys, 'keebKerb')),
    heldScale: 0.72,
    rare: false,
  },

  // ------------------------------------------------------------ candy floss
  {
    id: 'floss.pink',
    shopId: 'candyFloss',
    displayName: 'Pink Candy Floss',
    blurb: 'A cloud of pink fluff on a stick.',
    hint: 'Follow your nose to the fluffy castle stall.',
    icon: 'candy',
    price: 8,
    kind: 'treat',
    category: 'candyfloss',
    carryable: true,
    model: () => createCandyFloss('pink'),
    heldScale: 1.2,
    rare: false,
  },
  {
    id: 'floss.blue',
    shopId: 'candyFloss',
    displayName: 'Blue Candy Floss',
    blurb: 'Tastes like the sky, apparently.',
    hint: 'A castle stall sells fluff the colour of the sky.',
    icon: 'heart',
    price: 8,
    kind: 'treat',
    category: 'candyfloss',
    carryable: true,
    model: () => createCandyFloss('blue'),
    heldScale: 1.2,
    rare: false,
  },
  {
    id: 'floss.rainbow',
    shopId: 'candyFloss',
    displayName: 'Rainbow Candy Floss',
    blurb: 'Very rare — only when the machine feels like it!',
    hint: 'The castle fluff stall only has this sometimes.',
    icon: 'rainbow',
    price: 15,
    kind: 'treat',
    category: 'candyfloss',
    carryable: true,
    model: () => createCandyFloss('rainbow'),
    heldScale: 1.2,
    rare: true,
  },

  // -------------------------------------------------------------- ice cream
  {
    id: 'ice.bubblegum',
    shopId: 'iceCream',
    displayName: 'Bubblegum Wobble',
    blurb: 'One scoop. It wobbles when you walk.',
    hint: 'A wobbly pink scoop waits at a castle stall.',
    icon: 'iceCream',
    price: 10,
    kind: 'treat',
    category: 'icecream',
    carryable: true,
    model: () => createIceCream(ICE_SCOOPS.bubblegum),
    heldScale: 1.3,
    rare: false,
  },
  {
    id: 'ice.custard',
    shopId: 'iceCream',
    displayName: 'Custard & Sprinkles',
    blurb: 'Silly, and a little bit lovely.',
    hint: 'A yellow scoop with sprinkles is in the castle.',
    icon: 'iceCream',
    price: 10,
    kind: 'treat',
    category: 'icecream',
    carryable: true,
    model: () => createIceCream(ICE_SCOOPS.custard),
    heldScale: 1.3,
    rare: false,
  },
  {
    id: 'ice.minty',
    shopId: 'iceCream',
    displayName: 'Minty Moon',
    blurb: 'Green as a moon that ate too much mint.',
    hint: 'The castle ice cream stall has a green one.',
    icon: 'moon',
    price: 10,
    kind: 'treat',
    category: 'icecream',
    carryable: true,
    model: () => createIceCream(ICE_SCOOPS.minty),
    heldScale: 1.3,
    rare: false,
  },
  {
    id: 'ice.rainbowTriple',
    shopId: 'iceCream',
    displayName: 'Triple-Decker Rainbow',
    blurb: 'Three whole scoops. The famous one.',
    hint: 'The tallest treat in the castle is very cold.',
    icon: 'rainbow',
    price: 18,
    kind: 'treat',
    category: 'icecream',
    carryable: true,
    model: () => createIceCream(ICE_SCOOPS.rainbow),
    heldScale: 1.05,
    rare: false,
  },

  // -------------------------------------------------------------------- hats
  {
    id: 'chips.plain',
    shopId: 'chipStall',
    displayName: 'Chips',
    blurb: 'Hot golden chips, with any sauce you like.',
    hint: 'Look for the biggest carton in the park.',
    icon: 'chips',
    price: 0,
    kind: 'treat',
    category: 'snack',
    carryable: true,
    model: () => chipStallModel().createChips(),
    heldScale: 1,
    rare: false,
    body: CHIP_STALL_MODEL,
  },
  {
    id: 'hat.party',
    shopId: 'hat',
    displayName: 'Party Hat',
    blurb: 'Pointy, with a bobble on top.',
    hint: 'The castle hat shop is ready for a birthday.',
    icon: 'sparkle',
    price: 12,
    kind: 'hat',
    category: 'hat',
    carryable: true,
    ...hat('party'),
    heldScale: 0.7,
    rare: false,
  },
  {
    id: 'hat.crown',
    shopId: 'hat',
    displayName: 'Sparkly Crown',
    blurb: 'For being in charge of the whole park.',
    hint: 'Kings and queens shop for this in the castle.',
    icon: 'crown',
    price: 22,
    kind: 'hat',
    category: 'hat',
    carryable: true,
    ...hat('crown'),
    heldScale: 0.7,
    rare: false,
  },
  {
    id: 'hat.bobble',
    shopId: 'hat',
    displayName: 'Bobble Hat',
    blurb: 'Woolly, warm, enormous bobble.',
    hint: 'On cold days, try the hat shop in the castle.',
    icon: 'hat',
    price: 14,
    kind: 'hat',
    category: 'hat',
    carryable: true,
    ...hat('bobble'),
    heldScale: 0.7,
    rare: false,
  },
  {
    id: 'hat.sun',
    shopId: 'hat',
    displayName: 'Sun Hat',
    blurb: 'A brim as wide as a small table.',
    hint: 'A castle shop can keep the sun off your nose.',
    icon: 'hat',
    price: 16,
    kind: 'hat',
    category: 'hat',
    carryable: true,
    ...hat('sun'),
    heldScale: 0.7,
    rare: false,
  },
  {
    id: 'hat.flower',
    shopId: 'hat',
    displayName: 'Flower Crown',
    blurb: 'Six blossoms on a leafy band.',
    hint: 'Somebody in the castle sells a hat that blooms.',
    icon: 'flower',
    price: 18,
    kind: 'hat',
    category: 'hat',
    carryable: true,
    ...hat('flower'),
    heldScale: 0.7,
    rare: false,
  },
  {
    id: 'hat.cap',
    shopId: 'hat',
    displayName: 'Cheery Cap',
    blurb: 'Minty, with a little green peak.',
    hint: 'A minty hat with a peak is for sale in the castle.',
    icon: 'hat',
    price: 12,
    kind: 'hat',
    category: 'hat',
    carryable: true,
    ...hat('cap'),
    heldScale: 0.7,
    rare: false,
  },
  {
    id: 'hat.ripikaHat',
    shopId: 'hat',
    displayName: 'RiPika Cap',
    blurb: 'A plush cap with RiPika ears and cheeks.',
    hint: 'Look for yellow ears in the castle hat shop.',
    icon: 'bolt',
    price: 30,
    kind: 'hat',
    category: 'hat',
    carryable: true,
    ...hat('ripikaHat'),
    heldScale: 0.7,
    rare: false,
  },
  {
    id: 'hat.puff',
    shopId: 'hat',
    displayName: `${PUFF_DISPLAY_NAME} Hat`,
    blurb: 'A humming pink hood with floppy earflaps.',
    hint: 'Look for floppy ears in the castle hat shop.',
    icon: 'bow',
    price: 26,
    kind: 'hat',
    category: 'hat',
    carryable: true,
    ...hat('puff'),
    heldScale: 0.7,
    rare: false,
  },

  // The Santa hat: never on a shop's shelf (`shopId` names no real shop), but in
  // her wardrobe and the character creator all December ({@link hatsToWear}).
  // Here all year, so a game saved with it on still finds it.
  {
    id: SANTA_HAT_ID,
    shopId: 'christmas',
    displayName: 'Santa Hat',
    blurb: 'Red and fluffy, for the snowy days.',
    hint: 'Look in your wardrobe when it is Christmas time.',
    icon: 'santaHat',
    price: 0,
    kind: 'hat',
    category: 'hat',
    carryable: true,
    ...hat('santa'),
    heldScale: 0.7,
    rare: false,
  },

  // ------------------------------------------------------- stickers and pets
  {
    id: 'sticker.stars',
    shopId: 'stickerPet',
    displayName: 'Star Stickers',
    blurb: 'A whole sheet of twinkly stars.',
    hint: 'Twinkly sheets are sold beside the castle pets.',
    icon: 'sparkle',
    price: 6,
    kind: 'sticker',
    category: 'sticker',
    carryable: true,
    model: () => createStickerSheet(PALETTE.blossomWhite, PALETTE.flowerYellow),
    heldScale: 0.65,
    rare: false,
  },
  {
    id: 'sticker.hearts',
    shopId: 'stickerPet',
    displayName: 'Heart Stickers',
    blurb: 'Shiny hearts for absolutely everything.',
    hint: 'The castle pet stall has something shiny and pink.',
    icon: 'heart',
    price: 6,
    kind: 'sticker',
    category: 'sticker',
    carryable: true,
    model: () => createStickerSheet(PALETTE.stonePinkLight, PALETTE.markerPink),
    heldScale: 0.65,
    rare: false,
  },
  {
    id: 'pet.bunny',
    shopId: 'stickerPet',
    displayName: 'Little Bunny',
    blurb: 'Hops. Will follow you about.',
    hint: 'Look for long ears at the castle pet stall.',
    icon: 'paw',
    price: 35,
    kind: 'pet',
    category: 'pet',
    carryable: true,
    model: () => createPet('bunny'),
    heldScale: 0.45,
    rare: false,
  },
  {
    id: 'pet.kitten',
    shopId: 'stickerPet',
    displayName: 'Little Kitten',
    blurb: 'Very small, very pleased with itself.',
    hint: 'Somebody at the castle pet stall says miaow.',
    icon: 'paw',
    price: 35,
    kind: 'pet',
    category: 'pet',
    carryable: true,
    model: () => createPet('kitten'),
    heldScale: 0.45,
    rare: false,
  },
  {
    id: 'pet.mouse',
    shopId: 'stickerPet',
    displayName: 'Little Mouse',
    blurb: 'Lilac, whiskery, likes pockets.',
    hint: 'Somebody whiskery is at the castle pet stall.',
    icon: 'paw',
    price: 35,
    kind: 'pet',
    category: 'pet',
    carryable: true,
    model: () => createPet('mouse'),
    heldScale: 0.45,
    rare: false,
  },
  {
    id: 'pet.puff',
    shopId: 'stickerPet',
    displayName: PUFF_DISPLAY_NAME,
    blurb: 'A jiggly pink puff who bursts into little songs.',
    hint: 'Listen for little songs at the castle pet stall.',
    icon: 'note',
    price: 38,
    kind: 'pet',
    category: 'pet',
    carryable: true,
    model: () => createPet('puff'),
    heldScale: 0.45,
    rare: false,
  },
  // Keeb-Kerb, the arcade game's hero (#799). On no shelf: she asks it
  // while it wanders inside the arcade (Jim, 2 Dec 2026; `keebKerbPet.ts`).
  KEEB_KERB_PET,
  // The axolotl who lives in the fountain (#1070). On no shelf either.
  AXOLOTL_PET,

  /**
   * **The green RiPika, met in the roof garden's long grass** (issue #406).
   *
   * Not for sale anywhere — `shopId: 'roofGarden'` is not a real shop unit, the
   * same trick `candy.spookyHouse` uses for the one sweet you can only find.
   * She exists in the catalogue because **the pet she asks must be the pet
   * she owns**: the parade, the Cute-o-dex, the hotel bed and the ferris wheel
   * all take a catalogue id, so an animal with no entry would be a
   * creature the rest of the game could not talk about.
   *
   * A separate entry from `pet.ripika` rather than a flag on it, because they
   * are genuinely two different-looking animals a child can own at once — and
   * `model` proves they are not two different *bodies*: it is the same
   * `createRipika()`, handed {@link WILD_RIPIKA_PALETTE}.
   */
  {
    id: 'pet.ripikaWild',
    shopId: 'roofGarden',
    displayName: 'RiPika',
    blurb: 'A mossy green one, from the long grass!',
    hint: 'Watch the long grass on top of the castle.',
    icon: 'leaf',
    price: 0,
    kind: 'pet',
    category: 'pet',
    carryable: true,
    model: () => createRipika({ palette: WILD_RIPIKA_PALETTE }),
    heldScale: 0.3,
    rare: false,
  },

  // ----------------------------------------------------------- surprise eggs
  {
    id: 'egg.surprise',
    shopId: 'surpriseEgg',
    displayName: 'Surprise Egg',
    blurb: 'Nobody knows what is inside. Not even the shop.',
    hint: 'Somebody in the castle sells mystery eggs.',
    icon: 'egg',
    price: 20,
    kind: 'egg',
    category: 'egg',
    carryable: true,
    model: () => createSurpriseEgg(PALETTE.stonePinkLight, PALETTE.markerLilac),
    heldScale: 0.7,
    rare: false,
  },

  // --------------------------------------------------------- the spooky house
  // Not sold anywhere — poured out by the mouth in the spooky house mini-game
  // (`minigames/spookyHouse/candyShower.ts`). `shopId: 'spookyHouse'` never
  // matches a real `ShopId`, so `itemsForShop` never puts it on a shelf; living
  // in `SHOP_ITEMS` is only so the Cute-o-dex (`ui/CuteODex.ts`, built from
  // `DEX_ITEMS`) picks it up without a second list to keep
  // in step. One entry, not one per shower colour — the colours are a visual
  // flourish (see the comment on `CANDY_COLOURS` in `candyShower.ts`), not
  // different things to collect. Filed under the existing "Candy floss"
  // Cute-o-dex page since it is a `treat` exactly like its neighbours there.
  {
    id: 'candy.spookyHouse',
    shopId: 'spookyHouse',
    displayName: 'Spooky Sweet',
    blurb: 'A sweet from the giggling mouth.',
    hint: 'The Spooky House mouth loves quick, quick taps.',
    icon: 'candy',
    price: 0,
    kind: 'treat',
    category: 'candyfloss',
    carryable: true,
    model: () => createSpookyCandy(),
    heldScale: 0.9,
    rare: false,
  },

  // ----------------------------------------------------------- the keychains
  // Collected at the garden stall, never bought — hence `price: 0`, and hence
  // `shopId: 'keychainStall'`, which matches no real `ShopId` so `itemsForShop`
  // never puts one on a shelf inside the tower. Same trick as
  // `candy.spookyHouse` above, and for the same reason: being in `SHOP_ITEMS`
  // is what gets them the Cute-o-dex page, the save, the counts, the brevity
  // check and the asset check with no second list to keep in step.
  //
  // Not `carryable` and not paradeable. A keychain is worn on the bag or it is
  // on her shelf; there is no third thing it can be doing, which is what makes
  // `wearableSlot('keychain')` the only sensible answer to choosing one in the
  // Cute-o-dex.
  ...KEYCHAIN_KINDS.map((kind) => ({
    id: `keychain.${kind}`,
    shopId: 'keychainStall' as const,
    ...KEYCHAIN_COPY[kind],
    price: 0,
    kind: 'keychain' as const,
    category: 'keychain' as const,
    carryable: false,
    model: () => createKeychain(kind),
    // Never held — kept sane rather than zero so a preview that scales by it
    // cannot collapse the keyring to nothing.
    heldScale: 1,
    rare: false,
  })),
  // **The keychains nobody collects at the stall** (#791): Keeb-Kerb's is won
  // by finishing The Adventures of Keeb-Kerb in the arcade, and that is the
  // only way in (`world/arcade/keebKerbKeychain.ts`). `shopId: 'arcade'`
  // matches no shop and no rack — the stall's rack is `KEYCHAIN_KINDS`, which
  // does not hold these — so it is on no shelf anywhere, while being here
  // still gets it the Cute-o-dex page, the save and the asset checks.
  ...EXCLUSIVE_KEYCHAIN_KINDS.map((kind) => ({
    id: `keychain.${kind}`,
    shopId: 'arcade' as const,
    ...KEYCHAIN_COPY[kind],
    price: 0,
    kind: 'keychain' as const,
    category: 'keychain' as const,
    carryable: false,
    model: () => createKeychain(kind),
    heldScale: 1,
    rare: false,
  })),
  // The Reptile House's stall and nursery — see `REPTILE_ITEMS` above.
  ...REPTILE_ITEMS,
];

/** Every hat her wardrobe and the character creator offer: the hat shop's, and in December the Santa hat, first. */
export function hatsToWear(): ShopItem[] {
  return SHOP_ITEMS.filter((item) => item.shopId === 'hat' || (item.id === SANTA_HAT_ID && isChristmas())).sort(
    (a, b) => Number(b.id === SANTA_HAT_ID) - Number(a.id === SANTA_HAT_ID),
  );
}

export function itemsForShop(shopId: ShopItem['shopId']): ShopItem[] {
  return SHOP_ITEMS.filter((item) => item.shopId === shopId);
}

/**
 * The pet species a given shop actually **sells**.
 *
 * `PET_KINDS` answers a different question — *which pet bodies can `pets.ts`
 * build?* — and the two stopped being the same list the moment RiPika became a
 * {@link PetKind} while still being sold as `pet.ripika` in the toy shop. A
 * display that iterates `PET_KINDS` is therefore advertising stock its shop
 * does not carry, which is what the sticker & pet shop's pen did the first time
 * this was tried.
 *
 * Reading the species off the id's tail is the same move
 * `Hotel.paradePetKind()` makes, and for the same reason: **the species lives
 * in the catalogue `id`, not in `kind`** (`kind` is the category — `'pet'`,
 * `'toy'`). So a pet the shop gains tomorrow shows up in its own pen the day it
 * is added, with no second list to keep in step.
 */
export function petKindsForShop(shopId: ShopId): PetKind[] {
  const known: readonly string[] = PET_KINDS;
  return itemsForShop(shopId)
    .filter((item) => item.kind === 'pet')
    .map((item) => item.id.slice(item.id.lastIndexOf('.') + 1))
    .filter((species): species is PetKind => known.includes(species));
}

/** What the chips stall in the park sells (`world/chipStall/ChipStall.ts`): she puts the sauce on herself. */
export function theChips(): ShopItem {
  return SHOP_ITEMS.find((item) => item.shopId === 'chipStall')!;
}

/**
 * The five keychains, in catalogue order — the garden stall's whole display.
 *
 * `itemsForShop` cannot answer this: it takes a real {@link ShopId}, and
 * `'keychainStall'` deliberately is not one (see {@link ShopItem.shopId}'s own
 * doc comment). One small function rather than a second filter written out at
 * the call site, so `world/KeychainShop.ts` and `ui/KeychainPanel.ts` cannot
 * quietly disagree about which five entries the stall means.
 */
export function keychainItems(): readonly ShopItem[] {
  return SHOP_ITEMS.filter((item) => item.shopId === 'keychainStall');
}

/**
 * What can be inside a surprise egg.
 *
 * Four prizes, all of them small models the game already has, so a hatch never
 * has to load anything. They are catalogue entries in their own right — the
 * Cute-o-dex has to be able to say "you found the egg RiPika" — but they are not
 * on any shelf, which is what `SHOP_ITEMS` means. They are what the Cute-o-dex's
 * "Surprise eggs" shelf holds; the eggs themselves have no space there
 * ({@link DEX_ITEMS}).
 */
export const EGG_PRIZES: readonly ShopItem[] = [
  {
    id: 'egg.prize.ripika',
    shopId: 'surpriseEgg',
    displayName: 'Tiny RiPika',
    blurb: 'It was RiPika all along!',
    hint: 'A castle egg might have a yellow friend inside.',
    icon: 'bolt',
    price: 0,
    kind: 'toy',
    category: 'egg',
    carryable: true,
    model: () => createRipika(),
    heldScale: 0.24,
    rare: false,
  },
  {
    id: 'egg.prize.biscuit',
    shopId: 'surpriseEgg',
    displayName: 'Tiny Biscuit',
    blurb: 'A teeny teddy in a red jumper.',
    hint: 'A teeny bear naps in one of the castle eggs.',
    icon: 'teddy',
    price: 0,
    kind: 'toy',
    category: 'egg',
    carryable: true,
    model: () => createBiscuit(),
    heldScale: 0.26,
    rare: false,
  },
  {
    id: 'egg.prize.star',
    shopId: 'surpriseEgg',
    displayName: 'Tiny Star',
    blurb: 'A squishy star, folded up small.',
    hint: 'Crack a castle egg and something may twinkle.',
    icon: 'star',
    price: 0,
    kind: 'toy',
    category: 'egg',
    carryable: true,
    model: () => createStarToy(PALETTE.markerLilac),
    heldScale: 0.5,
    rare: false,
  },
  {
    id: 'egg.prize.mouse',
    shopId: 'surpriseEgg',
    displayName: 'Tiny Mouse',
    blurb: 'A whiskery lilac mouse, fast asleep.',
    hint: 'Something tiny is asleep in a castle egg.',
    icon: 'paw',
    price: 0,
    kind: 'pet',
    category: 'egg',
    carryable: true,
    model: () => createPet('mouse'),
    heldScale: 0.4,
    rare: false,
  },
  // ---------------------------------------------------- the snake egg's
  // What `egg.snake` (the Reptile House stall) hatches: baby snakes in the
  // three colourways the nursery does not sell, so an egg is the only way to
  // own one. `shopId: 'reptileStall'` is what `eggPrize` filters on — the
  // mall's egg never hatches a snake and the snake egg never a biscuit.
  {
    id: 'egg.prize.snakeCorn',
    shopId: 'reptileStall',
    displayName: 'Corn Snake Baby',
    blurb: 'Orange and stripy, and all yours.',
    hint: 'A Reptile House egg might hatch orange stripes.',
    icon: 'snake',
    price: 0,
    kind: 'pet',
    category: 'egg',
    carryable: true,
    ...drawnWith(REPTILE_CREATURES_GLB, (creatures) => createPetSnake(creatures, 'corn')),
    heldScale: 0.45,
    rare: false,
  },
  {
    id: 'egg.prize.snakeEmerald',
    shopId: 'reptileStall',
    displayName: 'Emerald Snake Baby',
    blurb: 'Bright green, and already looking for a tree.',
    hint: 'Something green might hatch in the Reptile House.',
    icon: 'snake',
    price: 0,
    kind: 'pet',
    category: 'egg',
    carryable: true,
    ...drawnWith(REPTILE_CREATURES_GLB, (creatures) => createPetSnake(creatures, 'emerald')),
    heldScale: 0.45,
    rare: false,
  },
  {
    id: 'egg.prize.snakeMilk',
    shopId: 'reptileStall',
    displayName: 'Milk Snake Baby',
    blurb: 'Red, black and cream bands, very smart.',
    hint: 'Try the wiggly eggs in the Reptile House shop.',
    icon: 'snake',
    price: 0,
    kind: 'pet',
    category: 'egg',
    carryable: true,
    ...drawnWith(REPTILE_CREATURES_GLB, (creatures) => createPetSnake(creatures, 'milk')),
    heldScale: 0.45,
    rare: false,
  },
];

/**
 * Every catalogue entry there is, on sale or not — the shelves and the egg
 * prizes in one list.
 *
 * Exported because "everything a child can end up owning" is a real question
 * with real askers: {@link shopItem}'s own index below, and
 * `world/hotel/petBedFit.ts`, which measures every companion in it to find out
 * how big a pet bed has to be. A second `[...SHOP_ITEMS, ...EGG_PRIZES]`
 * written out at a call site is a list that stops being every entry the day a
 * third table appears.
 */
export const ALL_CATALOGUE_ITEMS: readonly ShopItem[] = [...SHOP_ITEMS, ...EGG_PRIZES, PENGUIN_SUIT_ITEM];

/**
 * Every catalogue entry the Cute-o-dex has a space for — the one list its
 * count, its shelves and its completion parade are all read from
 * (`ui/CuteODex.ts`), and what the `/cute-o-dex` deep link stocks from.
 *
 * Everything she can end up owning, less what is opened where it is bought
 * (`opensWhenBought` — the eggs). Jim, 20 Dec 2026: *"the egg doesn't need to
 * be counted in the cute o dex or have a space on the shelf. Just the thing
 * inside the egg."* The eggs stay in the catalogue — the shops sell them and
 * the hatch draws them — and their prizes in {@link EGG_PRIZES} are in here.
 */
export const DEX_ITEMS: readonly ShopItem[] = ALL_CATALOGUE_ITEMS.filter(
  // Nor the Santa hat: a space that could only be filled in December would hold back her 100% all year.
  // Nor what the Penguin House sells, until it stands in the park.
  (item) => !opensWhenBought(item.kind) && item.id !== SANTA_HAT_ID && (PENGUIN_HOUSE_IN_PARK || item !== PENGUIN_SUIT_ITEM),
);

/**
 * Every lazy {@link ShopItem.body} in the catalogue for
 * whatever has to build every companion rather than only hers: the hotel,
 * whose statues stand one of every pet and whose beds are measured off every
 * companion (`Hotel.furnish`, `world/interiors.ts`).
 */
export const LAZY_BODIES: readonly LazyPart<unknown>[] = [
  ...new Set(ALL_CATALOGUE_ITEMS.flatMap((item) => (item.body ? [item.body] : []))),
];

/**
 * Look-up by id.
 *
 * Built after both tables so that a look-up by id finds egg prizes too — the
 * carried-item system is handed an id and has no idea whether it came off a
 * shelf or out of an egg.
 */
const BY_ID = new Map<string, ShopItem>(ALL_CATALOGUE_ITEMS.map((item) => [item.id, item]));

export function shopItem(id: string): ShopItem | null {
  return BY_ID.get(id) ?? null;
}

/** Whether `model()` can build now: always, unless the item's {@link ShopItem.body} is still loading. */
export function modelReady(item: ShopItem): boolean {
  return item.body === undefined || item.body.loaded !== null;
}

/** `model()`, as soon as there is one. Rejects if what it is drawn with cannot be had. */
export async function whenHere(item: ShopItem, colour?: number | null): Promise<AssetHandle> {
  const now = item.model(colour);
  if (now) return now;
  await item.body?.load();
  const made = item.model(colour);
  if (!made) throw new Error(`${item.id}: no model, and what it is drawn with is here`);
  return made;
}

/**
 * `model()`, or, while the item's {@link ShopItem.body} is still on its way, an
 * empty `root` that the thing is put into when it is here, fading in if it is
 * in the picture (`core/arrivals.ts`). For what somebody wears.
 */
export function modelWhenHere(item: ShopItem, colour?: number | null, here?: (made: AssetHandle) => void): AssetHandle {
  const now = item.model(colour);
  if (now) return now;
  const root = new Group();
  whenHere(item, colour).then(
    (made) => {
      root.add(made.root);
      arrive(made.root);
      here?.(made);
    },
    (error: unknown) => console.error(`Land of Good Places: ${item.displayName} did not load`, error),
  );
  return { root, height: 0 };
}

/**
 * The lazy bodies of everything she owns, for the boot to fetch alongside the
 * game (`main.ts`), so her line is whole on the first frame rather than one
 * companion joining a moment late.
 */
export function ownedLazyBodies(state: GameState): LazyPart<unknown>[] {
  const bodies = new Set<LazyPart<unknown>>();
  for (const owned of state.inventory) {
    const body = shopItem(owned.id)?.body;
    if (body) bodies.add(body);
  }
  return [...bodies];
}

/**
 * Picks a prize for the egg a shop sells. `seed` should be the purchase
 * number, so it is repeatable; `shopId` is the egg's own shop, so the mall's
 * surprise egg draws from its prizes and the Reptile House's snake egg from
 * its hatchlings — one table, filtered, never two lists kept in step.
 */
export function eggPrize(seed: number, shopId: ShopItem['shopId']): ShopItem {
  const prizes = EGG_PRIZES.filter((prize) => prize.shopId === shopId);
  if (prizes.length === 0) throw new Error(`catalogue: no egg prizes for '${shopId}'`);
  const rng = new Rng(4242 + seed * 977);
  return rng.pick(prizes);
}

/**
 * Whether the rainbow candy floss is on sale right now.
 *
 * It appears for one short window on *some* days, which is the whole point of a
 * rare thing: a child who wants it has to come back and look. Seeded off the day
 * number, so the window is the same for everyone playing that day and a shop
 * that says "back soon!" is telling the truth.
 */
export function rainbowFlossAvailable(day: number, timeOfDay: number): boolean {
  const window = rainbowFlossWindow(day);
  if (!window) return false;
  return timeOfDay >= window[0] && timeOfDay < window[1];
}

/** The day's rainbow window as `[start, end]` in clock fractions, or null. */
export function rainbowFlossWindow(day: number): [number, number] | null {
  const rng = new Rng(9001 + day * 7919);
  // Roughly three days in five have one at all.
  if (!rng.chance(0.6)) return null;
  const start = rng.range(0.26, 0.76);
  return [start, start + 0.16];
}
