import { screens, type Screens } from '../core/input/Screens';
import { hexToCss, PALETTE } from '../core/palette';
import { ART } from '../art/style/artPalette';
import { PLAYER_DEFAULT_NAME } from '../core/constants';
import { KID_EYE_COLOURS, KID_SKIN_TONES } from '../art/models/kid';
import { hatsToWear, itemsForShop, shopItem, type ShopItem } from '../world/building/shops/catalogue';
import { CharacterStore, defaultGlassesColours, gameStore } from '../state';
import type { BackpackKind, BottomKind, CharacterCreationChoice, ClothesChoice, FootballKit, GlassesKind, HairStyle, HatColours, PlayerState, ShirtKind, ShoeKind } from '../state';
import { saveFlags } from '../state/flags';
import { footballColours, isFootball, KITS, type Kit } from '../art/models/shirts';
import type { KidClothes } from '../art/models/kid';
import { CharacterPreview, type PreviewChoice, type PreviewFocus, type PreviewStage } from './characterCreationPreview';
import { isFacePaintDesign } from '../entities/kidDressing';
import { ColourWheelPicker } from './ColourWheelPicker';
import { catalogueThing, thingIcon, thingIconHtml, thingKey, type IconThing } from './thingIcon';
import { spellWithButtons } from './spellWithButtons';
import { FIRST_NUMBER } from '../state/types';
import { DIGIT_KEYS, NumberPad } from './NumberPad';
import { OptionCarousel } from './OptionCarousel';
import { clothesOf, type KidLook } from '../entities/kidLook';
import { iconSvg, type IconName } from '../core/icons';
import { openDrawShirt } from '../drawShirt/openDrawShirt';

/**
 * The character creator: name, skin tone, hair colour and style, eye colour,
 * clothes colour, a starting hat and a starting pet — the front door of the
 * game, per GAME_DESIGN.md's "The player" section and design-feedback item 27.
 *
 * Runs once, before `Game` exists at all — see `main.ts`'s `boot()`, which
 * constructs this instead of `Game` on a brand-new browser, and only builds
 * `Game` afterwards, once `gameStore.completeCharacterCreation()` has already
 * written the choice. That ordering (rather than mounting this as a
 * `Game`-owned overlay the way `WhatsNew` does) is what lets a hair *style*
 * choice reach `Player` for free: `Player`'s constructor already reads
 * `hairColour`/`hairStyle`/`outfitColour` off the store when it builds the
 * kid, so nothing here has to know how to rebuild a live player model.
 *
 * A plain, uncontrolled `<form>`: every control is a real `<button>` or
 * `<input>`, so Tab/Enter/Space "just work" without any bespoke key handling
 * — there is no game `InputSystem` running yet to fight over the keyboard
 * with, unlike `ShopPanel`/`FacePaintPanel`.
 *
 * **Tabbed**, one customisation category per tab (see {@link TAB_META}) — the
 * name field is the one exception, fixed above the strip. Every tab is one
 * (or two, for hair and the backpack) of the sections this screen already
 * had; tabbing them did not change what a section builds or how a pick is
 * applied, only which of them are attached to the DOM at once and which one
 * the live preview's camera currently rests on (`characterCreationPreview.
 * ts`'s `CharacterPreview.setResting`) — see that method's doc comment for
 * how this generalises the PREVIEW RULE's existing "camera follows what
 * changed" behaviour from *the last control tapped* to *the tab currently
 * open*.
 */
export type CharacterCreationHandlers =
  | {
      /** The whole creator, the front door of the game. The default. */
      readonly mode?: 'create';
      onComplete(choice: CharacterCreationChoice): void;
      /** One of two children each making somebody at once, in her half of the screen. */
      readonly seat?: CreatorSeat;
    }
  | {
      /**
       * **The wardrobe in her bedroom** (Jim, 16 Dec 2026): this same screen
       * with fewer choices — GAME_DESIGN.md's PREVIEW RULE — showing only what
       * she wears ({@link WARDROBE_TABS}). No name, no skin, hair or eyes, no
       * pet, and it hands back a {@link ClothesChoice}, which carries nothing
       * else.
       */
      readonly mode: 'wardrobe';
      onComplete(choice: ClothesChoice): void;
      /**
       * **Her, in the room, instead of a picture of her** (Jim, 21 Dec 2026:
       * *"less dialog-based … the camera should sweep into the player standing
       * in their wardrobe looking out to the camera, with the buttons for
       * choosing clothes etc shown overlaid at the bottom"*). Given, every pick
       * is shown on this stage, stood in the park and framed by the park's own
       * camera (`ui/DressUpScene.ts`), and this screen is only its buttons,
       * along the bottom with no backdrop. Omitted, the old dialog with its own
       * canvas.
       */
      readonly stage?: PreviewStage;
      /**
       * **Whose clothes, when she is not player one** (two players): her own
       * saved character is what is shown and chosen from, never `gameStore`,
       * and the buttons are worked by {@link WardrobeOwner.screens}, which
       * only her controls drive. The mouse is player one's and presses nothing
       * here; a T-shirt is drawn in her own half, into her own store.
       */
      readonly hers?: WardrobeOwner;
    };

/** A child who is not player one, at her wardrobe: see `hers` above. */
export interface WardrobeOwner {
  readonly store: CharacterStore;
  readonly screens: Screens;
}

/**
 * **One child's creator of two side by side** (Jim, 1 January 2027: *"should
 * show character creation screen as split-screen so both players can do it"*;
 * `ui/SplitCreators.ts`). Each is a whole creator in its own container, and
 * what the two would otherwise share is hers alone:
 *
 * - its buttons are worked through {@link screens}, which only her controls
 *   drive, never the game's one set;
 * - the browser has one focus, and it is the keyboard's child's
 *   ({@link keyboard}): the other's name is spelled with the big letters and
 *   nothing of hers ever takes the focus;
 * - her own T-shirt is drawn over her own half, and kept with her until she
 *   is made (`CharacterCreationChoice.shirtDesigns`), never in player one's
 *   store.
 */
export interface CreatorSeat {
  /** 0 is player one. */
  readonly index: 0 | 1;
  readonly screens: Screens;
  /** Whether the keyboard is hers to type her name with. */
  readonly keyboard: boolean;
}

interface Swatch {
  readonly colour: number;
  readonly label: string;
  /**
   * The arms' own colour, for a two-tone shirt — omitted by every swatch that
   * is not one (which today is every swatch but the outfit tab's own
   * `'Red & White'`). `buildSwatchSection` falls back to {@link colour} when
   * this is absent, so an ordinary single-colour swatch's arms always match
   * its body, exactly as they did before this field existed.
   */
  readonly armsColour?: number;
}

/** One button in a glyph-and-label picker grid — a hair style, a bag shape. */
interface Choice<T extends string> {
  readonly value: T;
  readonly label: string;
  /** The emoji — drawn only when there is no {@link thing} to picture (`thingIcon.ts`). */
  readonly glyph: IconName;
  /** What the button is, drawn as a picture of its own model. Omitted for a "None". */
  readonly thing?: IconThing;
}

/**
 * A `buildCardSection` grid's own extra "none of these" card — today, only
 * the Hat tab's "No hat" (see {@link CharacterCreation.buildHatSections}).
 * Its own type rather than a `ShopItem` with fields papered over: a "none"
 * card is not a catalogue entry (no price, no shop, no Cute-o-dex page), and
 * `selected`/`onPick` (rather than an `id` matched against `initialId`) are
 * what let the caller decide "is this the current answer" itself, since
 * `null` — the value this always resolves to — cannot be an `initialId` to
 * compare `ShopItem.id` against.
 */
interface NoneCardOption {
  readonly icon: IconName;
  readonly label: string;
  readonly selected: boolean;
  readonly onPick: () => void;
}

const HAIR_SWATCHES: readonly Swatch[] = [
  { colour: PALETTE.hair, label: 'Brown' },
  { colour: ART.kidHairBlonde, label: 'Blonde' },
  { colour: PALETTE.wood, label: 'Ginger' },
  { colour: PALETTE.blossomPink, label: 'Pink' },
  { colour: PALETTE.flowerBlue, label: 'Blue' },
  { colour: PALETTE.markerLilac, label: 'Lilac' },
];

const OUTFIT_SWATCHES: readonly Swatch[] = [
  { colour: PALETTE.outfit, label: 'Pink' },
  { colour: PALETTE.markerMint, label: 'Mint' },
  { colour: PALETTE.markerSky, label: 'Sky' },
  { colour: PALETTE.markerLemon, label: 'Lemon' },
  { colour: PALETTE.flowerViolet, label: 'Violet' },
  { colour: PALETTE.flowerRed, label: 'Coral' },
  // The one two-tone preset: a red body with white arms. `ART.jumperRed`
  // (Biscuit's own jumper) is the closest thing this game already has to a
  // clean "shirt red" — `PALETTE.flowerRed` above reads as coral/salmon, not
  // red, which is exactly why `flowerRed` is labelled Coral rather than Red.
  // `ART.cream` is the game's general warm off-white (tummies, paw pads);
  // palette.ts's own rule is "softened towards cream rather than white", so
  // it is the arms colour that rule actually points at rather than `#fff`.
  { colour: ART.jumperRed, armsColour: ART.cream, label: 'Red & White' },
];

/** A skirt is all one colour, and so is the main part of a hat. */
const SKIRT_SWATCHES = OUTFIT_SWATCHES.filter((swatch) => swatch.armsColour === undefined);

const BACKPACK_SWATCHES: readonly Swatch[] = [
  { colour: PALETTE.backpack, label: 'Mint' },
  { colour: PALETTE.markerSky, label: 'Sky' },
  { colour: PALETTE.markerLemon, label: 'Lemon' },
  { colour: PALETTE.markerPink, label: 'Pink' },
  { colour: PALETTE.flowerViolet, label: 'Violet' },
  { colour: ART.corgiTan, label: 'Toffee' },
];

/**
 * What a child sees on each hair-style button.
 *
 * A `Record` keyed on the whole `HairStyle` union rather than a list, so a
 * style added to `art/models/hair.ts` and forgotten here does not compile —
 * the alternative is a style that exists in the game and can never be chosen,
 * which is exactly the kind of bug that survives a review.
 */
const HAIR_STYLE_OPTIONS: Readonly<Record<HairStyle, { label: string; glyph: IconName }>> = {
  bunches: { label: 'Bunches', glyph: 'hair' },
  bob: { label: 'Bob', glyph: 'hair' },
  short: { label: 'Short', glyph: 'hair' },
  long: { label: 'Long', glyph: 'hair' },
  ponytail: { label: 'Ponytail', glyph: 'hair' },
  longPonytail: { label: 'Swishy Pony', glyph: 'hair' },
  bowl: { label: 'Bowl Cut', glyph: 'hair' },
  spiky: { label: 'Spiky', glyph: 'hair' },
  messy: { label: 'Messy', glyph: 'hair' },
  mohican: { label: 'Rooster', glyph: 'hair' },
};

/**
 * The order the buttons appear in. The three that shipped first stay exactly
 * where they were, so a child who has done this once already still finds them
 * in the same place, and the six new ones follow.
 */
const HAIR_STYLE_ORDER: readonly HairStyle[] = [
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
];

/**
 * The picker, in order — with anything missing from {@link HAIR_STYLE_ORDER}
 * swept onto the end rather than dropped. The `Record` above is the thing the
 * compiler guards; this makes the *order* list a preference rather than a
 * second place a style can be lost.
 */
const HAIR_STYLES: readonly Choice<HairStyle>[] = [
  ...HAIR_STYLE_ORDER,
  ...(Object.keys(HAIR_STYLE_OPTIONS) as HairStyle[]).filter(
    (style) => !HAIR_STYLE_ORDER.includes(style),
  ),
].map((value): Choice<HairStyle> => ({ value, ...HAIR_STYLE_OPTIONS[value], thing: { kind: 'hair', style: value } }));

/**
 * What a child sees on each backpack button.
 *
 * A `Record` over the whole union for the same reason the hair styles are one:
 * a shape added to `art/models/backpacks.ts` and forgotten here would exist in
 * the game and be unchoosable, which is exactly the bug that survives a review.
 *
 * The two creature bags are named after the creatures rather than described
 * ("RiPika", not "RiPika head bag") — a six-year-old picking RiPika is picking
 * RiPika, and the picture on the button says the rest.
 */
const BACKPACK_OPTIONS: Readonly<Record<BackpackKind, { label: string; glyph: IconName }>> = {
  satchel: { label: 'Backpack', glyph: 'bag' },
  bubble: { label: 'Bubble', glyph: 'sparkle' },
  heart: { label: 'Heart', glyph: 'heart' },
  ripikaHead: { label: 'RiPika', glyph: 'bolt' },
  trillaHead: { label: 'Trilla', glyph: 'note' },
};

const BACKPACK_ORDER: readonly BackpackKind[] = ['satchel', 'bubble', 'heart', 'ripikaHead', 'trillaHead'];

const BACKPACKS: readonly Choice<BackpackKind>[] = [
  ...BACKPACK_ORDER,
  ...(Object.keys(BACKPACK_OPTIONS) as BackpackKind[]).filter(
    (kind) => !BACKPACK_ORDER.includes(kind),
  ),
].map((value): Choice<BackpackKind> => ({ value, ...BACKPACK_OPTIONS[value], thing: { kind: 'backpack', backpack: value } }));

/**
 * What a child sees on each shirt button. A `Record` over the whole union, like
 * the shoes below: a shirt forgotten here fails to compile.
 */
const SHIRT_OPTIONS: Readonly<Record<ShirtKind, string>> = {
  plain: 'Plain',
  keebKerb: 'Keeb-Kerb',
  ripika: 'RiPika',
  castle: 'Castle',
  ferris: 'Space wheel',
  football: 'Football',
  // The joiner keeps it from being broken after its hyphen.
  mine: 'My T-\u2060shirt',
};
const SHIRTS = (Object.keys(SHIRT_OPTIONS) as ShirtKind[]).map((value): Choice<ShirtKind> => ({ value, label: SHIRT_OPTIONS[value], glyph: 'shirt' }));

/** What each football kit looks like, in words, and never whose it is. */
const KIT_LABELS: Readonly<Record<FootballKit, string>> = {
  redWhite: 'Red and white',
  lionesses: 'Lionesses',
  red: 'Red',
  skyWhite: 'Sky blue and white',
  blueWhite: 'Royal blue and white',
  claretBlue: 'Claret and light blue',
  blackWhiteStripes: 'Black and white stripes',
  redWhiteStripes: 'Red and white stripes',
  greenWhiteHoops: 'Green and white hoops',
  whiteNavy: 'White and navy',
  yellowGreen: 'Yellow and green',
  blueRedStripes: 'Blue and red stripes',
  redBlackStripes: 'Red and black stripes',
  orange: 'Orange and black',
  blueWhiteStripes: 'Light blue and white stripes',
};

/**
 * A kit on its button: striped or hooped as it is, two halves for sleeves of
 * another colour, or a corner of its trim. The Lionesses' is blue down its sides.
 */
function kitSwatch(kit: FootballKit): string {
  if (kit === 'lionesses') {
    const blue = hexToCss(ART.englandBlue);
    return `linear-gradient(90deg, ${blue} 0.75rem, ${hexToCss(ART.shirtWhite)} 0 calc(100% - 0.75rem), ${blue} 0)`;
  }
  const { body, other, pattern, otherSleeves }: Kit = KITS[kit];
  const [a, b] = [hexToCss(body), hexToCss(other)];
  if (pattern !== 'plain') return `repeating-linear-gradient(${pattern === 'hoops' ? 180 : 90}deg, ${b} 0 20%, ${a} 20% 40%)`;
  return `linear-gradient(135deg, ${a} ${otherSleeves ? 50 : 72}%, ${b} 0)`;
}

const BOTTOMS: readonly Choice<BottomKind>[] = [
  { value: 'plain', label: 'No skirt', glyph: 'shirt' },
  { value: 'skirt', label: 'Skirt', glyph: 'skirt' },
];

const SHOE_SWATCHES: readonly Swatch[] = [
  { colour: PALETTE.shoe, label: 'Sky' },
  { colour: PALETTE.markerMint, label: 'Mint' },
  { colour: PALETTE.markerLemon, label: 'Lemon' },
  { colour: PALETTE.markerPink, label: 'Pink' },
  { colour: PALETTE.flowerViolet, label: 'Violet' },
  { colour: PALETTE.flowerRed, label: 'Coral' },
];

/**
 * What a child sees on each shoe button.
 *
 * A `Record` over the whole union for the same reason the hair styles and the
 * backpack shapes are one: a pair added to `art/models/shoes.ts` and forgotten
 * here would exist in the game and be unchoosable, exactly the bug that
 * survives a review. `ripika` keeps the RiPika glyph the hat and the backpack
 * both already use — she is the same character wherever she shows up, not a
 * different picture on every screen that happens to feature her.
 */
const SHOE_OPTIONS: Readonly<Record<ShoeKind, { label: string; glyph: IconName }>> = {
  plain: { label: 'Plain', glyph: 'shoe' },
  ripika: { label: 'RiPika', glyph: 'bolt' },
  sandal: { label: 'Sandal', glyph: 'shoe' },
  sparkle: { label: 'Sparkly', glyph: 'sparkle' },
};

const SHOE_ORDER: readonly ShoeKind[] = ['plain', 'ripika', 'sandal', 'sparkle'];

const SHOES: readonly Choice<ShoeKind>[] = [
  ...SHOE_ORDER,
  ...(Object.keys(SHOE_OPTIONS) as ShoeKind[]).filter((kind) => !SHOE_ORDER.includes(kind)),
].map((value): Choice<ShoeKind> => ({ value, ...SHOE_OPTIONS[value], thing: { kind: 'shoe', shoe: value } }));

/**
 * One more than {@link GlassesKind}: the tab's own "no glasses" choice, which
 * `PlayerState.glassesKind` represents as `null` rather than a fourth kind —
 * see that field's doc comment. Kept local to this file rather than asked of
 * the state or art layers, the same way a bare-headed or bare-footed choice
 * has no `HairStyle`/`ShoeKind` member of its own; unlike those two, glasses
 * really do default to "none", so this file needs a word for it.
 */
type GlassesChoiceValue = GlassesKind | 'none';

/**
 * What a child sees on each glasses button.
 *
 * A `Record` over the whole (local) union for the same reason the hair styles,
 * the backpack shapes and the shoe pairs each are one: a kind added to
 * `art/models/glasses.ts` and forgotten here would exist in the game and be
 * unchoosable, exactly the bug that survives a review.
 */
const GLASSES_OPTIONS: Readonly<Record<GlassesChoiceValue, { label: string; glyph: IconName }>> = {
  none: { label: 'None', glyph: 'none' },
  sunglasses: { label: 'Sunglasses', glyph: 'glasses' },
  star: { label: 'Star', glyph: 'star' },
  heart: { label: 'Heart', glyph: 'heart' },
};

/** "None" comes first — it is the default, and the state every child starts from. */
const GLASSES_ORDER: readonly GlassesChoiceValue[] = ['none', 'sunglasses', 'star', 'heart'];

const GLASSES_CHOICES: readonly Choice<GlassesChoiceValue>[] = [
  ...GLASSES_ORDER,
  ...(Object.keys(GLASSES_OPTIONS) as GlassesChoiceValue[]).filter(
    (value) => !GLASSES_ORDER.includes(value),
  ),
].map(
  (value): Choice<GlassesChoiceValue> =>
    value === 'none'
      ? { value, ...GLASSES_OPTIONS[value] }
      : { value, ...GLASSES_OPTIONS[value], thing: { kind: 'glasses', glasses: value } },
);

/**
 * **On her feet, or in a wheelchair** (Jim, 19 Dec 2026: *"in the character
 * select screen, can choose a wheelchair"*). Two buttons, the way every other
 * either-or here is a choice grid; `PlayerState.wheelchair` keeps the answer.
 */
type GetAroundValue = 'walk' | 'wheelchair';

const GET_AROUND_CHOICES: readonly Choice<GetAroundValue>[] = [
  { value: 'walk', label: 'Walking', glyph: 'walk' },
  { value: 'wheelchair', label: 'Wheelchair', glyph: 'wheelchair' },
];

/** Every hat the hat shop sells — one source of truth, no duplicated data. */
const HAT_OPTIONS: readonly ShopItem[] = hatsToWear();

/**
 * RiPika first (the family's suggested starter — GAME_DESIGN.md item 21),
 * then the sticker & pet shop's three pets.
 */
const PET_OPTIONS: readonly ShopItem[] = [
  shopItem('pet.ripika'),
  ...itemsForShop('stickerPet').filter((item) => item.kind === 'pet'),
].filter((item): item is ShopItem => item !== null);

const DEFAULT_HAT_ID = HAT_OPTIONS.find((item) => item.id === 'hat.party')?.id ?? HAT_OPTIONS[0]?.id ?? '';
const DEFAULT_PET_ID = PET_OPTIONS[0]?.id ?? '';

/** One tab in the strip below — a customisation category, its own place on the child. */
type TabId = 'look' | 'skin' | 'hair' | 'eyes' | 'glasses' | 'outfit' | 'skirt' | 'shoes' | 'wheelchair' | 'hat' | 'backpack' | 'pet';

/**
 * The tab strip: order, what a child sees on the button, and — the actual
 * point of tabbing this screen at all — which {@link PreviewFocus} the camera
 * settles on while that tab is open.
 *
 * Requested directly (31 July 2026), after the screen had grown to nine
 * stacked sections plus name, hat and pet: "one tab per thing you can
 * change… so each customisation category gets its own tab instead of
 * everything stacked on one long screen." Name stays outside the strip (see
 * the constructor) — typing is not a "look" choice the way the rest of this
 * table is, and it is the one thing every child does exactly once, so it gets
 * to stay the first thing on the screen rather than hide behind a tap.
 *
 * The focus column is GAME_DESIGN.md's PREVIEW RULE generalised one level up:
 * that rule already had the camera zoom to what a single control just
 * changed (`refreshPreview`'s own `focus` argument, unchanged below); this
 * table says the same thing about what a whole *tab* is for, so opening
 * "Hat" alone — before touching a single hat card — already frames the head,
 * and the "hold two seconds then ease back" beat a lone swatch tap gets
 * (`characterCreationPreview.ts`'s `FOCUS_HOLD_SECONDS`) has nowhere to ease
 * *back to* any more, because every control inside a tab already asks for
 * that tab's own focus. `hair` and `backpack` both carry two controls
 * (colour + style, kind + colour) that already agreed on one focus each
 * before tabs existed — which is exactly why grouping them by tab rather than
 * by control needed no new camera tuning at all, only `CharacterPreview.
 * setResting` to move the destination on a switch instead of only a pick.
 */
const TAB_META: readonly { readonly id: TabId; readonly label: string; readonly glyph: IconName; readonly focus: PreviewFocus }[] = [
  // The whole of her, with nothing to choose: where the camera is when she
  // has walked into her wardrobe, and where it goes back to for the full look
  // ({@link SCENE_TABS}). On the creator's own canvas the whole of her is
  // already where the picture rests, so it is not offered there.
  { id: 'look', label: 'Me', glyph: 'head', focus: 'all' },
  { id: 'skin', label: 'Skin', glyph: 'hand', focus: 'all' },
  { id: 'hair', label: 'Hair', glyph: 'hair', focus: 'hair' },
  { id: 'eyes', label: 'Eyes', glyph: 'eye', focus: 'face' },
  // Sits between Eyes and Outfit — glasses sit on the face, right next to what
  // the Eyes tab already frames, and `focus: 'face'` is the same framing that
  // tab already uses, so no new `PreviewFocus` was needed for this tab at all.
  { id: 'glasses', label: 'Glasses', glyph: 'glasses', focus: 'face' },
  { id: 'outfit', label: 'Top', glyph: 'shirt', focus: 'body' },
  { id: 'skirt', label: 'Skirt', glyph: 'skirt', focus: 'body' },
  { id: 'shoes', label: 'Shoes', glyph: 'shoe', focus: 'feet' },
  // Her, not her clothes — so, like skin and hair, not in the wardrobe. The
  // whole of her, because the chair is the whole of her height.
  { id: 'wheelchair', label: 'Wheelchair', glyph: 'wheelchair', focus: 'all' },
  { id: 'hat', label: 'Hat', glyph: 'hat', focus: 'head' },
  { id: 'backpack', label: 'Backpack', glyph: 'bag', focus: 'backpack' },
  { id: 'pet', label: 'Pet', glyph: 'paw', focus: 'pet' },
];

/**
 * **The wardrobe's tabs, in its order** — the things she wears, outfit first
 * because that is what a wardrobe is for. Every other tab in {@link TAB_META}
 * is her (skin, hair, eyes) or not clothing at all (her pet), so it is not
 * offered when she changes her clothes (Jim, 16 Dec 2026: *"change their
 * clothes (but not skin colour, pet, etc)"*).
 */
const WARDROBE_TABS: readonly TabId[] = ['outfit', 'skirt', 'shoes', 'hat', 'glasses', 'backpack'];

/** A picture of her kept up to date as she changes (`CharacterCreation.refreshPictures`). */
interface LivePicture {
  /** Where the picture goes. */
  readonly slot: HTMLElement;
  /** Shown until the picture is drawn, and where no picture can be. */
  readonly fallback: IconName;
  /** What it is a picture of, for her as she looks now; `null` for no picture. */
  readonly picture: (look: KidLook) => IconThing | null;
  /** The picture's key (`thingKey`), so a slot is only redrawn when it changes. */
  key: string;
}

/** Shown on "No hat" until her bare head is drawn. */
const NO_HAT_GLYPH = 'none';

/** The tabs that show a picture of what she has on, rather than a symbol (so far). */
const TAB_PICTURED: ReadonlySet<TabId> = new Set<TabId>(['look', 'outfit', 'shoes', 'hat', 'glasses', 'backpack']);

/**
 * The picture on tab `id`, of `look`: what she has on there, or her bare head
 * or face when it is nothing. `null` for a tab with no picture yet.
 */
function tabPicture(id: TabId, look: KidLook): IconThing | null {
  switch (id) {
    case 'look':
      return { kind: 'kidHead', look };
    case 'outfit':
      return shirtPicture(look, look.clothes.shirt);
    case 'shoes':
      return { kind: 'shoe', shoe: look.shoeKind, colour: look.shoe };
    case 'backpack':
      return { kind: 'backpack', backpack: look.backpackKind, colour: look.backpackColour };
    case 'hat':
      return (look.hatId ? catalogueThing(look.hatId, look.hatColour) : null) ?? { kind: 'kidHead', look: { ...look, hatId: '' } };
    case 'glasses':
      return look.glasses ? { kind: 'glasses', glasses: look.glasses } : noGlassesPicture(look);
    default:
      return null;
  }
}

/** `shirt` by itself, in the colours she would wear it in. */
function shirtPicture(look: KidLook, shirt: ShirtKind): IconThing {
  return { kind: 'shirt', shirt, kit: look.clothes.kit ?? 'redWhite', colour: look.outfit, sleeves: look.outfitArms, drawing: look.clothes.drawing ?? '' };
}

/**
 * Her face without glasses — and without her hat, so it is not the very
 * picture "Me" shows beside it whenever she has a hat on.
 */
function noGlassesPicture(look: KidLook): IconThing {
  return { kind: 'kidHead', look: { ...look, glasses: null, hatId: '' } };
}

/**
 * **Her wardrobe, in the room** (`stage` — `ui/DressUpScene.ts`): the same
 * clothes, after "Me", the whole of her. The camera sweeps in to all of her,
 * and a tab glides it to what that tab is for — her head for a hat, her feet
 * for shoes (Jim, 21 Dec 2026: *"the camera should also move to show shoes,
 * hat, etc as those items are chosen"*) — and "Me" glides it back out.
 */
const SCENE_TABS: readonly TabId[] = ['look', ...WARDROBE_TABS];

/** Tabs only her room has — see {@link SCENE_TABS}. */
const SCENE_ONLY_TABS: ReadonlySet<TabId> = new Set<TabId>(['look']);

/**
 * Hair styles a hat cannot sit on top of — so far, none: the Mohican that
 * would be the first entry (Jim's words, 31 July 2026: "a Mohican and a hat
 * are mutually exclusive… selecting this should count against the hat,
 * disabling the hat tab") is `'mohican'` — landed 31 July 2026 (PR #138,
 * `feat/mohican-hair`, labelled "Rooster" in the picker: {@link
 * HAIR_STYLE_OPTIONS}), and the whole mechanism below was built and wired
 * against this set while it was still empty, exactly the way the shoe picker
 * was designed against `ShoeKind` before that union existed — turning it on
 * was the one-line edit this comment used to promise.
 *
 * Everything downstream of this set — hiding the Hat tab, remembering and
 * restoring the hat she had on, taking a hat off if she is already wearing
 * one when she picks an exclusive style — needed no further changes the day
 * the style actually landed. See {@link applyHairStyle}.
 *
 * Deliberately a set of styles, not a single hard-coded `'mohican'` check
 * scattered across this file: the rule is "some styles conflict with a hat",
 * not "this one specific style does", and a future second exclusive style
 * (a tall crest, say) is then also just one more entry rather than a second
 * near-identical code path.
 *
 * **Scope, on purpose:** this governs only the character creator's own Hat
 * tab — where a hat is *chosen*, once, before the park exists. It does not
 * reach into the running game's shop-and-backpack-drawer hat-wearing flow
 * (`entities/WornHat.ts`, `state/store.ts`'s `setWornHat`), which has its own,
 * separate mechanism for a style that cannot share the head with a hat
 * (`KidHandle.hairHidesHat` — the *hat* declines to draw itself, not the
 * hair; see `art/models/hair.ts`'s `HairPart.hideUnderHat`). That mechanism
 * covers Mohican too, for whatever hat she happens to still own from before —
 * it is just moot for Mohican specifically, because this file's own
 * exclusivity already keeps `wornHatUid` clear while she is wearing it, so
 * there is nothing left for `hairHidesHat` to hide. NPCs never wear hats at
 * all (`entities/npc/NpcSystem.ts` has no hat-rolling of any kind), so there
 * is no crowd-side mirror of any of this needed either.
 */
const HAT_EXCLUSIVE_HAIR_STYLES: ReadonlySet<HairStyle> = new Set<HairStyle>(['mohican']);

/** Whether `hatId` goes on over hair like that: a whole outfit's hood takes in any of it. */
const goesOver = (style: HairStyle, hatId: string | null): boolean => !HAT_EXCLUSIVE_HAIR_STYLES.has(style) || (hatId !== null && shopItem(hatId)?.outfit !== undefined);

/**
 * The player's current look, if she already has one — read fresh every time
 * this screen is built, so the constructor can seed every field from it
 * instead of this file's own hardcoded defaults.
 *
 * `null` on a genuinely fresh profile (`saveFlags.createdCharacter` still
 * `false` — `main.ts`'s `startFresh`, before `completeCharacterCreation` has
 * ever run): there is no "current" look yet, `gameStore`'s own player is
 * still sitting on `createInitialState`'s defaults, and those already equal
 * this file's own hardcoded ones, so the constructor's fallback to the
 * literal default is exactly the same answer either way.
 *
 * Not `null` whenever a character already exists — most obviously her
 * wardrobe opening this screen over a live save (`Game.openWardrobe`, which
 * mounts this straight over the running park, store already populated), the
 * path (then the menu's "Look" pill) that used to reset every field to a
 * hardcoded default the moment she reopened it. `hatId`
 * resolves `wornHatUid` back to the catalogue id this screen actually wants
 * (or `null`, bare-headed, if nothing is worn — a real answer since the Hat
 * tab's own "No hat" card, not a lookup miss); a save that predates hats
 * entirely never sets `wornHatUid` at all, which reads the same way.
 */
function currentAppearance(hers: CharacterStore | null): { readonly player: PlayerState; readonly hatId: string | null } | null {
  // A child who is not player one is at her wardrobe only as somebody already made.
  if (!hers && !saveFlags.createdCharacter) return null;
  const state = (hers ?? gameStore).get();
  const wornHat = state.inventory.find((item) => item.uid === state.wornHatUid);
  return { player: state.player, hatId: wornHat?.id ?? null };
}

export class CharacterCreation {
  private readonly root: HTMLElement;
  /** Its own picture on a canvas — `null` when she is shown in the room instead (`stage`). */
  private readonly preview: CharacterPreview | null;
  /** Whatever shows each pick: {@link preview}, or the stage she stands on in the room. */
  private readonly shown: {
    update(choice: PreviewChoice, focus?: PreviewFocus): void;
    setResting(focus: PreviewFocus): void;
    lookUp(): void;
    showBack(): void;
  };
  /** Whether the room is the picture and this is only the buttons along the bottom. */
  private readonly inScene: boolean;
  /** The name box — absent in the wardrobe, which does not change her name. */
  private readonly nameInput: HTMLInputElement | null;
  /** Whether this is the whole creator or the wardrobe's clothes-only cut of it. */
  private readonly wardrobe: boolean;

  private readonly handlers: CharacterCreationHandlers;
  /** Set when she is one of two making somebody at once. */
  private readonly seat: CreatorSeat | null;
  /** A child who is not player one, at her wardrobe; null for player one and for the creator. */
  private readonly hers: WardrobeOwner | null;
  /** Whose things the wardrobe shows: hers, or player one's `gameStore`. */
  private readonly store: CharacterStore;
  private readonly resizeObserver: ResizeObserver | null;
  private readonly leaveScreens: () => void;

  /**
   * Every field below (bar {@link petId} — see its own comment) is seeded in
   * the constructor from {@link currentAppearance}, not from a literal here:
   * a hardcoded initializer is exactly what used to make reopening this
   * screen over an existing character reset her back to a brand-new arrival.
   * Declared without an initializer on purpose — `strictPropertyInitialization`
   * still holds the constructor to assigning every one of these before it
   * returns, it just cannot be a field-literal default any more.
   */
  private skinColour: number;
  private hairColour: number;
  private hairStyle: HairStyle;
  private outfitColour: number;
  /** The arms' own colour — equal to {@link outfitColour} until a two-tone swatch is picked. */
  private outfitArmsColour: number;
  private shirtKind: ShirtKind;
  private footballKit: FootballKit;
  private footballNumber: number;
  private readonly numberPad: NumberPad;
  private bottomKind: BottomKind;
  private skirtColour: number;
  private hatColours: HatColours;
  private eyeColour: number;
  private backpackKind: BackpackKind;
  private backpackColour: number;
  private shoeKind: ShoeKind;
  private shoeColour: number;
  /** `'none'` (the default) becomes `null` wherever this leaves the file — see {@link glasses}. */
  private glassesKind: GlassesChoiceValue;
  /** Whether she uses a wheelchair. See `PlayerState.wheelchair`. */
  private wheelchair: boolean;

  /**
   * {@link glassesKind}, resolved to what everything downstream of this
   * screen actually wants: `PreviewChoice.glasses` and
   * `CharacterCreationChoice.glassesKind` are both `GlassesKind | null`, with
   * `null` the real "no glasses" answer — `'none'` is this file's own button,
   * not a value either of those ever sees. One conversion, read at both call
   * sites, rather than the same ternary repeated at each.
   */
  private get glasses(): GlassesKind | null {
    return this.glassesKind === 'none' ? null : this.glassesKind;
  }
  /**
   * `null` means "no hat" — either the child's own explicit pick (the Hat
   * tab's own "No hat" card) or the automatic one an exclusive hair style
   * makes for her (see {@link HAT_EXCLUSIVE_HAIR_STYLES}). `complete()`
   * grants nothing and clears any previously-worn hat when this is `null` at
   * submit time — see `state/store.ts`'s `completeCharacterCreation`. Seeded
   * in the constructor from {@link currentAppearance}, not a literal — see
   * the comment on {@link skinColour} and its neighbours above.
   */
  private hatId: string | null;
  /**
   * The hat she had on right before an exclusive style took it off, so
   * switching back to an ordinary style gives it back rather than resetting
   * to {@link DEFAULT_HAT_ID} — see {@link applyHairStyle}. Three states, not
   * two: `undefined` means "not currently in that borrowed state at all"
   * (including "started the screen already on an exclusive style and has
   * never had a hat to lend"); `null` means she *was* borrowed from, and the
   * honest answer is "no hat" — the Hat tab's own "No hat" card, not a lookup
   * miss (see {@link buildHatSections}); anything else is the catalogue id she
   * gets back. `undefined` rather than `null` for "nothing stashed" is the
   * whole reason this is three states: `null` was already spoken for the
   * moment "no hat" became a deliberate, reachable choice rather than
   * something that only ever happened transiently mid-exclusivity-switch.
   * Seeded in the constructor alongside {@link hatId}, for the same reason.
   */
  private hatIdBeforeExclusiveHair: string | null | undefined;
  /**
   * Unlike every other field above, this one has no "current" value to seed
   * from: a pet is a one-time free grant into the parade
   * (`completeCharacterCreation`'s `grantFree`), not an equippable slot with
   * a single live `worn*Uid` the way a hat is, so there is nothing in the
   * store that means "the pet she currently has". The suggested default is
   * exactly as good a starting point on a reopened screen as it always was
   * on a fresh one.
   */
  private petId = DEFAULT_PET_ID;

  /** The Hat tab's own panel and button — see {@link applyHairStyle}. */
  private hatPanel: HTMLElement;
  // Definite-assignment: set inside a `for (const tab of TAB_META) { if
  // (tab.id === 'hat') … }` in the constructor, which always assigns it in
  // practice (`TAB_META` always carries exactly one `'hat'` entry — the
  // `Record<TabId, HTMLElement>` two lines above it would fail to compile
  // otherwise), but is one conditional deeper than TS's control-flow
  // analysis for `strictPropertyInitialization` follows.
  private hatTabButton!: HTMLButtonElement;
  /**
   * Pictures of her as she is now, by name: each tab's picture of what she
   * has on (Jim, 21 Dec 2026: *"'Hat' should be a rendering of your current
   * hat, not a top hat that is never in the game"*), and the "No hat" and
   * "None" glasses choices, which are her without them — see
   * {@link refreshPictures}.
   */
  private readonly pictures = new Map<string, LivePicture>();
  /** Her rows of choices as loops, by the tab they are in — in the room only, so far ({@link loopRows}). */
  private readonly carousels = new Map<TabId, (OptionCarousel | NumberPad)[]>();
  /** The tab strip's tabs, in order, and how to open one — for {@link nav}. */
  private readonly tabOrder: { readonly id: TabId; readonly button: HTMLButtonElement; readonly open: () => void }[] = [];
  private openTab: TabId | null = null;
  /** Which line the arrows move along: 0 the tabs, 1… the open tab's rows. */
  private navLine = 1;

  private closed = false;
  private closeTimer: number | null = null;

  constructor(container: HTMLElement, handlers: CharacterCreationHandlers) {
    this.handlers = handlers;
    this.wardrobe = handlers.mode === 'wardrobe';
    this.seat = (handlers.mode !== 'wardrobe' && handlers.seat) || null;
    const seat = this.seat;
    const stage = handlers.mode === 'wardrobe' ? handlers.stage : undefined;
    this.inScene = stage !== undefined;
    // The wardrobe is no place for a pet: it shows her, in her clothes. `''`
    // is the preview's own "nothing" (see `refreshPreview`'s `hatId`).
    if (this.wardrobe) this.petId = '';

    // Seed every appearance field from her current look when one already
    // exists, rather than this screen's own hardcoded defaults — see
    // `currentAppearance`'s doc comment. `current` is `null` on a genuinely
    // fresh profile, in which case every `??` below falls back to exactly the
    // literal default this screen always started on.
    this.hers = (handlers.mode === 'wardrobe' && handlers.hers) || null;
    // One of two creators side by side keeps what she draws to herself until she is made: it goes on in her choice.
    this.store = this.hers?.store ?? (seat ? new CharacterStore() : gameStore);
    const current = currentAppearance(this.hers?.store ?? null);
    this.skinColour = current?.player.skinColour ?? ART.kidSkin;
    this.hairColour = current?.player.hairColour ?? PALETTE.hair;
    this.hairStyle = current?.player.hairStyle ?? 'bunches';
    this.outfitColour = current?.player.outfitColour ?? PALETTE.outfit;
    this.outfitArmsColour = current?.player.outfitArmsColour ?? PALETTE.outfit;
    this.shirtKind = current?.player.shirtKind ?? 'plain';
    this.footballKit = current?.player.footballKit ?? 'redWhite';
    this.footballNumber = current?.player.footballNumber ?? FIRST_NUMBER;
    this.bottomKind = current?.player.bottomKind ?? 'plain';
    this.skirtColour = current?.player.skirtColour ?? PALETTE.flowerViolet;
    this.hatColours = current?.player.hatColours ?? {};
    this.eyeColour = current?.player.eyeColour ?? ART.kidEye;
    this.backpackKind = current?.player.backpackKind ?? 'satchel';
    this.backpackColour = current?.player.backpackColour ?? PALETTE.backpack;
    this.shoeKind = current?.player.shoeKind ?? 'plain';
    this.shoeColour = current?.player.shoeColour ?? PALETTE.shoe;
    this.glassesKind = current ? current.player.glassesKind ?? 'none' : 'none';
    this.wheelchair = current?.player.wheelchair ?? false;

    // The hat is one step further removed: `currentAppearance` has already
    // resolved `wornHatUid` back to a catalogue id (or `null`, genuinely
    // bare-headed) for a returning character; a fresh one has no worn hat yet
    // at all, so she gets the same suggested default this screen always
    // opened on. Either way, an exclusive hair style already selected (only
    // possible on a returning character — see {@link HAT_EXCLUSIVE_HAIR_STYLES})
    // takes it off immediately, exactly as `applyHairStyle` would if she
    // picked that style by hand a moment after this screen opened, and
    // stashes whatever hat that was so switching hair styles hands it straight
    // back — see that method's own doc comment.
    // `/wardrobe?hat=bobble`: that hat on, to look at.
    const linked = this.inScene ? shopItem(`hat.${new URLSearchParams(location.search).get('hat')}`) : null;
    const resolvedHatId = linked?.id ?? (current ? current.hatId : DEFAULT_HAT_ID);
    if (!goesOver(this.hairStyle, resolvedHatId)) {
      this.hatId = null;
      this.hatIdBeforeExclusiveHair = resolvedHatId;
    } else {
      this.hatId = resolvedHatId;
      // `undefined`, not `null` — "nothing is stashed", not "what's stashed
      // is 'no hat'". See {@link hatIdBeforeExclusiveHair}'s own doc comment.
      this.hatIdBeforeExclusiveHair = undefined;
    }

    this.root = document.createElement('div');
    // `.shop-panel` gives this the same full-screen backdrop and open/close
    // fade for free (see style.css) — this is just always "open" from the
    // moment it is built, and there is no close button: finishing the form is
    // the only way out.
    //
    // In the room (`stage`) it is none of that: no backdrop and no card, only
    // the buttons, in a tray along the bottom of the screen over the park —
    // not a dialog, so not modal either. See `.charcreate--scene` in style.css.
    this.root.className = this.inScene ? 'charcreate charcreate--scene' : 'charcreate shop-panel';
    this.root.dataset.open = 'false';
    this.root.setAttribute('role', this.inScene ? 'group' : 'dialog');
    if (!this.inScene) this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', this.wardrobe ? 'Change your clothes' : 'Make your character');

    const form = document.createElement('form');
    form.className = this.inScene ? 'charcreate-card charcreate-tray' : 'charcreate-card shop-card';
    form.noValidate = true;

    // No header. There used to be a `.shop-head` band here — a 🧒 glyph, the
    // title "Make your character!" and the line "Pick how you look, then let's
    // go to the park!". The family's words (28 July 2026): "The character
    // create screen is obvious enough what its purpose is - drop the main
    // heading and subheading." On a phone that band cost about 150px off the
    // top of a screen the controls were already scrolling on, which the layout
    // fix that landed the same day had to work around. The screen is a picture
    // of a child, a name box and a row of colours; it does not need to be
    // announced. The dialog keeps its `aria-label` above, so a screen reader
    // still hears what it is.

    // --- body: preview + controls --------------------------------------
    const body = document.createElement('div');
    body.className = 'charcreate-body';

    // Its own picture, unless she is stood in the room and the room is it.
    if (stage) {
      this.preview = null;
      this.shown = stage;
    } else {
      const own = new CharacterPreview();
      this.preview = own;
      this.shown = own;
    }
    const previewWrap = document.createElement('div');
    previewWrap.className = 'charcreate-preview';
    if (this.preview) previewWrap.append(this.preview.canvas);
    // Nothing else goes in here. There used to be a `.charcreate-name-preview`
    // caption echoing the name under the picture, which on a phone put the word
    // "Eleri" directly above a name input already reading "Eleri" — the family
    // saw the name twice, one line apart, and only one of them did anything
    // (28 July 2026, GAME_DESIGN.md item 27a). The input is the one that does
    // something, so the caption went.

    const controls = document.createElement('div');
    controls.className = 'charcreate-controls';

    // Name -----------------------------------------------------------------
    // Only in the whole creator: the wardrobe changes her clothes, not who she
    // is, so it is built and never attached (`nameInput` stays null there).
    const nameSection = document.createElement('div');
    nameSection.className = 'charcreate-section';
    const nameLabel = document.createElement('label');
    nameLabel.className = 'charcreate-label';
    // Two creators at once are two name boxes: each its own id.
    const nameId = seat ? `charcreate-name-input-${seat.index + 1}` : 'charcreate-name-input';
    nameLabel.htmlFor = nameId;
    nameLabel.textContent = 'Your name';
    const nameInput = document.createElement('input');
    nameInput.id = nameId;
    nameInput.className = 'charcreate-name-input';
    nameInput.type = 'text';
    nameInput.maxLength = 18;
    nameInput.autocomplete = 'off';
    nameInput.spellcheck = false;
    // Seeded from her current name when she has one already, same reasoning
    // as every appearance field above (`currentAppearance`'s doc comment) —
    // this one field used to be the exception, hardcoded to the literal
    // default even when the old Look pill reopened this screen over a save that
    // already had a name, which is exactly what reset it.
    nameInput.value = current?.player.name ?? PLAYER_DEFAULT_NAME;
    // Her football shirt has her name on, as soon as she has typed it.
    nameInput.addEventListener('change', () => {
      if (isFootball(this.shirtKind)) this.refreshPreview('body');
    });
    nameInput.setAttribute('aria-label', 'Your name');
    const nameRow = document.createElement('div');
    nameRow.className = 'charcreate-name-row';
    const nameBox = document.createElement('div');
    nameBox.className = 'charcreate-name-box';
    nameBox.append(nameInput);
    const letters = spellWithButtons(nameInput, this.root, seat?.screens, seat ? seat.keyboard : true);
    if (seat && !seat.keyboard) {
      // The keyboard is the other child's: her name is spelled with the big letters, wherever she presses.
      nameInput.readOnly = true;
      nameInput.inputMode = 'none';
      nameInput.tabIndex = -1;
      nameInput.addEventListener('click', () => letters.click());
    }
    nameRow.append(nameBox, letters);
    nameSection.append(nameLabel, nameRow);
    this.nameInput = this.wardrobe ? null : nameInput;

    // Skin tone ---------------------------------------------------------------
    const skinToneSection = this.buildSwatchSection(
      'Skin tone',
      KID_SKIN_TONES,
      this.skinColour,
      (colour) => {
        this.skinColour = colour;
        // Skin shows on the face, the hands and the legs all at once, so this
        // is the one swatch with no better subject than the whole character.
        this.refreshPreview('all');
      },
    );

    // Hair colour ------------------------------------------------------------
    const hairColourSection = this.buildSwatchSection(
      'Hair colour',
      HAIR_SWATCHES,
      this.hairColour,
      (colour) => {
        this.hairColour = colour;
        // `hair`, not `head`: a head framing crops the styles that hang past
        // the shoulders, and a hair *colour* is mostly shown on the part that
        // hangs — a floor-length ponytail is nearly all of the hair there is.
        this.refreshPreview('hair');
      },
    );

    // Hair style ---------------------------------------------------------
    // `applyHairStyle`, not an inline `this.hairStyle = style` — a style
    // change is also the one thing on this whole screen that can reach across
    // and change the Hat tab, see that method's doc comment.
    const hairStyleSection = this.buildChoiceSection(
      'Hair style',
      HAIR_STYLES,
      this.hairStyle,
      (style) => this.applyHairStyle(style),
    );

    // Eye colour ---------------------------------------------------------------
    const eyeColourSection = this.buildSwatchSection(
      'Eye colour',
      KID_EYE_COLOURS,
      this.eyeColour,
      (colour) => {
        this.eyeColour = colour;
        this.refreshPreview('face');
      },
    );

    // Glasses -------------------------------------------------------------
    const glassesSection = this.buildChoiceSection('Glasses', GLASSES_CHOICES, this.glassesKind, (value) => {
      this.glassesKind = value;
      this.refreshPreview('face');
    });
    // "None" is her own face without glasses, as every other choice is a
    // picture of the thing itself — first in the row (`GLASSES_ORDER`).
    const noGlasses = glassesSection.querySelector<HTMLElement>('.charcreate-style-btn .charcreate-style-glyph');
    if (noGlasses) {
      this.pictures.set('none:glasses', {
        slot: noGlasses,
        fallback: GLASSES_OPTIONS.none.glyph,
        picture: noGlassesPicture,
        key: '',
      });
    }

    // Clothes colour ---------------------------------------------------------
    const outfitSection = this.buildSwatchSection(
      'Clothes colour',
      OUTFIT_SWATCHES,
      this.outfitColour,
      (colour, armsColour) => {
        this.outfitColour = colour;
        this.outfitArmsColour = armsColour;
        this.refreshPreview('body');
      },
      (show) => (this.showOutfitColour = show),
    );
    // A football shirt's colours are its own: it comes in several kits, and with her number.
    outfitSection.hidden = isFootball(this.shirtKind);
    this.numberPad = new NumberPad(this.footballNumber, (number) => {
      this.footballNumber = number;
      this.refreshPreview('body');
      this.shown.showBack();
    });
    const kitSection = this.buildKitSection();
    const numberSection = this.buildNumberSection();
    kitSection.hidden = numberSection.hidden = !isFootball(this.shirtKind);
    const shirtSection = this.buildChoiceSection('Shirt', SHIRTS, this.shirtKind, (kind) => {
      this.shirtKind = kind;
      outfitSection.hidden = isFootball(kind);
      kitSection.hidden = numberSection.hidden = !isFootball(kind);
      draw.hidden = isFootball(kind);
      this.numberPad.close();
      this.refreshPreview('body');
    });
    shirtSection.classList.add('charcreate-shirts');
    this.pictureChoices(shirtSection, SHIRTS, shirtPicture);
    const mine = shirtSection.querySelectorAll<HTMLButtonElement>('.charcreate-style-btn')[SHIRTS.findIndex(({ value }) => value === 'mine')]!;
    const draw = document.createElement('button');
    draw.type = 'button';
    draw.className = 'charcreate-draw';
    draw.innerHTML = `${iconSvg('brush')}<span>Draw a T-shirt</span>`;
    draw.addEventListener('click', () => this.drawShirt(container, mine));
    // Its place is wanted for the kits and the number.
    draw.hidden = isFootball(this.shirtKind);
    shirtSection.append(draw);

    // Skirt -------------------------------------------------------------------
    const skirtColourSection = this.buildSwatchSection('Skirt colour', SKIRT_SWATCHES, this.skirtColour, (colour) => {
      this.skirtColour = colour;
      this.refreshPreview('body');
    });
    skirtColourSection.hidden = this.bottomKind !== 'skirt';
    const skirtSection = this.buildChoiceSection('Skirt', BOTTOMS, this.bottomKind, (kind) => {
      this.bottomKind = kind;
      skirtColourSection.hidden = kind !== 'skirt';
      this.refreshPreview('body');
    });
    this.pictureChoices(skirtSection, BOTTOMS, (look, bottom) => ({
      kind: 'outfit',
      look: { ...look, clothes: { ...look.clothes, skirt: bottom === 'skirt' ? this.skirtColour : null } },
    }));

    // Shoes -------------------------------------------------------------------
    const shoeKindSection = this.buildChoiceSection('Shoes', SHOES, this.shoeKind, (kind) => {
      this.shoeKind = kind;
      this.refreshPreview('feet');
    });

    // Only `'plain'` actually shows this swatch's colour. Flagged in QA (31
    // July 2026): picking Sparkly leaves "Sky" pressed here while the shoe
    // renders its own fixed pink glitter. That is `art/models/shoes.ts`'s own
    // design, not a bug this file introduced — its `FOOT_COLOUR` table gives
    // `'ripika'`, `'sandal'` and `'sparkle'` each a fixed palette the same way
    // the RiPika/Trilla backpacks keep their own colours (`backpacks.ts`'s
    // `collar()`): a themed pair is that theme's own colours, not a canvas
    // for whichever swatch happens to be selected. Left as-is rather than
    // hiding the swatch for those three kinds — unlike the backpack, none of
    // them has a collar/strap equivalent left over for the chosen colour to
    // paint instead, so hiding it would leave those three tabs with nothing
    // for the swatch row to do at all, which reads as more broken, not less.
    const shoeColourSection = this.buildSwatchSection(
      'Shoe colour',
      SHOE_SWATCHES,
      this.shoeColour,
      (colour) => {
        this.shoeColour = colour;
        this.refreshPreview('feet');
      },
    );

    // Wheelchair --------------------------------------------------------------
    const wheelchairSection = this.buildChoiceSection(
      'Getting about',
      GET_AROUND_CHOICES,
      this.wheelchair ? 'wheelchair' : 'walk',
      (value) => {
        this.wheelchair = value === 'wheelchair';
        this.refreshPreview('all');
      },
    );

    // Backpack ---------------------------------------------------------------
    // Both halves frame the bag, which means the preview turns her round to
    // show you her back — see `characterCreationPreview.ts`'s `BACK_TURN`.
    const backpackSection = this.buildChoiceSection(
      'Backpack',
      BACKPACKS,
      this.backpackKind,
      (kind) => {
        this.backpackKind = kind;
        this.refreshPreview('backpack');
      },
    );

    const backpackColourSection = this.buildSwatchSection(
      'Backpack colour',
      BACKPACK_SWATCHES,
      this.backpackColour,
      (colour) => {
        this.backpackColour = colour;
        this.refreshPreview('backpack');
      },
    );

    // Starting hat ------------------------------------------------------
    // Built through a method, not inline, because {@link applyHairStyle}
    // needs to rebuild this same card grid later — with a *different*
    // starting selection — the moment a hat comes back from being lent out to
    // an exclusive hair style.
    const hatSections = this.buildHatSections();

    // Starting pet ------------------------------------------------------
    const petSection = this.buildCardSection(
      'Starting pet',
      PET_OPTIONS,
      this.petId,
      (item) => {
        this.petId = item.id;
        this.refreshPreview('pet');
      },
    );

    // --- the tab strip ----------------------------------------------------
    // Panels grouped exactly as {@link TAB_META} names them — each one the
    // section(s) that already agreed on a single camera focus before tabs
    // existed (see that constant's doc comment).
    const panels: Readonly<Record<TabId, HTMLElement>> = {
      look: this.buildTabPanel('look', []),
      skin: this.buildTabPanel('skin', [skinToneSection]),
      hair: this.buildTabPanel('hair', [hairColourSection, hairStyleSection]),
      eyes: this.buildTabPanel('eyes', [eyeColourSection]),
      glasses: this.buildTabPanel('glasses', [glassesSection]),
      outfit: this.buildTabPanel('outfit', [shirtSection, outfitSection, kitSection, numberSection]),
      skirt: this.buildTabPanel('skirt', [skirtSection, skirtColourSection]),
      shoes: this.buildTabPanel('shoes', [shoeKindSection, shoeColourSection]),
      wheelchair: this.buildTabPanel('wheelchair', [wheelchairSection]),
      hat: this.buildTabPanel('hat', hatSections),
      backpack: this.buildTabPanel('backpack', [backpackSection, backpackColourSection]),
      pet: this.buildTabPanel('pet', [petSection]),
    };

    // Reuses `.charcreate-styles`/`.charcreate-style-btn` verbatim — the same
    // glyph-and-label grid `buildChoiceSection` already draws for a hair style
    // or a backpack shape. A tab **is** a choice grid, one level up: "which
    // category" rather than "which value within one", so it earns the same
    // look rather than a bespoke one, and for free it also carries the fix
    // documented on `.charcreate-styles` in style.css — the row wraps onto a
    // second line instead of ever needing a horizontal scroll to find a tab.
    const tabStrip = document.createElement('div');
    tabStrip.className = 'charcreate-styles';
    tabStrip.setAttribute('role', 'tablist');
    tabStrip.setAttribute('aria-label', 'What to change');

    // Tab + button paired up as they are built, and switched by reference —
    // not by index into two parallel arrays, which `tsconfig`'s
    // `noUncheckedIndexedAccess` (rightly) will not let stand unchecked, and
    // which is more ceremony than this needs anyway.
    interface TabHandle {
      readonly meta: (typeof TAB_META)[number];
      readonly button: HTMLButtonElement;
    }
    const tabHandles: TabHandle[] = [];

    const selectTab = (target: TabHandle): void => {
      for (const handle of tabHandles) {
        const active = handle === target;
        panels[handle.meta.id].hidden = !active;
        handle.button.dataset.selected = active ? 'true' : 'false';
        handle.button.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      this.openTab = target.meta.id;
      this.navLine = (this.carousels.get(target.meta.id)?.length ?? 0) > 0 ? 1 : 0;
      // The whole point: the camera's resting place moves with the tab, not
      // just with the last thing tapped inside it. See `setResting`'s own
      // doc comment for why this — not another `refreshPreview` call — is
      // the right primitive here: nothing about the character changed.
      this.shown.setResting(target.meta.focus);
    };

    // The tabs this screen offers: all of them, or the wardrobe's clothes —
    // with "Me", the whole of her, first when she is stood in the room.
    const shownTabs = this.wardrobe
      ? (this.inScene ? SCENE_TABS : WARDROBE_TABS)
          .map((id) => TAB_META.find((tab) => tab.id === id))
          .filter((tab) => tab !== undefined)
      : TAB_META.filter((tab) => !SCENE_ONLY_TABS.has(tab.id));

    let isFirstTab = true;
    for (const tab of shownTabs) {
      const active = isFirstTab;
      isFirstTab = false;

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'charcreate-style-btn';
      button.id = `charcreate-tab-${tab.id}`;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', panels[tab.id].id);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
      button.dataset.selected = active ? 'true' : 'false';
      button.innerHTML =
        `<span class="charcreate-style-glyph">${iconSvg(tab.glyph)}</span><span>${escapeHtml(tab.label)}</span>`;
      const handle: TabHandle = { meta: tab, button };
      button.addEventListener('click', () => selectTab(handle));
      tabHandles.push(handle);
      tabStrip.append(button);
      this.tabOrder.push({ id: tab.id, button, open: () => selectTab(handle) });
      const glyph = button.querySelector<HTMLElement>('.charcreate-style-glyph');
      if (glyph && TAB_PICTURED.has(tab.id)) {
        this.pictures.set(`tab:${tab.id}`, { slot: glyph, fallback: tab.glyph, picture: (look) => tabPicture(tab.id, look), key: '' });
      }
      // The two references `applyHairStyle` needs to hide/show this one tab
      // later — captured here rather than re-derived from `TAB_META`/`panels`
      // each time, since `Record` access by a literal key is the only other
      // safe option and `'hat'` typed out at every call site is worse than
      // naming it once.
      if (tab.id === 'hat') {
        this.hatTabButton = button;
        // Matches what `applyHairStyle` would do a moment later if she picked
        // an exclusive style by hand: hidden from the very first frame, not
        // shown then immediately hidden, on a reopened screen that starts
        // already on one (`this.hairStyle` is seeded above, before this loop
        // runs).
        button.hidden = this.hatOptions().length === 0;
      }
    }
    this.hatPanel = panels.hat;

    // The strip itself is not a `.charcreate-section` (it carries no
    // `.charcreate-label`, a tab button already names itself), but it still
    // wants that class's bottom margin ahead of whichever panel is showing —
    // easiest borrowed the same way `.charcreate-tabpanel` borrows nothing at
    // all below.
    const tabStripSection = document.createElement('div');
    tabStripSection.className = 'charcreate-section';
    tabStripSection.append(tabStrip);

    // Every panel starts `hidden` (see `buildTabPanel`); the first tab is the
    // one exception, un-hidden directly rather than through `selectTab` so
    // construction does not also fire an unnecessary `preview.setResting`
    // call before the preview it would move even exists.
    const firstTab = shownTabs[0];
    if (firstTab) {
      panels[firstTab.id].hidden = false;
      this.openTab = firstTab.id;
      // The creator's first tab rests on the whole child, which is where the
      // preview starts anyway; the wardrobe's (her outfit) frames her body.
      if (firstTab.focus !== 'all') this.shown.setResting(firstTab.focus);
    }

    controls.append(
      ...(this.nameInput ? [nameSection] : []),
      tabStripSection,
      ...shownTabs.map((tab) => panels[tab.id]),
    );
    if (this.preview) body.append(previewWrap);
    body.append(controls);
    // In the room, every row of choices goes round and round with hers in the
    // middle (Jim, 21 Dec 2026: *"should be an infinite carousel with
    // currently chosen in the middle"*). The creator's dialog keeps its rows
    // until it becomes the room too.
    if (this.inScene) for (const tab of shownTabs) this.loopRows(tab.id, panels[tab.id]);
    if (firstTab) this.navLine = (this.carousels.get(firstTab.id)?.length ?? 0) > 0 ? 1 : 0;
    // `/wardrobe?hat=bobble` and `/wardrobe?shirt=football` open where one is chosen.
    const asked = new URLSearchParams(location.search);
    const about = asked.has('hat') ? 'hat' : asked.has('shirt') || asked.has('kit') || asked.has('number') ? 'outfit' : asked.has('skirt') ? 'skirt' : null;
    if (this.inScene && about) this.tabOrder.find((tab) => tab.id === about)?.open();
    // …and with a number, on the number.
    if (asked.has('number') && about === 'outfit' && isFootball(this.shirtKind)) {
      this.navLine = this.navRows().indexOf(this.numberPad) + 1;
      this.shown.showBack();
    }

    // --- footer ----------------------------------------------------------
    const footer = document.createElement('div');
    footer.className = 'shop-foot';
    const goButton = document.createElement('button');
    goButton.type = 'submit';
    goButton.className = 'shop-buy charcreate-go';
    goButton.innerHTML = this.wardrobe
      ? `<span class="emoji">${iconSvg('shirt')}</span><span>All done!</span>`
      : `<span class="emoji">${iconSvg('bus')}</span><span>Let’s go!</span>`;
    footer.append(goButton);

    form.append(body, footer);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.complete();
    });
    this.root.append(form);
    container.append(this.root);
    if (this.hers) {
      // The mouse is player one's: it presses nothing of hers. A press by her own controls (`element.click()`) is no pointer's.
      const notTheMouse = (event: Event): void => {
        const type = (event as PointerEvent).pointerType;
        if (type === 'mouse' || (event.type === 'mousedown' && type === undefined)) {
          event.stopPropagation();
          event.preventDefault();
        }
      };
      for (const kind of ['pointerdown', 'mousedown', 'click']) this.root.addEventListener(kind, notTheMouse, { capture: true });
      this.root.dataset.pointed = 'false';
    }

    // A resize on the canvas's OWN box (phone rotation, layout reflow at the
    // 700px breakpoint) keeps the render buffer's aspect ratio matching its
    // CSS box exactly. Observing `previewWrap` instead would read the wrong
    // number: it is a flex child that centres the canvas inside a wider band
    // on a phone and stretches to its sibling's height on a desktop, so its
    // box is not the canvas's box — see the `align-items: flex-start` note on
    // `.charcreate-body` in style.css for the other half of this fix.
    const preview = this.preview;
    if (preview) {
      this.resizeObserver = new ResizeObserver(() => {
        preview.resize(preview.canvas.clientWidth, preview.canvas.clientHeight);
      });
      this.resizeObserver.observe(preview.canvas);
    } else {
      this.resizeObserver = null;
    }

    this.refreshPreview();
    this.leaveScreens = (seat?.screens ?? this.hers?.screens ?? screens).add({
      name: this.wardrobe ? 'wardrobe' : 'characterCreation',
      root: this.root,
      isOpen: () => !this.closed,
      // Her wardrobe's rows are loops with their own way along them.
      ...(this.inScene ? { move: (dx: number, dy: number) => this.nav(dx, dy), back: () => this.finish() } : {}),
      // The keyboard's own numbers, where one is being chosen.
      keys: () => (this.numberPad.row.offsetParent && document.activeElement !== this.nameInput ? DIGIT_KEYS : null),
      key: (code) => this.numberPad.press(Number(code.at(-1))),
      start: () => (seat && !seat.keyboard ? letters : (this.nameInput ?? goButton)),
    });

    // Pop in on the next frame — same one-shot `shop-pop` card animation
    // every other panel in the game gets, see style.css.
    requestAnimationFrame(() => {
      this.root.dataset.open = 'true';
      // The wardrobe has no box to type in, and nothing else is focused for
      // her: a hop pressed on the way in would otherwise press it.
      if (seat && !seat.keyboard) return;
      this.nameInput?.focus();
      this.nameInput?.select();
    });
  }

  dispose(): void {
    if (this.closeTimer !== null) window.clearTimeout(this.closeTimer);
    this.leaveScreens();
    for (const rows of this.carousels.values()) for (const row of rows) row.dispose();
    this.resizeObserver?.disconnect();
    this.preview?.dispose();
    this.root.remove();
  }

  // -------------------------------------------------------------- internals

  /**
   * Wraps one or more sections into a tab's panel — the "Hair" tab is colour
   * then style, everything else here is one section alone.
   *
   * `id`/`aria-labelledby` are derived from `id` rather than threaded through
   * as a parameter, so this (built first, while the tab strip's buttons do
   * not exist yet) and the button `aria-controls` points at it (built after,
   * from the same {@link TAB_META} table) agree on the string without either
   * one needing to hand it to the other. Starts `hidden` — the constructor
   * unhides exactly the first tab once every panel in {@link TAB_META} exists,
   * see `selectTab`'s initial call below.
   */
  private buildTabPanel(id: TabId, sections: readonly HTMLElement[]): HTMLElement {
    const panel = document.createElement('div');
    panel.className = 'charcreate-tabpanel';
    panel.id = `charcreate-tabpanel-${id}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', `charcreate-tab-${id}`);
    panel.hidden = true;
    panel.append(...sections);
    return panel;
  }

  /**
   * A row of curated one-tap swatches, **plus** a "Custom colour" tile that
   * opens {@link ColourWheelPicker} — see that class's doc comment for why
   * this is additive rather than a replacement. Both paths call the same
   * `onPick`, so the rest of this screen (the preview, the saved choice)
   * cannot tell a custom pick from a curated one — a bare hex number either
   * way, exactly like every colour field already stores.
   *
   * `onPick`'s second argument is only ever interesting to the outfit tab: a
   * two-tone {@link Swatch} passes its own `armsColour` through, and every
   * other swatch — curated or from the wheel — passes the same colour twice,
   * which is what makes every other caller's single-parameter callback still
   * valid here (it simply never looks at the second argument).
   */
  private buildSwatchSection(
    label: string,
    swatches: readonly Swatch[],
    initial: number,
    onPick: (colour: number, armsColour: number) => void,
    /** Given the way to show a colour chosen somewhere else. */
    onBuilt?: (show: (colour: number) => void) => void,
  ): HTMLElement {
    const section = document.createElement('div');
    section.className = 'charcreate-section';
    const labelEl = document.createElement('p');
    labelEl.className = 'charcreate-label';
    labelEl.textContent = label;
    const row = document.createElement('div');
    row.className = 'charcreate-swatches';
    const buttons: HTMLButtonElement[] = [];
    // The colour actually applied right now — starts at `initial`, and is
    // kept in step by both a curated click and a wheel drag, so reopening the
    // wheel (or checking whether it should show its own selection ring)
    // always reflects what the character is really wearing.
    let current = initial;

    const selectCurated = (button: HTMLButtonElement) => {
      for (const other of buttons) {
        const selected = other === button;
        other.dataset.selected = selected ? 'true' : 'false';
        other.setAttribute('aria-pressed', selected ? 'true' : 'false');
      }
      picker.setSelected(false);
      picker.close();
    };

    for (const swatch of swatches) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'charcreate-swatch';
      button.style.setProperty('--swatch-colour', hexToCss(swatch.colour));
      // Two-tone tiles (today, only the outfit tab's 'Red & White') get a
      // second CSS custom property and a modifier class that splits the
      // background between them — see `.charcreate-swatch--two-tone` in
      // style.css. Every other swatch never sets this at all, so it keeps
      // the plain single-colour circle it always had.
      if (swatch.armsColour !== undefined) {
        button.classList.add('charcreate-swatch--two-tone');
        button.style.setProperty('--swatch-arms-colour', hexToCss(swatch.armsColour));
      }
      button.dataset.selected = swatch.colour === initial ? 'true' : 'false';
      button.setAttribute('aria-pressed', swatch.colour === initial ? 'true' : 'false');
      button.setAttribute('aria-label', swatch.label);
      button.title = swatch.label;
      button.addEventListener('click', () => {
        current = swatch.colour;
        onPick(swatch.colour, swatch.armsColour ?? swatch.colour);
        selectCurated(button);
      });
      buttons.push(button);
      row.append(button);
    }

    const picker = new ColourWheelPicker({
      ...(this.seat ? { screens: this.seat.screens, focusBack: this.seat.keyboard } : this.hers ? { screens: this.hers.screens, focusBack: false } : {}),
      // The wheel only ever offers one colour, so a custom pick is always
      // single-tone — same behaviour a curated single-colour swatch gets.
      onChange: (colour) => {
        current = colour;
        onPick(colour, colour);
        for (const other of buttons) {
          other.dataset.selected = 'false';
          other.setAttribute('aria-pressed', 'false');
        }
        picker.setSelected(true);
      },
      // Only the "colour buttons" — the curated presets — hide while the
      // wheel is open: they are not usefully tappable mid-drag, and hiding
      // them frees the vertical space the wheel + brightness bar + Done
      // button need most. The trigger tile itself (`picker.trigger`, also in
      // `row`) stays put — it is how a child would notice the picker at all,
      // and it doubles as the panel's own expanded/collapsed indicator via
      // its `aria-expanded`.
      onOpenChange: (open) => {
        for (const button of buttons) button.hidden = open;
      },
    });
    onBuilt?.((colour) => {
      current = colour;
      const curated = buttons[swatches.findIndex((swatch) => swatch.colour === colour && swatch.armsColour === undefined)];
      if (curated) return selectCurated(curated);
      for (const other of buttons) {
        other.dataset.selected = 'false';
        other.setAttribute('aria-pressed', 'false');
      }
      picker.setSelected(true);
    });
    // Starts selected when the field's starting colour is not one of the
    // curated presets at all — e.g. a save file carrying an earlier custom
    // pick reopening the creator.
    picker.setSelected(!swatches.some((swatch) => swatch.colour === initial));
    row.append(picker.trigger);
    // Settling a looping row on the "+" does not open the wheel: opening it
    // is a decision, not a browse (`OptionCarousel.ts`).
    picker.trigger.dataset.carouselManual = '';
    picker.trigger.addEventListener('click', () => picker.toggle(current));

    section.append(labelEl, row, picker.panel);
    return section;
  }

  /** The football shirt's row of ready-made colours: no wheel, for a kit is two of them. */
  private buildKitSection(): HTMLElement {
    const section = document.createElement('div');
    section.className = 'charcreate-section';
    const labelEl = document.createElement('p');
    labelEl.className = 'charcreate-label';
    labelEl.textContent = 'Football colours';
    const row = document.createElement('div');
    row.className = 'charcreate-swatches';
    const buttons = (Object.keys(KIT_LABELS) as FootballKit[]).map((kit) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'charcreate-swatch';
      button.style.background = kitSwatch(kit);
      if (kit === 'lionesses') {
        button.classList.add('charcreate-swatch--named');
        button.textContent = KIT_LABELS[kit];
        button.style.color = hexToCss(ART.englandBlue);
      }
      button.setAttribute('aria-label', KIT_LABELS[kit]);
      button.title = KIT_LABELS[kit];
      const show = (on: boolean): void => {
        button.dataset.selected = String(on);
        button.setAttribute('aria-pressed', String(on));
      };
      show(kit === this.footballKit);
      button.addEventListener('click', () => {
        this.footballKit = kit;
        for (const other of buttons) other.show(other.button === button);
        this.numberPad.close();
        this.colourNumber();
        this.refreshPreview('body');
      });
      return { button, show };
    });
    row.append(...buttons.map(({ button }) => button));
    section.append(labelEl, row);
    return section;
  }

  private buildNumberSection(): HTMLElement {
    const section = document.createElement('div');
    section.className = 'charcreate-section';
    const labelEl = document.createElement('p');
    labelEl.className = 'charcreate-label';
    labelEl.textContent = 'Number';
    this.colourNumber();
    section.append(labelEl, this.numberPad.row);
    return section;
  }

  /** The number so far, in the colours it is on her back. */
  private colourNumber(): void {
    const colours = footballColours({ shirt: 'football', kit: this.footballKit });
    if (colours) this.numberPad.colours(hexToCss(colours.body), hexToCss(colours.letters));
  }

  /**
   * A grid of glyph-and-label buttons — one picked at a time.
   *
   * The hair-style row's own markup, lifted into a helper the day the backpack
   * shapes needed the identical thing: same `charcreate-styles` grid, same
   * `charcreate-style-btn`, same `aria-pressed` bookkeeping. Two copies of a
   * picker is how a codebase ends up with pickers that drift apart, which
   * GAME_DESIGN.md's PREVIEW RULE exists to prevent.
   */
  private buildChoiceSection<T extends string>(
    label: string,
    choices: readonly Choice<T>[],
    initial: T,
    onPick: (value: T) => void,
  ): HTMLElement {
    const section = document.createElement('div');
    section.className = 'charcreate-section';
    const labelEl = document.createElement('p');
    labelEl.className = 'charcreate-label';
    labelEl.textContent = label;
    const row = document.createElement('div');
    row.className = 'charcreate-styles';
    const buttons: HTMLButtonElement[] = [];
    for (const choice of choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'charcreate-style-btn';
      button.dataset.selected = choice.value === initial ? 'true' : 'false';
      button.setAttribute('aria-pressed', choice.value === initial ? 'true' : 'false');
      button.innerHTML =
        `<span class="charcreate-style-glyph">${choice.thing ? thingIconHtml(choice.thing, choice.glyph) : iconSvg(choice.glyph)}</span>` +
        `<span>${escapeHtml(choice.label)}</span>`;
      button.addEventListener('click', () => {
        onPick(choice.value);
        for (const other of buttons) {
          const selected = other === button;
          other.dataset.selected = selected ? 'true' : 'false';
          other.setAttribute('aria-pressed', selected ? 'true' : 'false');
        }
      });
      buttons.push(button);
      row.append(button);
    }
    section.append(labelEl, row);
    return section;
  }

  /** Every button of `section` shows `picture` of its choice, kept up to date with the rest she has on. */
  private pictureChoices<T extends string>(section: HTMLElement, choices: readonly Choice<T>[], picture: (look: KidLook, value: T) => IconThing): void {
    section.querySelectorAll<HTMLElement>('.charcreate-style-glyph').forEach((slot, i) => {
      const choice = choices[i]!;
      this.pictures.set(`choice:${choice.value}:${choice.label}`, {
        slot,
        fallback: choice.glyph,
        picture: (look) => picture(look, choice.value),
        key: '',
      });
    });
  }

  private showOutfitColour: (colour: number) => void = () => {};

  /** Off to draw on her own T-shirt, and back with it on: `mine` is its button. */
  private drawShirt(container: HTMLElement, mine: HTMLButtonElement): void {
    // One of two on the screen (a creator in her half, a second child's wardrobe): in her own part of it, from her own controls.
    const on = this.seat?.screens ?? this.hers?.screens;
    void openDrawShirt(container, {
      cloth: this.outfitColour,
      look: () => this.previewed(),
      mayOpen: () => !this.closed,
      store: this.store,
      ...(on ? { on } : {}),
      onDone: (cloth) => {
        if (cloth !== this.outfitColour) {
          this.outfitColour = this.outfitArmsColour = cloth;
          this.showOutfitColour(cloth);
        }
        mine.click();
        this.refreshPreview('drawing');
        // Until she presses anything: the press is the screen's as well.
        const listening = { capture: true, signal: AbortSignal.timeout(3000) };
        for (const kind of ['pointerdown', 'keydown', 'click', 'focusin']) window.addEventListener(kind, () => this.shown.lookUp(), listening);
      },
    });
  }

  /** What she has on, as chosen here; the name being typed is the one on her back. */
  private get clothes(): KidClothes {
    const { shirtKind, footballKit, footballNumber, bottomKind, skirtColour } = this;
    const name = this.nameInput?.value ?? this.store.get().player.name;
    const { shirtDesigns, shirtDesign } = this.store.get().player;
    return clothesOf({ name, shirtKind, footballKit, footballNumber, bottomKind, skirtColour, shirtDesigns, shirtDesign });
  }

  /**
   * `noneOption` is additive, and only the Hat tab uses it — see
   * {@link buildHatSections}. Every other caller (today, only "Starting pet")
   * omits it and gets exactly the plain item grid this always built: one
   * button per {@link ShopItem}, `onPick` given the item tapped.
   */
  private buildCardSection(
    label: string,
    items: readonly ShopItem[],
    initialId: string,
    onPick: (item: ShopItem) => void,
    noneOption?: NoneCardOption,
  ): HTMLElement {
    const section = document.createElement('div');
    section.className = 'charcreate-section';
    const labelEl = document.createElement('p');
    labelEl.className = 'charcreate-label';
    labelEl.textContent = label;
    const grid = document.createElement('div');
    grid.className = 'charcreate-grid';
    const buttons: HTMLButtonElement[] = [];

    // First, so a bare head reads as a real, always-available choice rather
    // than something tucked away after every hat there is to buy — the same
    // "the safe answer comes first" ordering `GLASSES_ORDER` already uses for
    // its own "None".
    if (noneOption) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'shop-row charcreate-row';
      button.dataset.selected = noneOption.selected ? 'true' : 'false';
      button.setAttribute('aria-pressed', noneOption.selected ? 'true' : 'false');
      button.innerHTML =
        `<span class="row-icon">${iconSvg(noneOption.icon)}</span>` +
        `<span class="row-name">${escapeHtml(noneOption.label)}</span>`;
      button.addEventListener('click', () => {
        noneOption.onPick();
        for (const other of buttons) {
          const selected = other === button;
          other.dataset.selected = selected ? 'true' : 'false';
          other.setAttribute('aria-pressed', selected ? 'true' : 'false');
        }
      });
      buttons.push(button);
      grid.append(button);
    }

    for (const item of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'shop-row charcreate-row';
      button.dataset.selected = item.id === initialId ? 'true' : 'false';
      button.setAttribute('aria-pressed', item.id === initialId ? 'true' : 'false');
      button.innerHTML =
        `<span class="row-icon">${thingIconHtml({ kind: 'item', item }, item.icon)}</span>` +
        `<span class="row-name">${escapeHtml(item.displayName)}</span>`;
      button.addEventListener('click', () => {
        onPick(item);
        for (const other of buttons) {
          const selected = other === button;
          other.dataset.selected = selected ? 'true' : 'false';
          other.setAttribute('aria-pressed', selected ? 'true' : 'false');
        }
      });
      buttons.push(button);
      grid.append(button);
    }
    section.append(labelEl, grid);
    return section;
  }

  /**
   * The Hat tab's own card grid — a method rather than an inline call so
   * {@link applyHairStyle} can rebuild it later with a different starting
   * selection, the moment a lent-out hat comes back.
   *
   * Carries its own "No hat" card (`noneOption`) — a real, always-available
   * choice, distinct from an exclusive hair style automatically taking the
   * hat off (see {@link HAT_EXCLUSIVE_HAIR_STYLES}) and distinct from simply
   * never having bought one: a child who owns every hat in the shop can still
   * choose to wear none of them. Not a catalogue entry (`world/building/
   * shops/catalogue.ts`'s `ShopItem`) — nobody buys nothing, and a fake entry
   * there would need a shop shelf, a price and a Cute-o-dex page that make no
   * sense, the same reason `GLASSES_OPTIONS`'s own `'none'` lives in this file
   * rather than `art/models/glasses.ts`. Picking it just sets `hatId` to
   * `null`, a value `complete()`, `state/store.ts`'s
   * `completeCharacterCreation` and `entities/WornHat.ts` already all treat
   * as "bare-headed" perfectly happily — the mechanism already existed for
   * the Mohican case, this only adds a second, deliberate way to reach it.
   */
  /** The hats she may choose from: every one, and in her wardrobe any whole outfit she has; over a style no hat goes on, only that. */
  private hatOptions(): readonly ShopItem[] {
    const hers = this.wardrobe ? this.store.get().inventory.map(({ id }) => shopItem(id)) : [];
    const outfits = [...new Set(hers)].filter((item) => item !== null && item.outfit !== undefined) as ShopItem[];
    return [...HAT_OPTIONS, ...outfits].filter(({ id }) => goesOver(this.hairStyle, id));
  }

  private buildHatSections(): HTMLElement[] {
    const hats = this.hatOptions();
    // A row of colours for each hat that has a choice of them, and hers shown.
    const colours = new Map(
      HAT_OPTIONS.flatMap(({ id, ownColour }) => {
        if (ownColour === undefined) return [];
        const swatches = SKIRT_SWATCHES.some(({ colour }) => colour === ownColour)
          ? SKIRT_SWATCHES
          : [{ colour: ownColour, label: 'As it comes' }, ...SKIRT_SWATCHES];
        const row = this.buildSwatchSection('Hat colour', swatches, this.hatColours[id] ?? ownColour, (colour) => {
          this.hatColours = { ...this.hatColours, [id]: colour };
          this.refreshPreview('head');
        });
        return [[id, row] as const];
      }),
    );
    const showColours = (): void => {
      for (const [id, row] of colours) row.hidden = id !== this.hatId;
    };
    showColours();
    const section = this.buildCardSection(
      // In the wardrobe it is simply the hat she puts on, not one to start with.
      this.wardrobe ? 'Hat' : 'Starting hat',
      hats,
      this.hatId ?? '',
      (item) => {
        this.hatId = item.id;
        showColours();
        this.refreshPreview(item.outfit ? 'all' : 'head');
      },
      {
        icon: NO_HAT_GLYPH,
        label: 'No hat',
        selected: this.hatId === null,
        onPick: () => {
          this.hatId = null;
          showColours();
          this.refreshPreview('head');
        },
      },
    );
    // "No hat" is her bare head, a picture of her with nothing on it rather
    // than a gesture — the first card in the row (`buildCardSection`).
    const noHat = section.querySelector<HTMLElement>('.charcreate-row .row-icon');
    if (noHat) {
      this.pictures.set('none:hat', {
        slot: noHat,
        fallback: NO_HAT_GLYPH,
        picture: (look) => ({ kind: 'kidHead', look: { ...look, hatId: '' } }),
        key: '',
      });
    }
    // Each hat in the colour she chose for it.
    section.querySelectorAll<HTMLElement>('.charcreate-row .row-icon').forEach((slot, nth) => {
      const item = hats[nth - 1];
      if (!item || item.ownColour === undefined) return;
      const picture = (): IconThing => ({ kind: 'item', item, colour: this.hatColours[item.id] ?? null });
      this.pictures.set(`hat:${item.id}`, { slot, fallback: item.icon, picture, key: '' });
    });
    return [section, ...colours.values()];
  }

  /**
   * Applies a hair-style pick, and — the reason this is not simply
   * `this.hairStyle = style` inline at the one call site — carries the hat
   * across the boundary {@link HAT_EXCLUSIVE_HAIR_STYLES} draws.
   *
   * Jim's words, 31 July 2026: "a Mohican and a hat are mutually exclusive…
   * selecting this should count against the hat, disabling the hat tab."
   * Hidden, not merely disabled — greyed-out-and-tappable invites "why can't
   * I press this" from a six-year-old, and the same "the button simply isn't
   * there until it means something" precedent already exists for the jet
   * pack's fly button (`entities/WornJetpack.ts`-adjacent work, `ui/
   * ScreenControls.ts`), shown only once a jet pack is actually worn.
   *
   * The hat itself is **remembered, not thrown away**: entering an exclusive
   * style stashes whatever `hatId` was in `hatIdBeforeExclusiveHair` and sets
   * `hatId` to `null`; leaving one restores it (or falls back to
   * {@link DEFAULT_HAT_ID} if she never had one — starting the screen already
   * on an exclusive style, say). A six-year-old who tries a mohawk and then
   * picks a different style finding her party hat waiting for her is the
   * nicer behaviour, and it costs nothing extra to keep: this is pure
   * in-session UI state, no different from every other tab already
   * remembering whatever she last tapped in it. It does **not** persist
   * across a whole browser session the way the save does — but reopening the
   * creator on an *existing* character (her wardrobe, `Game.openWardrobe`) starts
   * every field, hat included, from her current look rather than a hardcoded
   * default (see `currentAppearance`), and this method's own constructor-time
   * counterpart (see the constructor's seeding block) applies exactly this
   * same exclusivity rule up front if she reopens the screen already on an
   * exclusive style.
   */
  private applyHairStyle(style: HairStyle): void {
    const wasExclusive = HAT_EXCLUSIVE_HAIR_STYLES.has(this.hairStyle);
    this.hairStyle = style;

    // `this.hatId` must be fully resolved *before* the one `refreshPreview`
    // call below — that call reads `this.hatId` fresh, but only once, and it
    // used to run first: caught in QA (31 July 2026) as the Sparkly Crown
    // staying visibly worn the moment Rooster was picked, because the tab
    // itself hid correctly (a direct DOM write, `hatTabButton.hidden`,
    // independent of the preview) while the 3D preview kept rendering
    // whatever `hatId` was still set to a line later. So: settle every field
    // first, touch the preview last.
    const isExclusive = HAT_EXCLUSIVE_HAIR_STYLES.has(style);
    if (isExclusive !== wasExclusive) {
      this.hatTabButton.hidden = this.hatOptions().length === 0;

      if (isExclusive) {
        if (!goesOver(style, this.hatId)) {
          this.hatIdBeforeExclusiveHair = this.hatId;
          this.hatId = null;
        }
      } else if (this.hatId === null) {
        // `!== undefined`, not `??`: `hatIdBeforeExclusiveHair` being `null`
        // is itself a real, stashed answer since the Hat tab's own "No hat"
        // card landed — she may have entered the exclusive style already
        // bare-headed by her own choice, and `??` cannot tell that apart from
        // "nothing was ever stashed" (also `null`-shaped before that card
        // existed, back when `hatId` was never deliberately `null`). Only
        // `undefined` — this field's own "no borrow in progress" state —
        // falls back to {@link DEFAULT_HAT_ID}.
        this.hatId = this.hatIdBeforeExclusiveHair !== undefined ? this.hatIdBeforeExclusiveHair : DEFAULT_HAT_ID;
        this.hatIdBeforeExclusiveHair = undefined;
      }
      // Only the card grid's *content* needs rebuilding — which cards there
      // are and which shows selected. The panel's own visibility is untouched
      // here on purpose: she is on the Hair tab making this change, and
      // `selectTab` alone decides when a panel is shown.
      this.hatPanel.replaceChildren(...this.buildHatSections());
      if (this.inScene) this.loopRows('hat', this.hatPanel);
    }

    this.refreshPreview('hair');
  }

  /**
   * Rebuilds the preview, framed on whatever the child just changed.
   *
   * The family's note was that the hat they were choosing was cropped out of
   * shot, and the same for the pet and for eye colour — so every control says
   * what it is about and the preview camera goes there, then drifts back.
   */
  private refreshPreview(focus: PreviewFocus = 'all'): void {
    this.shown.update(this.previewed(), focus);
    this.refreshPictures();
  }

  private previewed(): PreviewChoice {
    // What she has on that this screen does not change — her face paint and
    // the keyring on her bag — shown as she wears them, since the wardrobe is
    // a picture of *her* (the face-paint stall's `playerLook` does the same).
    const state = this.wardrobe ? this.store.get() : null;
    const keychain = state?.inventory.find((item) => item.uid === state.wornKeychainUid);
    const paint = state?.player.facePaint ?? null;
    return {
      skin: this.skinColour,
      hair: this.hairColour,
      hairStyle: this.hairStyle,
      outfit: this.outfitColour,
      outfitArms: this.outfitArmsColour,
      clothes: this.clothes,
      eye: this.eyeColour,
      backpack: this.backpackKind,
      backpackColour: this.backpackColour,
      shoes: this.shoeKind,
      shoesColour: this.shoeColour,
      // `''` is the sentinel `characterCreationPreview.ts` already treats as
      // "no hat": `shopItem('')` misses the catalogue `Map` and returns
      // `null`, so the preview simply builds no hat asset — the same path a
      // typo'd id would take, not a special case added for this.
      hatId: this.hatId ?? '',
      hatColour: this.hatColours[this.hatId ?? ''] ?? null,
      petId: this.petId,
      glasses: this.glasses,
      // The creator has no keychain tab — keyrings are collected at the garden
      // stall, never chosen here — so this is "none" (same sentinel
      // `hatId`/`petId` use above) unless she already wears one.
      keychainId: keychain?.id ?? '',
      facePaint: isFacePaintDesign(paint) ? paint : null,
      wheelchair: this.wheelchair,
    };
  }

  /**
   * Her as she looks right now, for a picture of her (`thingIcon.ts`): what
   * this screen has chosen, and — in her wardrobe — the face paint and keyring
   * it does not change, as {@link refreshPreview} shows them.
   */
  private look(): KidLook {
    const state = this.wardrobe ? this.store.get() : null;
    const keychain = state?.inventory.find((item) => item.uid === state.wornKeychainUid);
    const paint = state?.player.facePaint ?? null;
    // No colour pickers here yet: her own pair's colours while the kind is
    // unchanged, else the kind's own — what `changeClothes` will give her.
    const glassesColours =
      state && state.player.glassesKind === this.glasses
        ? { frame: state.player.glassesFrameColour, lens: state.player.glassesLensColour }
        : defaultGlassesColours(this.glasses);
    return {
      skin: this.skinColour,
      hair: this.hairColour,
      hairStyle: this.hairStyle,
      outfit: this.outfitColour,
      outfitArms: this.outfitArmsColour,
      clothes: this.clothes,
      eye: this.eyeColour,
      backpackKind: this.backpackKind,
      backpackColour: this.backpackColour,
      shoeKind: this.shoeKind,
      shoe: this.shoeColour,
      glasses: this.glasses,
      glassesFrame: glassesColours.frame,
      glassesLens: glassesColours.lens,
      facePaint: isFacePaintDesign(paint) ? paint : null,
      hatId: this.hatId ?? '',
      hatColour: this.hatColours[this.hatId ?? ''] ?? null,
      keychainId: keychain?.id ?? '',
    };
  }

  /**
   * Each pictured tab shows what she has on now — her hat, her shoes in their
   * colour, her bag, her clothes, her face — or, with none on, her bare head
   * or her face without glasses; and "No hat" and "None" are her without
   * them. A picture is drawn once per page and kept (`thingIcon.ts`), and a
   * slot is only touched when its picture changes.
   */
  private refreshPictures(): void {
    if (this.pictures.size === 0) return;
    const look = this.look();
    for (const live of this.pictures.values()) {
      const thing = live.picture(look);
      if (!thing) continue;
      const key = thingKey(thing);
      if (key === live.key) continue;
      live.key = key;
      live.slot.replaceChildren(thingIcon(thing, live.fallback));
    }
  }

  /** Turns every row of choices in `panel` into a loop — see `OptionCarousel.ts`. */
  private loopRows(id: TabId, panel: HTMLElement): void {
    for (const old of this.carousels.get(id) ?? []) old.dispose();
    const rows = [...panel.querySelectorAll<HTMLElement>('.charcreate-swatches, .charcreate-styles, .charcreate-grid')];
    this.carousels.set(id, [...rows.map((row) => new OptionCarousel(row)), ...(panel.contains(this.numberPad.row) ? [this.numberPad] : [])]);
  }

  /** The open tab's rows. One not offered just now (a football shirt has no colour to choose) is stepped over. */
  private navRows(): (OptionCarousel | NumberPad)[] {
    return ((this.openTab && this.carousels.get(this.openTab)) || []).filter(({ row }) => !row.closest('[hidden]'));
  }

  /**
   * The arrows, and a pad's stick or d-pad (`DressUpScene.nav`): up and down
   * between the tabs and the open tab's rows, left and right along the line —
   * the next tab, or the next choice, which is put on at once.
   */
  nav(dx: number, dy: number): void {
    const rows = this.navRows();
    if (dy !== 0) this.navLine = Math.max(0, Math.min(rows.length, this.navLine + Math.sign(dy)));
    if (rows[this.navLine - 1] === this.numberPad) this.shown.showBack();
    if (dx !== 0) {
      if (this.navLine === 0) {
        const shown = this.tabOrder.filter((tab) => !tab.button.hidden);
        const at = shown.findIndex((tab) => tab.id === this.openTab);
        const next = shown[(at + Math.sign(dx) + shown.length) % shown.length];
        next?.open();
        // Opening a tab moves the arrows down into its rows; stay on the tabs.
        this.navLine = 0;
      } else {
        rows[this.navLine - 1]?.step(Math.sign(dx));
      }
    }
    // Where the arrows are, outlined (GAME_DESIGN.md's HIGHLIGHT rule, by the
    // focus ring): the open tab, or the choice in the middle of the row.
    const focus =
      this.navLine === 0
        ? this.tabOrder.find((tab) => tab.id === this.openTab)?.button
        : rows[this.navLine - 1]?.centred;
    if (!this.hers) {
      focus?.focus({ preventScroll: true });
      return;
    }
    // The browser's one focus is not hers to take: hers is the drawn outline alone (`Screens`' own mark).
    if (this.navLit !== focus) {
      if (this.navLit) delete this.navLit.dataset.padFocus;
      this.navLit = focus ?? null;
      if (focus) focus.dataset.padFocus = 'true';
    }
  }

  /** Where her arrows are, for a child whose outline is not the browser's focus ({@link WardrobeOwner}). */
  private navLit: HTMLElement | null = null;

  /**
   * How tall this screen stands up from the bottom of the window, in CSS
   * pixels — in the room, the buttons' tray, which the camera frames her above
   * (`ui/DressUpScene.ts`). Its layout height, not its drawn one: the tray
   * slides up as it opens, and the framing should not chase the slide.
   */
  get trayHeight(): number {
    return this.root.offsetHeight;
  }

  /**
   * "All done!", pressed some other way — Escape or a pad's B in her wardrobe
   * (`ui/DressUpScene.ts`), where the park's own input is still listening.
   */
  finish(): void {
    this.complete();
  }

  private complete(): void {
    if (this.closed) return;
    this.closed = true;

    // `null` only when an exclusive hair style is currently selected (see
    // `HAT_EXCLUSIVE_HAIR_STYLES`/`applyHairStyle`) — a real "no hat" answer,
    // not a lookup miss, so it is not defaulted to `HAT_OPTIONS[0]` the way a
    // genuinely-unresolvable id below still is.
    const hat = this.hatId === null ? null : (shopItem(this.hatId) ?? HAT_OPTIONS[0] ?? null);
    if (this.handlers.mode === 'wardrobe') {
      // Her clothes, and nothing that is her — see `ClothesChoice`.
      this.handlers.onComplete({
        outfitColour: this.outfitColour,
        outfitArmsColour: this.outfitArmsColour,
        shirtKind: this.shirtKind,
        footballKit: this.footballKit,
        footballNumber: this.footballNumber,
        bottomKind: this.bottomKind,
        skirtColour: this.skirtColour,
        hatColours: this.hatColours,
        shoeKind: this.shoeKind,
        shoeColour: this.shoeColour,
        glassesKind: this.glasses,
        backpackKind: this.backpackKind,
        backpackColour: this.backpackColour,
        hat,
      });
      this.close();
      return;
    }
    const pet = shopItem(this.petId) ?? PET_OPTIONS[0];
    // Both option lists are built from the live catalogue and always have at
    // least one entry in this game's shop line-up, but a fully-typed fallback
    // keeps this from ever throwing if that ever changed.
    if (pet) {
      const choice: CharacterCreationChoice = {
        name: this.nameInput?.value ?? PLAYER_DEFAULT_NAME,
        skinColour: this.skinColour,
        hairColour: this.hairColour,
        hairStyle: this.hairStyle,
        outfitColour: this.outfitColour,
        outfitArmsColour: this.outfitArmsColour,
        shirtKind: this.shirtKind,
        footballKit: this.footballKit,
        footballNumber: this.footballNumber,
        bottomKind: this.bottomKind,
        skirtColour: this.skirtColour,
        hatColours: this.hatColours,
        eyeColour: this.eyeColour,
        backpackKind: this.backpackKind,
        backpackColour: this.backpackColour,
        shoeKind: this.shoeKind,
        shoeColour: this.shoeColour,
        glassesKind: this.glasses,
        wheelchair: this.wheelchair,
        hat,
        pet,
        ...(this.seat ? { shirtDesigns: this.store.get().player.shirtDesigns, shirtDesign: this.store.get().player.shirtDesign } : {}),
      };
      this.handlers.onComplete(choice);
    }
    this.close();
  }

  /**
   * Fade out (the `.shop-panel` transition, see style.css) then dispose —
   * matches every other overlay's close beat, just with no way back in.
   */
  private close(): void {
    this.root.dataset.open = 'false';
    this.closeTimer = window.setTimeout(() => this.dispose(), 220);
  }
}

/**
 * The exact same defaults this form itself starts on, packaged as a real
 * `CharacterCreationChoice` rather than left implicit in a constructor's
 * field initialisers — what a ride deep link (`deepLinkPaths.ts`'s `RIDE_DEEP_LINKS`)
 * uses to skip this form entirely on a profile with no save yet, so "goes
 * straight into the ride" is true even from a completely empty profile, not
 * only a returning one. Kept here, next to the fields it mirrors, so the two
 * cannot drift without both being visible in the same diff.
 */
export function defaultCharacterChoice(): CharacterCreationChoice {
  const hat = shopItem(DEFAULT_HAT_ID) ?? HAT_OPTIONS[0] ?? null;
  const pet = shopItem(DEFAULT_PET_ID) ?? PET_OPTIONS[0];
  if (!pet) {
    // Same invariant `complete()` above leans on: the shop's live catalogue
    // always has at least one pet. If that ever stopped being true this
    // throws loudly at the one call site that needs it, rather than silently
    // handing `Game` a save with no pet at all.
    throw new Error('Land of Good Places: no pet in the shop catalogue to default to.');
  }
  return {
    name: PLAYER_DEFAULT_NAME,
    skinColour: ART.kidSkin,
    hairColour: PALETTE.hair,
    hairStyle: 'bunches',
    outfitColour: PALETTE.outfit,
    outfitArmsColour: PALETTE.outfit,
    shirtKind: 'plain',
    footballKit: 'redWhite',
    footballNumber: FIRST_NUMBER,
    bottomKind: 'plain',
    skirtColour: PALETTE.flowerViolet,
    hatColours: {},
    eyeColour: ART.kidEye,
    backpackKind: 'satchel',
    backpackColour: PALETTE.backpack,
    shoeKind: 'plain',
    shoeColour: PALETTE.shoe,
    glassesKind: null,
    wheelchair: false,
    hat,
    pet,
  };
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character,
  );
}
