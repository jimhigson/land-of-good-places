/**
 * The shape of everything the game remembers.
 *
 * This is deliberately a plain data description with no behaviour: systems read
 * it, a handful of actions write it, and the UI subscribes to it. Adding a new
 * feature usually means adding a field here plus an action in `store.ts`.
 */

/**
 * ## Why the string unions below are written as `as const` arrays
 *
 * Every one of them is also a *runtime* question, because a save file read
 * back off disk is untyped: `state/save.ts` has to ask "is this string still a
 * hair style?" before handing it to the art layer. Writing the union as a bare
 * `type` would mean keeping a second, hand-written list of the same words in
 * the validator — and the day somebody adds a ninth hair style and forgets the
 * second list, every save with that hair in it quietly loads as `bunches`.
 *
 * Deriving the type *from* the list makes that drift impossible: there is one
 * list, the type follows it, and adding a value is a one-line change that the
 * validator picks up for free.
 */

/** Normal = you cannot lose. Mayhem = grown-up mode with health and real money. */
export const GAME_MODES = ['normal', 'mayhem'] as const;
export type GameMode = (typeof GAME_MODES)[number];

/** Which body the player is wearing. Only `kid` exists so far (step 7 adds animals). */
export const CHARACTER_KINDS = ['kid', 'bunny', 'kitten', 'mouse'] as const;
export type CharacterKind = (typeof CHARACTER_KINDS)[number];

/**
 * Where a collected cute thing currently is.
 *
 * `shelf` is the resting place: in her Cute-o-dex, on its shelf, ready to be
 * used. There is no "in the backpack" any more (Jim, 16 Dec 2026: *"there is no
 * separate concept of having an item in backpack vs being in the c-o-d"*) — a
 * save that says `backpack` is read as `shelf` (`state/save.ts`).
 *
 * `eaten` is the odd one out: it is not a place at all, it is the absence of
 * one. The family's rule — *"keeping ice cream in a backpack doesn't really
 * make sense"* — means an edible thing is enjoyed and then gone, so the book
 * remembers that it happened and nothing is kept. See `isEdible` in
 * `state/store.ts` for who decides, and `CharacterStore.refreshPlacement` for why a
 * placement with nothing left to derive it from is left alone.
 */
export const CUTE_PLACEMENTS = ['parade', 'shelf', 'bedroom', 'carried', 'worn', 'eaten'] as const;
export type CutePlacement = (typeof CUTE_PLACEMENTS)[number];

/**
 * Hair style chosen in the character creator.
 *
 * Kept as a bare string union rather than importing `KidOptions['hairStyle']`
 * from `art/models/kid.ts` — the same reason `PlayerState.hairColour` is a bare
 * hex number rather than a `Color`: `state/` never depends on `art/`. The two
 * unions are kept in sync by hand; TypeScript's structural typing means a
 * `HairStyle` is already assignable wherever `KidOptions['hairStyle']` is
 * expected, so nothing has to convert between them.
 *
 * The canonical list lives in `art/models/hair.ts` (which also knows what each
 * one is made of, and which of them a background child may wear). Keep these
 * two in step: they are checked against each other every build, because
 * `ui/CharacterCreation.ts` types its picker from *this* union and feeds the
 * result straight into `KidOptions.hairStyle`, so a name that exists in only
 * one of the two files fails to compile.
 */
export const HAIR_STYLES = [
  'bunches',
  'bob',
  'short',
  'long',
  'ponytail',
  'longPonytail',
  'bowl',
  'spiky',
  'messy',
  'mohican',
] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

/**
 * Backpack shape chosen in the character creator.
 *
 * Written out here for exactly the reasons {@link HairStyle} above is: `state/`
 * never imports `art/`, a save file read back off disk is untyped and needs a
 * runtime list to validate against, and the two unions are structurally
 * assignable so nothing has to convert between them.
 *
 * The canonical list lives in `art/models/backpacks.ts`, which also knows what
 * each shape is made of and which of them a background child may wear. Keep
 * these two in step: `ui/CharacterCreation.ts` types its picker from *this*
 * union and feeds the result straight into `KidOptions.backpackKind`, so a name
 * that exists in only one of the two files fails to compile.
 */
export const BACKPACK_KINDS = ['satchel', 'bubble', 'heart', 'ripikaHead', 'trillaHead'] as const;
export type BackpackKind = (typeof BACKPACK_KINDS)[number];

/**
 * Shoe pair chosen in the character creator. {@link BackpackKind}'s twin, for
 * the same reasons: `state/` never imports `art/`, and a save read back off
 * disk needs a runtime list to validate against rather than a compile-time-only
 * type. The canonical list lives in `art/models/shoes.ts`.
 */
export const SHOE_KINDS = ['plain', 'ripika', 'sandal', 'sparkle'] as const;
export type ShoeKind = (typeof SHOE_KINDS)[number];

/**
 * What is printed on her shirt (Jim, 29 Dec 2026): nothing, one of three
 * pictures in the shirt colour she chose, or a football shirt in its own
 * colours with her name on the back. `art/models/shirts.ts` prints them. `mine`
 * is the one she has drawn herself, and only she wears it.
 */
export const SHIRT_KINDS = ['plain', 'keebKerb', 'ripika', 'castle', 'ferris', 'football', 'mine'] as const;
export type ShirtKind = (typeof SHIRT_KINDS)[number];

/**
 * The colours her football shirt comes in, each named for what it looks like
 * and never for a club (Jim, 29 Dec 2026), and the Lionesses' (a shirt of its
 * own until 30 Dec 2026). `art/models/shirts.ts` has the colours.
 */
export const FOOTBALL_KITS = [
  'redWhite',
  'red',
  'skyWhite',
  'blueWhite',
  'claretBlue',
  'blackWhiteStripes',
  'redWhiteStripes',
  'greenWhiteHoops',
  'whiteNavy',
  'yellowGreen',
  'blueRedStripes',
  'redBlackStripes',
  'orange',
  'blueWhiteStripes',
  'lionesses',
] as const;
export type FootballKit = (typeof FOOTBALL_KITS)[number];

/** The number on the back of her football shirt: 10, the playmaker's, until she chooses another, up to 99. */
export const FIRST_NUMBER = 10;
export const isShirtNumber = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 99;

/** What she wears below her shirt: its own flared hem, or a skirt. */
export const BOTTOM_KINDS = ['plain', 'skirt'] as const;
export type BottomKind = (typeof BOTTOM_KINDS)[number];

/**
 * Glasses chosen in the character creator, or `null` for none. {@link ShoeKind}'s
 * twin, for the same reasons: `state/` never imports `art/`, and a save read
 * back off disk needs a runtime list to validate against rather than a
 * compile-time-only type. The canonical list lives in `art/models/glasses.ts`.
 *
 * Unlike a hair style, a backpack shape or a shoe pair, "none" is a genuine
 * fourth answer here rather than one more entry in the list — every kid has
 * *some* hair and *some* shoes, but most have no glasses at all, so the field
 * this drives (`PlayerState.glassesKind`) is nullable rather than defaulting
 * to the first kind in the union the way `hairStyle`/`shoeKind` do.
 */
export const GLASSES_KINDS = ['sunglasses', 'star', 'heart'] as const;
export type GlassesKind = (typeof GLASSES_KINDS)[number];

/**
 * **What colour her glasses' frame is painted** — a name out of a small
 * palette, never a free RGB (Jim, 21 Dec 2026: *"all should have frame and lens
 * colour choosable"*). A name, like {@link FlowerColour}, because `state/`
 * never imports `art/`: the paint each name stands for lives in
 * `art/models/glasses.ts` (`GLASSES_FRAME_SWATCHES`), which is a `Record` over
 * this union, so a name added here and not painted there fails to compile.
 */
export const GLASSES_FRAME_COLOURS = ['cherry', 'coral', 'pink', 'sunshine', 'mint', 'sky', 'lilac', 'midnight'] as const;
export type GlassesFrameColour = (typeof GLASSES_FRAME_COLOURS)[number];

/**
 * **What colour her lenses are tinted.** {@link GlassesFrameColour}'s twin: a
 * name, painted — tint and see-through-ness both — by `art/models/glasses.ts`'s
 * `GLASSES_LENS_SWATCHES`. Every one is see-through; `clear` is glass with
 * hardly any tint, for a child who wears real glasses.
 */
export const GLASSES_LENS_COLOURS = ['smoke', 'amber', 'rose', 'lemon', 'sky', 'mint', 'lilac', 'clear'] as const;
export type GlassesLensColour = (typeof GLASSES_LENS_COLOURS)[number];

/** A frame colour and a lens colour — one pair of glasses' paint. */
export interface GlassesColours {
  readonly frame: GlassesFrameColour;
  readonly lens: GlassesLensColour;
}

/**
 * **Each kind's own colours**, until she picks others: what a pair is painted
 * when nobody has said — a save from before the colours existed, or a choice
 * from a creator with no colour pickers in it. They are the colours each kind
 * shipped in before it could be recoloured (the stars yellow, the hearts pink),
 * so an old save's glasses come back looking as they did; the sunglasses take
 * a smoky lens, being normal sunglasses now rather than giant novelty ones.
 */
export const GLASSES_DEFAULT_COLOURS: Readonly<Record<GlassesKind, GlassesColours>> = {
  sunglasses: { frame: 'cherry', lens: 'smoke' },
  star: { frame: 'sunshine', lens: 'lemon' },
  heart: { frame: 'pink', lens: 'rose' },
};

/**
 * The colours a pair of `kind` is painted when nobody has picked any — its own
 * {@link GLASSES_DEFAULT_COLOURS}, or the sunglasses' for "no glasses", which
 * is what a brand-new character holds until she chooses a pair.
 */
export function defaultGlassesColours(kind: GlassesKind | null): GlassesColours {
  return GLASSES_DEFAULT_COLOURS[kind ?? 'sunglasses'];
}

/** Which shop / activity a cute thing came from — drives Cute-o-dex grouping. */
export const CUTE_CATEGORIES = [
  'toy',
  'balloon',
  'candyfloss',
  'icecream',
  'snack',
  'hat',
  'sticker',
  'pet',
  'egg',
  'flower',
  'secret',
  /** A photo of herself with a place on the Selfies page (`state/selfies.ts`), filed as a secret is. */
  'selfie',
  'keychain',
  /**
   * A library book read to the end (#717) — `world/library/books.ts`'s
   * `bookCollectionId`. A thing she *did*, filed like a secret: recorded
   * through `gameStore.collect`, so it is saved, restored and counted with
   * everything else and needs no save field of its own. An older build reading
   * a newer save drops these entries (its `readCuteThing` does not know the
   * word) rather than failing the load — the save's ordinary tolerance.
   */
  'book',
  /**
   * A keepsake she was given — the library card (#718, `world/library/
   * libraryCard.ts`). Filed under its own category so that its `collection`
   * entry survives a load: `state/save.ts` drops an entry whose category it
   * does not know. There is **no Cute-o-dex section** for it, so the dex total
   * does not change — the dex counts only the shop catalogue, the flowers and
   * `SECRETS` (and, with #717, the library's books), and a `card` entry is
   * none of those.
   */
  'card',
] as const;
export type CuteCategory = (typeof CUTE_CATEGORIES)[number];

/**
 * A picked flower's colour variant — free, found in the meadow, never sold.
 * Each is its own little hair accessory (see `entities/WornFlower.ts`).
 *
 * The list is also the fixed display order the Cute-o-dex and the HUD use; it
 * is re-exported from `state/store.ts` (with its colour and icon tables) as
 * `FLOWER_COLOURS`, which is the name the rest of the game imports.
 */
export const FLOWER_COLOURS = ['yellow', 'red', 'blue', 'violet', 'pink', 'white'] as const;
export type FlowerColour = (typeof FLOWER_COLOURS)[number];

export interface CuteThing {
  /** Stable id, e.g. `pet.ripika`. Used as the Cute-o-dex key. */
  readonly id: string;
  readonly name: string;
  readonly category: CuteCategory;
  /** How many the player owns. */
  count: number;
  placement: CutePlacement;
  /** Seen at least once — a Cute-o-dex silhouette becomes a full entry. */
  discovered: boolean;
  /** Found, and not looked at in the Cute-o-dex yet: it says "New!" there. */
  fresh?: true;
}

/**
 * What sort of thing an inventory entry is.
 *
 * Coarser than {@link CuteCategory} on purpose: the Cute-o-dex groups by which
 * shop something came from, while the *kind* decides how the game treats it —
 * a `treat` is eaten, a `hat` is worn, a `pet` walks in the parade.
 */
export const INVENTORY_KINDS = [
  'toy',
  'balloon',
  'treat',
  'hat',
  'sticker',
  'pet',
  'egg',
  'flower',
  /**
   * Worn on the back, and the only kind that changes how the player *moves* —
   * see `entities/WornJetpack.ts` and the flight in `entities/Player.ts`. Its
   * own kind rather than a `hat` on a different anchor, because
   * {@link wearableSlot} is what decides which `worn*Uid` a thing goes in, and
   * a head and a back are two slots that must both be usable at once.
   */
  'jetpack',
  /**
   * Hangs off the backpack. Its own kind rather than a `hat` on a different
   * anchor, for the same reason `jetpack` is: {@link wearableSlot} decides
   * which `worn*Uid` a thing lands in, and a head, a back and a bag are three
   * slots that must all be usable at once.
   */
  'keychain',
  /**
   * A keepsake she is **given**, never bought — the library card the owl
   * hands her (#718, `world/library/libraryCard.ts`, granted through
   * `gameStore.grantKeepsakeOnce`). It is never worn, carried, eaten or
   * paraded: `wearableSlot` answers `null`, `isEdible` answers false, and it is
   * not one of `PARADE_KINDS`, so it stays on her Cute-o-dex's Keepsakes
   * shelf, where she can see it and nothing else happens to it.
   */
  'card',
] as const;
export type InventoryKind = (typeof INVENTORY_KINDS)[number];

/** A moment on the park clock. `day` counts from 0, `timeOfDay` is 0..1. */
export interface GameTime {
  readonly day: number;
  readonly timeOfDay: number;
}

/**
 * One thing the player owns.
 *
 * Entries are *individual purchases*, not stack counts: buy two pink candy
 * flosses and there are two entries. That is what lets the parade (build step 5)
 * put two of them behind you, and what lets `acquiredAt` mean something. The
 * Cute-o-dex still wants counts, so `gameStore.buy` also files the purchase in
 * `collection`, which is keyed by catalogue id.
 */
export interface InventoryItem {
  /** Unique per purchase — `${id}#${n}`. This is what `carriedUid` points at. */
  readonly uid: string;
  /** Catalogue id, e.g. `pet.ripika`. Shared by every copy the player owns. */
  readonly id: string;
  readonly kind: InventoryKind;
  readonly displayName: string;
  /**
   * The drawing for the HUD list, as saved — a `core/icons.ts` name, or, in a
   * save from before the drawn icons, an emoji, which a save must keep byte for
   * byte; `iconNameOr` is what makes it a drawing when it is shown. The 3D model
   * comes from the shop catalogue.
   */
  readonly icon: string;
  readonly category: CuteCategory;
  /** Which shop unit sold it. */
  readonly shopId: string;
  readonly acquiredAt: GameTime;
  /** Can be held in the hands, and later can join the parade. */
  readonly carryable: boolean;
  /**
   * Can walk (or float) behind you in the parade.
   *
   * Toys, pets and balloons can; hats, stickers, eggs and the rest cannot —
   * those wait on her shelf (and peek out of her bag now and then).
   * Decided once, at purchase, from {@link InventoryKind}.
   */
  readonly paradeable: boolean;
  /**
   * True while this one is out with her — walking behind her in the parade, or
   * a balloon floating on its string. False and it is on her shelf in the
   * Cute-o-dex. Only a {@link paradeable} thing is ever following.
   *
   * The one mutable field on an inventory entry, because "is my bunny out?" is
   * a thing a child changes over and over — by tapping the bunny itself, or from
   * the Cute-o-dex. It used to be `stowed`, "tucked away in the backpack", its
   * inverse: there is no backpack to be in any more (Jim, 16 Dec 2026), only
   * with her or on the shelf. A save that still says `stowed` is read through
   * it (`state/save.ts`).
   */
  following: boolean;
  /** Set only on `kind: 'flower'` entries — which colour it was picked as. */
  readonly flowerColour?: FlowerColour;
  /**
   * **What this pet chose to wear** at the pets' wardrobe in the suite — Jim,
   * 20 Dec 2026: *"The pets choose their own clothes themselves. They don't
   * start with clothes."* Omitted until it has chosen, so every pet bought,
   * hatched or loaded from an older save starts with nothing on. Per purchase,
   * not per kind: two bunnies dress themselves.
   */
  outfit?: PetOutfit;
}

/**
 * The four kinds of thing a pet can put on. Which of them suit a given pet is
 * its body's answer (`art/models/petClothes.ts`'s `SHAPE_SLOTS`): every pet
 * takes a hat, only one with feet takes shoes.
 */
export type PetGarmentSlot = 'hat' | 'jacket' | 'dress' | 'shoes';

export const PET_GARMENT_SLOTS: readonly PetGarmentSlot[] = ['hat', 'jacket', 'dress', 'shoes'];

/**
 * One pet's chosen outfit: a garment id per slot it is wearing something in.
 * Bare strings, like {@link FacePaintId} — `state/` never imports the art layer
 * that knows what the garments look like, and an id that layer no longer knows
 * is simply not drawn rather than failing the load.
 */
export type PetOutfit = Partial<Record<PetGarmentSlot, string>>;

/**
 * A face-painting stall design, or `null` for a clean face.
 *
 * Additive field (face painting stall feature, see `world/FacePaintStall.ts`).
 * The design ids themselves live in `art/style/faces.ts`
 * (`FacePaintDesign`) — kept as a plain `string | null` here so `state/`
 * never has to import the art layer, the same reason `PlayerState.hairColour`
 * is a bare hex number rather than a `Color`.
 */
export type FacePaintId = string | null;

/** The colour she chose for each hat, by its catalogue id; one that is not here is the colour it comes in. */
export type HatColours = Readonly<Record<string, number>>;

export interface PlayerState {
  name: string;
  kind: CharacterKind;
  /**
   * Chosen in the character creator. A bare hex number, like `hairColour` —
   * see `HairStyle`'s doc comment for why `state/` never imports `art/`.
   */
  skinColour: number;
  /** Chosen in the character creator (step 7). Hex numbers, three.js friendly. */
  hairColour: number;
  /** Chosen in the character creator — see `HairStyle` for why it's a bare union. */
  hairStyle: HairStyle;
  outfitColour: number;
  /**
   * The arms' own colour, for a two-tone shirt — a red body with white arms,
   * say. Equal to {@link outfitColour} for every single-colour swatch, which
   * is every swatch that existed before this field did; `art/models/kid.ts`'s
   * `KidOptions.outfitArms` is what actually paints the difference.
   */
  outfitArmsColour: number;
  /** What is printed on her shirt. A football shirt hides the two colours above, which are kept for the next plain one. */
  shirtKind: ShirtKind;
  /** Which colours her football shirt is, kept while she wears another. */
  footballKit: FootballKit;
  /** On the back of it, 1 to 99. */
  footballNumber: number;
  /** What she wears below it, and the colour of her skirt, kept while she wears none. */
  bottomKind: BottomKind;
  skirtColour: number;
  /** The colours she chose for her hats. */
  hatColours: HatColours;
  /** The pictures she has drawn for her own T-shirts, packed (`shirtDrawing.ts`), empty for one not drawn yet; and which of them is on `mine`. */
  shirtDesigns: readonly string[];
  shirtDesign: number;
  /** Iris colour, chosen in the character creator. Defaults to the game's violet. */
  eyeColour: number;
  /** Which bag she wears — see `BackpackKind`. Chosen in the character creator. */
  backpackKind: BackpackKind;
  /** What colour that bag is painted. A bare hex, like every other colour here. */
  backpackColour: number;
  /** Which pair she wears — see `ShoeKind`. Chosen in the character creator. */
  shoeKind: ShoeKind;
  /** What colour that pair is painted. A bare hex, like every other colour here. */
  shoeColour: number;
  /**
   * Which glasses she wears, or `null` for none — see `GlassesKind`. Chosen in
   * the character creator, and worn from the very first spawn (`entities/
   * Player.ts`), not just in the creator's own preview.
   */
  glassesKind: GlassesKind | null;
  /**
   * Her glasses' frame colour — see {@link GlassesFrameColour}. Kept while she
   * wears none, so taking her glasses off and on again does not lose it. A save
   * from before it existed reads it as her kind's own
   * ({@link defaultGlassesColours}).
   */
  glassesFrameColour: GlassesFrameColour;
  /** Her lenses' tint — see {@link GlassesLensColour}, and {@link glassesFrameColour} for the rest. */
  glassesLensColour: GlassesLensColour;
  /**
   * **She uses a wheelchair** — chosen in the character creator (Jim, 19 Dec
   * 2026). Her bag hangs on the chair's back, and `Player.usesWheelchair` is
   * what the rest of the game asks. `false` on every save written before it
   * existed.
   */
  wheelchair: boolean;
  /** Only meaningful in mayhem mode; in normal mode health never drops. */
  health: number;
  maxHealth: number;
  /** The design currently painted on, or `null` for a clean face. Free, swappable. */
  facePaint: FacePaintId;
}

export interface WorldState {
  /** Normalised time of day: 0 and 1 are midnight, 0.5 is noon. */
  timeOfDay: number;
  /** How many full days have elapsed since the park opened. */
  dayCount: number;
  /** True once the fairy lights have switched on. */
  lightsOn: boolean;
}

/**
 * **What is one character's**, and travels with her into whichever park she
 * plays in: her look and name, her purse, her things, what she wears and
 * carries, and her Cute-o-dex. One of these per child (`CharacterStore`), saved
 * to her own slot.
 *
 * What is the park's rather than hers is {@link SessionState}.
 */
export interface CharacterState {
  /**
   * Renameable in the title screen; "RiPika's Park" is the suggested alternative.
   *
   * Here and not in {@link SessionState} because it is written to her own save
   * file: it is the name of the park her slot plays alone.
   */
  parkName: string;
  mode: GameMode;
  /** Infinite in normal mode — see `spend()` in the store. */
  money: number;
  /**
   * True once money can actually run out (mayhem mode).
   *
   * Kept as its own field, derived from `mode`, so UI that only cares "is this
   * number worth showing" — the HUD money pill — doesn't have to know mode
   * names or rules. Set by `setMode`.
   */
  moneyIsFinite: boolean;
  splashPoints: number;
  bestSplashPoints: number;
  player: PlayerState;
  /** Cute-o-dex contents, keyed by `CuteThing.id`. */
  collection: Record<string, CuteThing>;
  /** Everything bought, oldest first. One entry per purchase. */
  inventory: InventoryItem[];
  /** `uid` of the item held in the hands, or null for empty-handed. */
  carriedUid: string | null;
  /** `uid` of the flower worn in the hair, or null for none — see `WornFlower`. */
  wornFlowerUid: string | null;
  /**
   * `uid` of the hat worn on the head, or null for bare-headed — see
   * `entities/WornHat.ts`. Set by the character creator at the start, and
   * thereafter from the hat's space on her Cute-o-dex shelf
   * (`gameStore.setWornHat`), which is how a hat bought mid-game gets onto the
   * player.
   */
  wornHatUid: string | null;
  /**
   * `uid` of the jet pack strapped to the player's back, or null for none —
   * see `entities/WornJetpack.ts`.
   *
   * `wornHatUid`'s twin down to the shape of it, and its own field for the same
   * reason there are two of those: a head and a back are separate slots, and
   * one field per slot is what stops "am I wearing this?" from needing a search
   * through the inventory. It is also the gate on the HUD's fly button — no jet
   * pack on, no button (`ui/ScreenControls.ts`, `entities/Player.ts`).
   */
  wornJetpackUid: string | null;
  /**
   * `uid` of the keychain worn on the backpack, or null for none — see
   * `entities/WornKeychain.ts`. Set by the keychain stall's picker
   * (`gameStore.setWornKeychain`), and thereafter from its space on her
   * Cute-o-dex shelf, exactly like `wornHatUid`.
   */
  wornKeychainUid: string | null;
}

/**
 * **What is the park's, whoever is playing in it**: the clock and whether
 * everything is standing still. One of these for the page (`ParkSession` in
 * `state/parkSession.ts`), however many children are in the park, so two
 * players can never be in two different afternoons.
 */
export interface SessionState {
  world: WorldState;
  /** Set while a menu, shop or cutscene owns the input. */
  paused: boolean;
  /** Developer overlay visibility. */
  debugOverlay: boolean;
}

/**
 * Everything a store's `get()` hands back: one character, and the park she is
 * in. The shape every reader has always had. The {@link SessionState} half is
 * a view of the one session, not a copy of it: see `CharacterStore`.
 */
export interface GameState extends CharacterState, SessionState {}
