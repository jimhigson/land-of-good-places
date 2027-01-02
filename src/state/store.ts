import { PALETTE } from '../core/palette';
import { PLAYER_DEFAULT_NAME } from '../core/constants';
import { ParkSession, newParkClock, parkSession, readClockInto, viewOfSession } from './parkSession';
import type { SaveFile, SavedGame } from './save';
import type {
  BackpackKind,
  CharacterState,
  CuteCategory,
  CutePlacement,
  FacePaintId,
  FlowerColour,
  GameMode,
  GameState,
  GameTime,
  GlassesColours,
  GlassesFrameColour,
  GlassesKind,
  GlassesLensColour,
  HairStyle,
  InventoryItem,
  InventoryKind,
  PlayerState,
  ShoeKind,
  FootballKit,
  ShirtKind,
  BottomKind,
  PetOutfit,
  HatColours,
  WorldState,
} from './types';
import { defaultGlassesColours, FIRST_NUMBER } from './types';
import { DESIGN_COUNT } from './shirtDrawing';
import type { IconName } from '../core/icons';

/**
 * Every flower colour there is to find, in a fixed display order.
 *
 * Defined in `./types` next to the `FlowerColour` union it produces — see the
 * note at the top of that file — and re-exported here so the rest of the game
 * keeps importing it from the same place it always has.
 */
export { FLOWER_COLOURS } from './types';

/** The true palette colour each flower blooms into. */
export const FLOWER_HEX: Readonly<Record<FlowerColour, number>> = {
  yellow: PALETTE.flowerYellow,
  red: PALETTE.flowerRed,
  blue: PALETTE.flowerBlue,
  violet: PALETTE.flowerViolet,
  pink: PALETTE.blossomPink,
  white: PALETTE.blossomWhite,
};

/** One emoji per colour, for the HUD and the Cute-o-dex. */
export const FLOWER_ICON: Readonly<Record<FlowerColour, IconName>> = {
  yellow: 'flower',
  red: 'flower',
  blue: 'flower',
  violet: 'flower',
  pink: 'flower',
  white: 'flower',
};

function flowerDisplayName(colour: FlowerColour): string {
  return `${colour[0]?.toUpperCase()}${colour.slice(1)} flower`;
}

/**
 * Everything a shop has to say about a thing for the store to file it away.
 *
 * The catalogue (`world/building/shops/catalogue.ts`) owns the prices, the
 * models and the icons; the store only wants the bit it remembers.
 */
export interface PurchaseSpec {
  readonly id: string;
  readonly kind: InventoryKind;
  readonly displayName: string;
  readonly icon: IconName;
  readonly category: CuteCategory;
  readonly shopId: string;
  readonly price: number;
  readonly carryable: boolean;
}

/**
 * What the character creator hands the store once, at the very start of a
 * fresh browser (see `ui/CharacterCreation.ts` and `main.ts`'s `boot()`,
 * which runs it before `new Game(...)` exists at all).
 *
 * `hat` and `pet` are full catalogue entries (`ShopItem` from
 * `world/building/shops/catalogue.ts` satisfies `PurchaseSpec` with fields to
 * spare) rather than bare ids, so the store never has to import the catalogue
 * itself to look them up — the one place that already knows both the
 * catalogue and the store is the UI layer, which is where this is built.
 */
export interface CharacterCreationChoice {
  readonly name: string;
  readonly skinColour: number;
  readonly hairColour: number;
  readonly hairStyle: HairStyle;
  readonly outfitColour: number;
  /** The arms' own colour, for a two-tone shirt. See `PlayerState.outfitArmsColour`. */
  readonly outfitArmsColour: number;
  /** What is printed on her shirt, and what she wears below it. See `PlayerState.shirtKind`. */
  readonly shirtKind: ShirtKind;
  readonly footballKit: FootballKit;
  readonly footballNumber: number;
  readonly bottomKind: BottomKind;
  readonly skirtColour: number;
  readonly hatColours: HatColours;
  readonly eyeColour: number;
  readonly backpackKind: BackpackKind;
  readonly backpackColour: number;
  readonly shoeKind: ShoeKind;
  readonly shoeColour: number;
  /**
   * `null` means "no glasses" — the creator's Glasses tab has its own "None"
   * choice for exactly this, not a lookup miss. Unlike `hat`, this needs no
   * `PurchaseSpec`: glasses are not sold anywhere, so there is nothing for the
   * store to file away beyond the bare kind — see `PlayerState.glassesKind`.
   */
  readonly glassesKind: GlassesKind | null;
  /**
   * Her glasses' frame and lens colours — see `PlayerState.glassesFrameColour`.
   * Optional: a screen with no colour pickers leaves them out, and she keeps
   * the colours she has, or wears a newly chosen kind in its own
   * ({@link resolveGlassesColours}).
   */
  readonly glassesFrameColour?: GlassesFrameColour;
  readonly glassesLensColour?: GlassesLensColour;
  /** Whether she uses a wheelchair. See `PlayerState.wheelchair`. */
  readonly wheelchair: boolean;
  /**
   * The T-shirts she drew while she was being made, and which she has on
   * (`PlayerState.shirtDesigns`): given by a creator that is one of two side
   * by side, whose drawings are kept apart from player one's store until she
   * is made (`ui/CharacterCreation.ts`). Left out, her store's own are kept.
   */
  readonly shirtDesigns?: readonly string[];
  readonly shirtDesign?: number;
  /**
   * `null` means "no hat" — the creator's Hat tab hides itself while an
   * exclusive hair style is selected (a Mohican, once `art/models/hair.ts`
   * lands one; see `ui/CharacterCreation.ts`'s `HAT_EXCLUSIVE_HAIR_STYLES`),
   * and `null` is the real, intentional answer that reaches here rather than
   * a hat being defaulted onto someone who was never offered a choice.
   */
  readonly hat: PurchaseSpec | null;
  readonly pet: PurchaseSpec;
}

/**
 * **What the wardrobe changes: her clothes, and nothing that is her.** Jim,
 * 16 Dec 2026: *"a walk-in-wardrobe in the player's room where they can change
 * their clothes (but not skin colour, pet, etc)"*. The fields of
 * {@link CharacterCreationChoice} that she wears — picked out of it by name, so
 * a field added to the creator is not a clothing field until somebody says so
 * here. Her name, skin, hair, eyes and pet are not in it, so
 * {@link CharacterStore.changeClothes} cannot touch them.
 */
export type ClothesChoice = Pick<
  CharacterCreationChoice,
  'outfitColour' | 'outfitArmsColour' | 'shirtKind' | 'footballKit' | 'footballNumber' | 'bottomKind' | 'skirtColour' | 'hatColours' | 'shoeKind' | 'shoeColour' | 'glassesKind' | 'glassesFrameColour' | 'glassesLensColour' | 'backpackKind' | 'backpackColour' | 'hat'
>;

/**
 * The glasses colours a creator or wardrobe choice means, worked out against
 * what she wears `now`: the ones it names; or, for a choice that names none (a
 * screen with no colour pickers), the colours she already has if the kind is
 * unchanged — so passing through such a screen never repaints a pair she chose
 * — and a newly chosen kind's own ({@link defaultGlassesColours}) otherwise, so
 * star glasses picked there come out gold and heart glasses pink rather than
 * in the last pair's paint.
 */
function resolveGlassesColours(
  choice: Pick<CharacterCreationChoice, 'glassesKind' | 'glassesFrameColour' | 'glassesLensColour'>,
  now: Pick<PlayerState, 'glassesKind' | 'glassesFrameColour' | 'glassesLensColour'>,
): { glassesFrameColour: GlassesFrameColour; glassesLensColour: GlassesLensColour } {
  const fallback: GlassesColours =
    choice.glassesKind === now.glassesKind
      ? { frame: now.glassesFrameColour, lens: now.glassesLensColour }
      : defaultGlassesColours(choice.glassesKind);
  return {
    glassesFrameColour: choice.glassesFrameColour ?? fallback.frame,
    glassesLensColour: choice.glassesLensColour ?? fallback.lens,
  };
}

type Listener = (state: GameState) => void;

/** The one refusal, shared — it carries no data, so it never needs allocating. */
const REFUSED: Acquisition = { outcome: 'refused' };

/**
 * The kinds of thing that walk or float behind you.
 *
 * Everything else — hats, stickers, eggs — waits on her Cute-o-dex shelf (and
 * is where the heads peeking out of her bag come from). Kept here rather than in the parade
 * system so that an inventory entry knows what it is the moment it is bought,
 * and the Cute-o-dex can say "this one can come out with you" without asking
 * anything in `entities/`.
 */
const PARADE_KINDS: ReadonlySet<InventoryKind> = new Set<InventoryKind>(['toy', 'pet', 'balloon']);

/**
 * Whether this kind of thing **follows the player on its own feet** — the one
 * answer to "is this a companion?", asked of the {@link InventoryKind} and
 * nowhere else, exactly as {@link isEdible} and {@link wearableSlot} are.
 *
 * {@link PARADE_KINDS} is the wider question the Cute-o-dex asks ("can this
 * come out with you at all?") and it includes `'balloon'`, which is *held* on
 * a string above the player rather than walked (`entities/HeldBalloon.ts`).
 * This is the narrower one: the set of things that actually walk along behind
 * her, which is what `Parade`'s own `isOut` filters the line down to.
 *
 * **Why it is a function here rather than a filter written out at each call
 * site.** It had two definitions, and they disagreed. `Hotel.ownedCompanions`
 * asked for `kind === 'pet'` while the parade asked for "paradeable, not a
 * balloon" — so RiPika, the starter companion every fresh save is granted by
 * `ui/CharacterCreation.ts`'s `defaultCharacterChoice`, was catalogued as a
 * `'toy'`, walked behind the child all day, and then got **no bed** at the
 * hotel: every bed was built with `uid: null` and the nap sent nothing
 * anywhere. On the actual default save — which is what every real player
 * starts from — the whole feature did nothing at all (Jim, 24 Aug 2026:
 * *"if they follow the character they get a bed"*).
 */
export function walksInParade(kind: InventoryKind): boolean {
  return PARADE_KINDS.has(kind) && kind !== 'balloon';
}

/** The companions she has put away, not walking with her and not in her hands, in the order she got them. */
export function companionsInBackpack(state: GameState): readonly InventoryItem[] {
  return state.inventory.filter((item) => walksInParade(item.kind) && !item.following && item.uid !== state.carriedUid);
}

/**
 * Which bit of the player a thing goes on, or `null` for something that is not
 * worn at all.
 *
 * There are exactly four slots, because there are exactly four `worn*Uid`
 * fields and four systems that draw them: `entities/WornHat.ts` on the head,
 * `entities/WornFlower.ts` in the hair, `entities/WornJetpack.ts` on the back
 * and `entities/WornKeychain.ts` on the backpack. Deriving the slot from
 * {@link InventoryKind} here — rather than in the drawer that happens to be the
 * first caller — is what stops "can I wear this?" from being answered
 * differently by the Cute-o-dex and whatever asks next.
 *
 * A hat is also `carryable`, so both a wear and a carry are defensible answers
 * to choosing one. The Cute-o-dex picks wearing: a child who bought a crown wants
 * it on their head, and a hat still lands in the hands on purchase
 * ({@link CharacterStore.buy}) so nothing became unreachable. A keychain is neither
 * carryable nor paradeable (see `HANDOFF-keychain-shop.md`), so wearing is the
 * only thing choosing one on the shelf can mean (`ui/dexUse.ts`).
 */
export function wearableSlot(
  kind: InventoryKind,
): 'hat' | 'flower' | 'jetpack' | 'keychain' | null {
  if (kind === 'hat') return 'hat';
  if (kind === 'flower') return 'flower';
  if (kind === 'jetpack') return 'jetpack';
  if (kind === 'keychain') return 'keychain';
  return null;
}

/**
 * Whether a thing is eaten on the spot rather than kept.
 *
 * GAME_DESIGN.md, the family's words: *"keeping ice cream in a backpack
 * doesn't really make sense — in this case make an eating sound effect and
 * show a 3d model of the ice cream for a few seconds, add it as eaten to the
 * cute-o-dex and the player doesn't carry it around."*
 *
 * `wearableSlot`'s twin, and here for the same reason: "what sort of thing is
 * this, and where does it go?" is one question with one answer, asked of the
 * {@link InventoryKind} and nowhere else. Before this existed the shop, the
 * spooky house and the inventory would each have had to know that an ice cream
 * is different, and the day a fourth caller forgot, a candy floss would have
 * followed a child around the park forever.
 *
 * Every `treat` is edible — the candy flosses, the ice creams, and the sweet
 * that falls out of the spooky house's mouth. Nothing else is.
 */
export function isEdible(kind: InventoryKind): boolean {
  return kind === 'treat';
}

/**
 * Whether a thing is opened where it is bought rather than kept — an egg.
 *
 * Jim, 20 Dec 2026: *"When getting a surprise egg, the egg doesn't need to be
 * counted in the cute o dex or have a space on the shelf. Just the thing
 * inside the egg."* So an egg is a wrapper, not a possession: it is paid for,
 * it hatches, and what she keeps is what came out of it. No inventory entry,
 * no `collection` line and no shelf space — the Cute-o-dex's own list leaves
 * every such kind out (`DEX_ITEMS` in `world/building/shops/catalogue.ts`).
 *
 * {@link isEdible}'s twin and here for the same reason: one question, asked
 * of the {@link InventoryKind}, answered once — by {@link CharacterStore.buy}, by
 * the load of an older save that still has eggs on the shelf, and by the
 * book's list.
 */
export function opensWhenBought(kind: InventoryKind): boolean {
  return kind === 'egg';
}

/**
 * What became of a thing taken from a shop.
 *
 * {@link CharacterStore.buy} used to answer with `InventoryItem | null`, which had
 * exactly two answers for three outcomes: since food stopped being kept, "you
 * own it now" and "you ate it" are both real successes and only one of them
 * produces an inventory entry. Callers that used to write `if (!bought)
 * return;` would have quietly treated a happily-eaten ice cream as a failed
 * purchase.
 */
export type Acquisition =
  /** The purse said no. Only possible in mayhem mode; nothing happened. */
  | { readonly outcome: 'refused' }
  /** Kept. It is in the inventory now, in the hands / parade / on her shelf. */
  | { readonly outcome: 'kept'; readonly item: InventoryItem }
  /** Eaten on the spot: recorded in the book, never owned. `id` is the catalogue id. */
  | { readonly outcome: 'eaten'; readonly id: string }
  /**
   * Paid for and opened on the spot — an egg ({@link opensWhenBought}). Neither
   * owned nor in the book: the caller hatches it, and what comes out is the
   * thing she keeps. `id` is the catalogue id.
   */
  | { readonly outcome: 'opened'; readonly id: string };

/**
 * Whose park a character is playing in.
 *
 * - `'host'`: her own. The session's clock is her save's clock: loading her
 *   game sets it, and saving her game writes it. Player one, and every store
 *   there was before there could be two.
 * - `'guest'`: somebody else's. Jim, 1 Jan 2027: two children *"play in player
 *   one's park and clock"*. She sees and lives by the host's clock, and her own
 *   park's clock waits untouched in her save for when she next plays alone.
 */
export type ParkRole = 'host' | 'guest';

/**
 * A tiny observable store — the single source of truth for **one character**:
 * her look, her money, her collection and the game mode. {@link gameStore} is
 * player one's; a second child has one of her own.
 *
 * Why not just a module-level object? Because the HUD needs to know when a value
 * changes without polling, and later features (shops, the Cute-o-dex, mayhem
 * mode) all mutate the same handful of fields. One place, one notification.
 *
 * Usage:
 * ```ts
 * gameStore.subscribe((s) => hud.render(s));
 * gameStore.earn(50);
 * ```
 *
 * Mutations go through named actions rather than a generic `set`, so the intent
 * ("spend", "collect") stays readable and mode rules live in one place.
 *
 * ## The clock and the pause are the park's, seen through here
 *
 * `get().world`, `get().paused` and `get().debugOverlay` are what they always
 * were to a reader, and {@link setPaused}, {@link setTimeOfDay} and
 * {@link toggleDebugOverlay} still change them. But they belong to the
 * {@link ParkSession} the store was made in, and every store made in one
 * session shows the same ones: the state's `world` **is** the session's object
 * and the two flags are getters onto it, so `get()` still hands back one live
 * object and allocates nothing. A store made with no session has one of its own,
 * which is all a single character ever needed (`stateFromSave`).
 */
export class CharacterStore {
  /** The park she is in: its clock and its pause. See the class comment. */
  private readonly session: ParkSession;
  /** Whether that park is her own — see {@link ParkRole}. */
  private readonly role: ParkRole;
  /**
   * A guest's own park's clock, as her save last had it (a new park's first
   * morning for somebody made as a guest). Only ever read back out by
   * {@link savedGame}; `null` for a host, whose clock is the session's.
   */
  private homeClock: WorldState | null;
  /**
   * What the session calls when the clock or the pause changes: a change to
   * what this store shows, as it was when they were this store's own fields.
   */
  private readonly sessionChanged = (): void => this.notify();
  private readonly leaveSession: () => void;
  private state: GameState;
  private readonly listeners = new Set<Listener>();
  /** Only ever counts up; it is what makes an inventory `uid` unique. */
  private purchaseCount = 0;
  /** Guards against re-entrant notifications when a listener writes back. */
  private notifyQueued = false;
  /** Monotonic change counter — see the {@link revision} getter. */
  private changes = 0;
  /** Told the id of every new cute thing {@link collect} files — see {@link onCollect}. */
  private readonly collectListeners = new Set<(id: string) => void>();
  /** Told the id of a thing she was given and had already — see {@link onAgain}. */
  private readonly againListeners = new Set<(id: string) => void>();
  /** Above zero while {@link quietly} is filing things that are not a find. */
  private quietDepth = 0;

  constructor(session: ParkSession = new ParkSession(), role: ParkRole = 'host') {
    this.session = session;
    this.role = role;
    this.homeClock = role === 'guest' ? newParkClock() : null;
    this.state = createInitialState(session);
    this.leaveSession = session.watch(this.sessionChanged);
  }

  /**
   * Stops hearing from the session — for a store whose child has gone home
   * while the park plays on. Player one's never does.
   */
  dispose(): void {
    this.leaveSession();
  }

  /** Current state. Treat as read-only; use the actions below to change it. */
  get(): Readonly<GameState> {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  /**
   * **She has just collected something new.** Called with its Cute-o-dex id the
   * first time {@link collect} files one — a purchase, an egg's prize, a flower,
   * a book read, a secret, a keepsake — and never again for one she already has
   * (Jim, 25 Dec 2026: *"if you collect something you already have it just
   * doesn't show anything"*). The Cute-o-dex listens, to fly the thing's picture
   * to its button (Jim, 31 Dec 2026). Not a state change, so not a {@link subscribe}:
   * the state says *what* she has, never *that she just got it*.
   */
  onCollect(listener: (id: string) => void): () => void {
    this.collectListeners.add(listener);
    return () => this.collectListeners.delete(listener);
  }

  /** Something from a shop that is in the book already. */
  onAgain(listener: (id: string) => void): () => void {
    this.againListeners.add(listener);
    return () => this.againListeners.delete(listener);
  }

  /** She chose, at a stall, a thing that she has already. */
  tellAgain(id: string, had = true): void {
    if (had && this.quietDepth === 0) for (const listener of this.againListeners) listener(id);
  }

  /**
   * Runs `fill` without telling {@link onCollect} — for things filed that she
   * did not find: the character creator's starting hat and pet, and a
   * developer deep link stocking the shelf.
   */
  quietly(fill: () => void): void {
    this.quietDepth += 1;
    try {
      fill();
    } finally {
      this.quietDepth -= 1;
    }
  }

  // ------------------------------------------------------------- actions

  setParkName(name: string): void {
    const trimmed = name.trim();
    this.state.parkName = trimmed.length > 0 ? trimmed : 'Land of Good Places';
    this.notify();
  }

  setPlayerName(name: string): void {
    const trimmed = name.trim();
    this.state.player.name = trimmed.length > 0 ? trimmed : PLAYER_DEFAULT_NAME;
    this.notify();
  }

  /**
   * The face-painting stall (additive feature): free, and swappable any time —
   * picking a new design just overwrites the old one, and `null` washes it off.
   */
  setFacePaint(design: FacePaintId): void {
    if (this.state.player.facePaint === design) return;
    this.state.player.facePaint = design;
    this.notify();
  }

  /**
   * Applies the character creator's choices — name, hair, clothes, the
   * starting hat and the starting pet — in one go, the moment "Let's go!" is
   * pressed.
   *
   * Runs before the player has ever been spawned (see the doc comment on
   * {@link CharacterCreationChoice}), so there is no live model to update:
   * `Player`'s own constructor simply reads `player.hairColour` /
   * `player.hairStyle` / `player.outfitColour` off this store when it builds
   * the kid a moment later. The hat and pet are filed exactly like a shop
   * purchase (`buy()`'s own `InventoryItem` + Cute-o-dex bookkeeping) but
   * free, and routed straight to their real placement instead of into the
   * player's hands: the hat goes on the head (`wornHatUid`), the pet joins
   * the parade immediately.
   *
   * `choice.hat` may be `null` — an exclusive hair style (the Hat/Mohican
   * rule, `ui/CharacterCreation.ts`) was selected, so nothing is granted, and
   * whatever was worn is taken off through {@link setWornHat} rather than a
   * bare field write, so the Cute-o-dex's `placement` bookkeeping for it
   * (`refreshPlacement`) stays correct too. Taking it off unconditionally,
   * not "only if it was worn", is free: `setWornHat` already no-ops when
   * nothing is worn. {@link changeClothes} does the same for her wardrobe,
   * where a hat usually is.
   */
  completeCharacterCreation(choice: CharacterCreationChoice): void {
    const trimmedName = choice.name.trim();
    this.state.player.name = trimmedName.length > 0 ? trimmedName : PLAYER_DEFAULT_NAME;
    this.state.player.skinColour = choice.skinColour;
    this.state.player.hairColour = choice.hairColour;
    this.state.player.hairStyle = choice.hairStyle;
    this.state.player.outfitColour = choice.outfitColour;
    this.state.player.outfitArmsColour = choice.outfitArmsColour;
    this.state.player.shirtKind = choice.shirtKind;
    this.state.player.footballKit = choice.footballKit;
    this.state.player.footballNumber = choice.footballNumber;
    this.state.player.bottomKind = choice.bottomKind;
    this.state.player.skirtColour = choice.skirtColour;
    this.state.player.hatColours = choice.hatColours;
    this.state.player.eyeColour = choice.eyeColour;
    this.state.player.backpackKind = choice.backpackKind;
    this.state.player.backpackColour = choice.backpackColour;
    this.state.player.shoeKind = choice.shoeKind;
    this.state.player.shoeColour = choice.shoeColour;
    Object.assign(this.state.player, resolveGlassesColours(choice, this.state.player));
    this.state.player.glassesKind = choice.glassesKind;
    this.state.player.wheelchair = choice.wheelchair;
    if (choice.shirtDesigns) {
      this.state.player.shirtDesigns = choice.shirtDesigns;
      this.state.player.shirtDesign = choice.shirtDesign ?? 0;
    }

    // Quietly (`quietly`): she chose these, she did not find them, so the
    // Cute-o-dex does not call them new.
    this.quietDepth += 1;
    if (choice.hat) {
      const hatItem = this.grantFreeOnce(choice.hat, true);
      // Through `setWornHat`, not a bare `wornHatUid = ...` write: that is what
      // keeps the Cute-o-dex's `placement` bookkeeping (`refreshPlacement`) in
      // step, for the hat coming off as well as the one going on. The bare
      // write was survivable only while changing your look reloaded the page,
      // because the reload laundered the whole store through `hydrate` on the
      // way back in; live, the stale placement simply stays stale.
      this.setWornHat(hatItem.uid);
    } else {
      this.setWornHat(null);
    }
    this.grantFreeOnce(choice.pet, false);
    this.quietDepth -= 1;

    this.notify();
  }

  /**
   * **The wardrobe's "All done!"** — {@link ClothesChoice} and nothing else:
   * what {@link completeCharacterCreation} does to her clothes and her hat,
   * without the name, the body or the pet. The hat is granted once and worn
   * exactly as the creator grants it ({@link grantFreeOnce}, {@link setWornHat}),
   * so a hat tried on in the wardrobe is the same hat in the Cute-o-dex.
   */
  changeClothes(choice: ClothesChoice): void {
    const player = this.state.player;
    player.outfitColour = choice.outfitColour;
    player.outfitArmsColour = choice.outfitArmsColour;
    player.shirtKind = choice.shirtKind;
    player.footballKit = choice.footballKit;
    player.footballNumber = choice.footballNumber;
    player.bottomKind = choice.bottomKind;
    player.skirtColour = choice.skirtColour;
    player.hatColours = choice.hatColours;
    player.shoeKind = choice.shoeKind;
    player.shoeColour = choice.shoeColour;
    Object.assign(player, resolveGlassesColours(choice, player));
    player.glassesKind = choice.glassesKind;
    player.backpackKind = choice.backpackKind;
    player.backpackColour = choice.backpackColour;
    if (choice.hat) this.setWornHat(this.grantFreeOnce(choice.hat, true).uid);
    else this.setWornHat(null);
    this.notify();
  }

  /**
   * {@link grantFree}, but never twice for the same catalogue id.
   *
   * Her wardrobe ({@link changeClothes}) hands her the hat she chose every
   * time she leaves it, so a plain `grantFree` would file a *fresh* hat on
   * every visit — five walks in, five identical hats in her Cute-o-dex. (It
   * was found on the menu's old "Look" pill, which re-ran
   * {@link completeCharacterCreation} and filed a fresh pet each time too.)
   *
   * Matching on `id` rather than `uid` is the point: `uid` is per-*item* and a
   * re-grant mints a new one every time, so it can never match. Reusing the
   * item she already owns also keeps her Cute-o-dex `acquiredAt` honest — the
   * day she first met that pet, not the last time she changed her hair.
   */
  private grantFreeOnce(spec: PurchaseSpec, worn: boolean): InventoryItem {
    const existing = this.state.inventory.find((item) => item.id === spec.id);
    if (!existing) return this.grantFree(spec, worn);
    // Nothing about the one she has changes. A pet is deliberately left
    // alone: it may be on her shelf because she chose to put it away, and
    // reopening the creator is not a reason to overrule that (same courtesy
    // `ensureSomethingToParade` pays it). A hat is put on by the caller.
    return existing;
  }

  /**
   * Puts her in a wheelchair, or out of one. The creator's own choice goes
   * through {@link completeCharacterCreation}; this is for `?wheelchair=1`,
   * the developer's way to see her in one on any deep link (`main.ts`).
   * Her model is built from it, so it must be set before the park is.
   */
  /** `?shirt=` and `?skirt=` (`main.ts`): what she has on, for a link typed by a developer. And the T-shirt she has just drawn. */
  setClothes(clothes: Partial<Pick<PlayerState, 'shirtKind' | 'footballKit' | 'footballNumber' | 'bottomKind' | 'skirtColour' | 'outfitColour' | 'outfitArmsColour'>>): void {
    Object.assign(this.state.player, clothes);
    this.notify();
  }

  /** What she has drawn on her own T-shirts, packed, and which of them she wears. */
  setShirtDesigns(designs: readonly string[], worn: number): void {
    this.state.player.shirtDesigns = designs;
    this.state.player.shirtDesign = worn;
    this.notify();
  }

  setWheelchair(on: boolean): void {
    if (this.state.player.wheelchair === on) return;
    this.state.player.wheelchair = on;
    this.notify();
  }

  /** Puts her in a pair of glasses, in its own colours: for `?glasses=`, as {@link setWheelchair} is for its link. */
  setGlasses(kind: GlassesKind): void {
    Object.assign(this.state.player, resolveGlassesColours({ glassesKind: kind }, this.state.player), { glassesKind: kind });
    this.notify();
  }

  /** Gives her another hairstyle: for `?hair=`, before her model is built. */
  setHairStyle(style: HairStyle): void {
    this.state.player.hairStyle = style;
    this.notify();
  }

  setMode(mode: GameMode): void {
    if (this.state.mode === mode) return;
    this.state.mode = mode;
    this.state.moneyIsFinite = mode === 'mayhem';
    // Coming back to normal mode always restores the player to full beans.
    if (mode === 'normal') this.state.player.health = this.state.player.maxHealth;
    this.notify();
  }

  earn(amount: number): void {
    if (amount <= 0) return;
    this.state.money += amount;
    this.notify();
  }

  /**
   * Attempts a purchase. In normal mode the purse is bottomless, so this always
   * succeeds and money is topped straight back up — Eleri's rule.
   */
  spend(amount: number): boolean {
    if (this.state.mode === 'normal') {
      this.notify();
      return true;
    }
    if (this.state.money < amount) return false;
    this.state.money -= amount;
    this.notify();
    return true;
  }

  /**
   * Buys one thing, and puts it wherever that kind of thing goes.
   *
   * **This is the routing.** Not the shop panel, not the spooky house: one
   * place asks {@link isEdible} and {@link PARADE_KINDS} what sort of thing
   * this is, and everything downstream follows. See {@link Acquisition} for
   * why the answer is a small union rather than `InventoryItem | null`.
   *
   * Food never reaches the inventory at all — it is eaten where it is bought,
   * so there is no entry to put away, nothing to peek out of her bag and
   * nothing to follow her in the parade. All that is left of it is the
   * Cute-o-dex line saying she had one, which is filed the same way a secret
   * is (see `state/secrets.ts`): a deed rather than a possession.
   *
   * Everything else is one entry per purchase rather than a stack count,
   * because the parade needs to put *two* toys behind you if you bought two —
   * the Cute-o-dex keeps the counts, and is updated here as well so the two
   * can never disagree.
   *
   * The newest carryable thing goes straight into the player's hands, which is
   * how a six-year-old finds out the purchase worked.
   */
  buy(spec: PurchaseSpec): Acquisition {
    if (!this.spend(spec.price)) return REFUSED;
    const had = this.state.collection[spec.id]?.discovered === true;

    if (isEdible(spec.kind)) {
      // No inventory entry, no uid, no `purchaseCount` — nothing owns it. The
      // book still files it.
      this.collect(spec.id, spec.displayName, spec.category, 'eaten');
      this.tellAgain(spec.id, had);
      this.notify();
      return { outcome: 'eaten', id: spec.id };
    }

    if (opensWhenBought(spec.kind)) {
      // An egg is only the wrapping: nothing owns it and the book has no line
      // for it. The caller hatches it and buys what was inside.
      this.notify();
      return { outcome: 'opened', id: spec.id };
    }

    this.purchaseCount += 1;
    const item: InventoryItem = {
      uid: `${spec.id}#${this.purchaseCount}`,
      id: spec.id,
      kind: spec.kind,
      displayName: spec.displayName,
      icon: spec.icon,
      category: spec.category,
      shopId: spec.shopId,
      acquiredAt: this.gameTime(),
      carryable: spec.carryable,
      paradeable: PARADE_KINDS.has(spec.kind),
      // Everything comes out of the shop keen to join in. A thing that cannot
      // parade is never following — it waits on her shelf until she uses it.
      following: PARADE_KINDS.has(spec.kind),
    };
    this.state.inventory.push(item);
    // Whatever was in her hands is let go of, and its book entry has to say so
    // — it used to keep reading "In my hands" while the new thing was there.
    const letGo = item.carryable
      ? this.state.inventory.find((owned) => owned.uid === this.state.carriedUid)
      : undefined;
    if (item.carryable) this.state.carriedUid = item.uid;
    // A jet pack goes straight on. Every other wearable lands in the hands and
    // is put on from her Cute-o-dex, which is right for a hat — there are
    // eight of them and choosing is half the fun. There is one jet pack, it is
    // the most exciting thing in the shop, and a six-year-old who has just
    // bought it wants to fly, not to open a menu. Same reasoning as the
    // character creator's starting hat going straight onto the head.
    if (wearableSlot(item.kind) === 'jetpack') this.state.wornJetpackUid = item.uid;
    // Placement is what the parade reads; the newest carryable thing goes into
    // the hands, a toy or a pet falls in behind you, and the rest wait on her shelf.
    this.collect(
      item.id,
      item.displayName,
      item.category,
      item.uid === this.state.wornJetpackUid
        ? 'worn'
        : item.carryable
          ? 'carried'
          : item.paradeable
            ? 'parade'
            : 'shelf',
    );
    if (letGo && letGo.id !== item.id) this.refreshPlacement(letGo.id);
    this.tellAgain(item.id, had);
    this.notify();
    return { outcome: 'kept', item };
  }

  /**
   * Files one catalogue item as owned, for free, without touching the purse
   * or the player's hands — `buy()`'s sibling for the one other place a thing
   * can enter the inventory: the character creator's starting hat and pet.
   *
   * `worn` picks the placement directly rather than deriving it the way
   * `buy()` does, because the two callers want opposite answers for an
   * otherwise-identical `PurchaseSpec` shape: the hat (not paradeable at all)
   * still needs to read as "in use" rather than "on her shelf", and the pet
   * (paradeable) needs to start following so it falls in behind the player on
   * the very first frame instead of waiting on the shelf until brought out.
   */
  private grantFree(spec: PurchaseSpec, worn: boolean): InventoryItem {
    this.purchaseCount += 1;
    const paradeable = PARADE_KINDS.has(spec.kind);
    const item: InventoryItem = {
      uid: `${spec.id}#${this.purchaseCount}`,
      id: spec.id,
      kind: spec.kind,
      displayName: spec.displayName,
      icon: spec.icon,
      category: spec.category,
      shopId: spec.shopId,
      acquiredAt: this.gameTime(),
      carryable: spec.carryable,
      paradeable,
      following: paradeable && !worn,
    };
    this.state.inventory.push(item);
    this.collect(item.id, item.displayName, item.category, worn ? 'worn' : paradeable ? 'parade' : 'shelf');
    return item;
  }

  /**
   * Makes sure at least one cute thing is out and able to join in.
   *
   * Exists for the **ride deep links** and nothing else. `/ferris` boards the
   * ferris wheel on the very first frame, and the gondola seats whatever is
   * following her at the moment it is built — so a profile that has never
   * met the shop, or one whose owner put the pet back on her shelf, arrives
   * in an empty car. That is a poor way to look at a ride
   * whose whole second half is "your parade rides with you", and it is
   * precisely the case a developer typing the URL is trying to look at.
   *
   * Deliberately a no-op when anything is already out: it must never override
   * a child who chose to put her pets away, which is why it is not simply "grant a
   * pet". Returns true only if it actually added one.
   */
  ensureSomethingToParade(spec: PurchaseSpec): boolean {
    if (this.state.inventory.some((item) => item.following)) return false;
    // A ride deep link's stand-in, not a find: no Cute-o-dex reveal.
    this.quietly(() => this.grantFree(spec, false));
    this.notify();
    return true;
  }

  /**
   * **She asked a pet to be hers, and it said yes** (`world/petInvite/`): every
   * pet joins her through here, wherever they met. It costs nothing unless a
   * shop has a price on it and she is playing with money; `null` only when she
   * cannot pay.
   *
   * It is hers from the press, before the scene of being asked has played, so a
   * page closed halfway has it in her line when she comes back. Until the scene
   * is done it is {@link arriving}: nobody draws a second one of it.
   *
   * She keeps every one that joins her, and there is no cap (Jim, 30 August
   * 2026: *"Yes you can have multiple pets. Currently there is no limit."*).
   */
  invitePet(spec: PurchaseSpec, price = 0): InventoryItem | null {
    if (price > 0 && !this.spend(price)) return null;
    const item = this.grantFree(spec, false);
    this.arrivingUid = item.uid;
    this.notify();
    return item;
  }

  /** The pet that is hers but still in the scene of being asked, by uid. Never saved. */
  get arriving(): string | null {
    return this.arrivingUid;
  }

  /** The scene is over: it may walk with her like the rest. */
  petArrived(): void {
    if (this.arrivingUid === null) return;
    this.arrivingUid = null;
    this.notify();
  }

  private arrivingUid: string | null = null;

  /**
   * A pet given to her with no scene, and never twice for the same kind: the
   * pairing {@link grantFreeOnce} is to `grantFree`. For the links and checks
   * that want companions out on a fresh profile (`/slide-with-pets`), which run
   * again over a save that already has them.
   */
  givePetOnce(spec: PurchaseSpec): InventoryItem {
    const item = this.grantFreeOnce(spec, false);
    this.notify();
    return item;
  }

  /**
   * She was **given** something to keep — the library card the owl hands her
   * (#718, `world/library/libraryCard.ts`) — and it is hers, once.
   *
   * {@link givePetOnce}'s sibling, and the same two lines: a keepsake is
   * not a purchase, so it must not touch the purse through `buy()`, and
   * `grantFree` is private, so this is the public door for it. Idempotent by
   * catalogue id through {@link grantFreeOnce}: pressing the owl's chip a
   * second time, or a save that already holds the card, hands back the card
   * she already owns — one card, never two — and its `acquiredAt` stays the
   * day she first got it.
   *
   * Filed exactly as `grantFree` files anything that is neither worn nor
   * paradeable: on her shelf, with its `collection` entry beside it (the
   * Cute-o-dex's Keepsakes shelf). The `card` kind is never worn, eaten or paraded (`INVENTORY_KINDS`).
   */
  grantKeepsakeOnce(spec: PurchaseSpec): InventoryItem {
    const item = this.grantFreeOnce(spec, false);
    this.notify();
    return item;
  }

  /**
   * Picks a free flower straight out of the meadow — no shop, no price.
   *
   * Unlike `buy()` it never touches the purse and it is never carryable or
   * paradeable: a picked flower's only home is the hair (`WornFlower`), which
   * is why it goes straight to `wornFlowerUid` — "wear immediately by
   * default, most recently picked wins" is the whole of the wearing rule.
   */
  collectFlower(colour: FlowerColour): InventoryItem {
    this.purchaseCount += 1;
    const id = `flower.${colour}`;
    const displayName = flowerDisplayName(colour);
    const item: InventoryItem = {
      uid: `${id}#${this.purchaseCount}`,
      id,
      kind: 'flower',
      displayName,
      icon: FLOWER_ICON[colour],
      category: 'flower',
      shopId: 'meadow',
      acquiredAt: this.gameTime(),
      carryable: false,
      paradeable: false,
      following: false,
      flowerColour: colour,
    };
    this.state.inventory.push(item);
    this.collect(id, displayName, 'flower', 'worn');
    this.state.wornFlowerUid = item.uid;
    this.notify();
    return item;
  }

  /**
   * Wears a picked flower in the hair, or takes it off with `null`.
   *
   * Called from the flower's space on the Cute-o-dex shelf; picking
   * a flower already wears it, via `collectFlower`.
   */
  setWornFlower(uid: string | null): void {
    if (uid !== null && !this.state.inventory.some((item) => item.uid === uid && item.kind === 'flower')) {
      return;
    }
    if (this.state.wornFlowerUid === uid) return;
    const previous = this.state.inventory.find((item) => item.uid === this.state.wornFlowerUid);
    this.state.wornFlowerUid = uid;
    if (previous) this.refreshPlacement(previous.id);
    const next = this.state.inventory.find((item) => item.uid === uid);
    if (next) this.refreshPlacement(next.id);
    this.notify();
  }

  /**
   * Puts an owned hat on the player's head, or takes it off with `null`.
   *
   * `setWornFlower`'s twin, and deliberately shaped the same way: the wearing
   * systems are store subscribers (`entities/WornHat.ts`), so this one field is
   * the whole of "what am I wearing?" and nothing has to be told twice. Only
   * one hat at a time — asking for a second simply replaces the first, which is
   * what a child expects from a head.
   *
   * A hat in the hands moves to the head rather than being in both places: the
   * same model would otherwise be drawn twice, once at `holdAnchor` and once at
   * `hatAnchor`.
   */
  setWornHat(uid: string | null): void {
    if (uid !== null && !this.state.inventory.some((item) => item.uid === uid && item.kind === 'hat')) {
      return;
    }
    if (this.state.wornHatUid === uid) return;
    const previous = this.state.inventory.find((item) => item.uid === this.state.wornHatUid);
    this.state.wornHatUid = uid;

    const next = this.state.inventory.find((item) => item.uid === uid);
    if (uid !== null && this.state.carriedUid === uid) this.state.carriedUid = null;

    if (previous) this.refreshPlacement(previous.id);
    if (next) this.refreshPlacement(next.id);
    this.notify();
  }

  /**
   * Straps an owned jet pack to the player's back, or takes it off with `null`.
   *
   * {@link setWornHat}'s twin, shaped identically on purpose: one field, one
   * store subscriber drawing it (`entities/WornJetpack.ts`), nothing told
   * twice. Taking it off mid-flight is safe — `entities/Player.ts` watches the
   * same field and lands her rather than leaving her hanging in the sky.
   */
  setWornJetpack(uid: string | null): void {
    if (uid !== null && !this.state.inventory.some((item) => item.uid === uid && item.kind === 'jetpack')) {
      return;
    }
    if (this.state.wornJetpackUid === uid) return;
    const previous = this.state.inventory.find((item) => item.uid === this.state.wornJetpackUid);
    this.state.wornJetpackUid = uid;

    const next = this.state.inventory.find((item) => item.uid === uid);
    if (uid !== null && this.state.carriedUid === uid) this.state.carriedUid = null;

    if (previous) this.refreshPlacement(previous.id);
    if (next) this.refreshPlacement(next.id);
    this.notify();
  }

  /**
   * Puts an owned keychain on the player's backpack, or takes it off with
   * `null`. {@link setWornJetpack}'s twin, minus the carry hand-off: a keychain
   * is never carryable (`HANDOFF-keychain-shop.md`), so there is no hand for it
   * to leave.
   */
  setWornKeychain(uid: string | null): void {
    if (
      uid !== null &&
      !this.state.inventory.some((item) => item.uid === uid && item.kind === 'keychain')
    ) {
      return;
    }
    if (this.state.wornKeychainUid === uid) return;
    const previous = this.state.inventory.find((item) => item.uid === this.state.wornKeychainUid);
    this.state.wornKeychainUid = uid;
    const next = this.state.inventory.find((item) => item.uid === uid);

    if (previous) this.refreshPlacement(previous.id);
    if (next) this.refreshPlacement(next.id);
    this.notify();
  }

  /** Puts one owned thing in the player's hands, or empties them with `null`. */
  setCarried(uid: string | null): void {
    if (uid !== null && !this.state.inventory.some((item) => item.uid === uid)) return;
    if (this.state.carriedUid === uid) return;
    const previous = this.state.inventory.find((item) => item.uid === this.state.carriedUid);
    this.state.carriedUid = uid;
    // Picking a thing up takes it out of the parade, and putting it down hands
    // it back — both are just a placement refresh on the ids either side.
    if (previous) this.refreshPlacement(previous.id);
    const next = this.state.inventory.find((item) => item.uid === uid);
    if (next) this.refreshPlacement(next.id);
    this.notify();
  }

  /**
   * Brings one owned thing out to follow her, or puts it back on her shelf.
   *
   * This is what tapping a member of the parade does. Only paradeable things
   * can follow — asking for a candy floss to walk behind you is quietly ignored
   * rather than treated as an error, because the only caller that could ask is
   * a mis-click.
   */
  setFollowing(uid: string, following: boolean): void {
    const item = this.state.inventory.find((entry) => entry.uid === uid);
    if (!item) return;
    if (following && !item.paradeable) return;
    if (item.following === following) return;
    item.following = following;
    // Coming out to follow her also means letting go of it — a thing cannot be
    // in your hands and walking behind you at the same time.
    if (following && this.state.carriedUid === uid) this.state.carriedUid = null;
    this.refreshPlacement(item.id);
    this.notify();
  }

  /**
   * **A pet has chosen what to wear** at the pets' wardrobe in the suite, or
   * `null` to take it all off. Per purchase: the uid is this one pet, and a
   * second bunny keeps its own. Only a `pet` dresses; anything else is a no-op,
   * so a stale uid cannot put a jacket on a lollipop.
   */
  setPetOutfit(uid: string, outfit: PetOutfit | null): void {
    const item = this.state.inventory.find((entry) => entry.uid === uid);
    if (!item || item.kind !== 'pet') return;
    const next = outfit && Object.keys(outfit).length > 0 ? { ...outfit } : null;
    if (JSON.stringify(item.outfit ?? null) === JSON.stringify(next)) return;
    if (next) item.outfit = next;
    else delete item.outfit;
    this.notify();
  }

  /**
   * {@link setFollowing} for *every* copy of a catalogue id.
   *
   * The Cute-o-dex is a book of kinds, not of individual purchases: a child who
   * has three bunnies chose one bunny on the shelf, and expects all three to do
   * the same thing.
   */
  setFollowingById(id: string, following: boolean): void {
    let changed = false;
    for (const item of this.state.inventory) {
      if (item.id !== id) continue;
      if (following && !item.paradeable) continue;
      if (item.following === following) continue;
      item.following = following;
      if (following && this.state.carriedUid === item.uid) this.state.carriedUid = null;
      changed = true;
    }
    if (!changed) return;
    this.refreshPlacement(id);
    this.notify();
  }

  /** True when at least one copy of this catalogue id is out with her. */
  isOut(id: string): boolean {
    return this.state.inventory.some((item) => item.id === id && item.following);
  }

  /** The park clock, as a value an inventory entry can keep. */
  gameTime(): GameTime {
    return { day: this.state.world.dayCount, timeOfDay: this.state.world.timeOfDay };
  }

  /** Records a cute thing in the Cute-o-dex, creating the entry if it is new. */
  collect(
    id: string,
    name: string,
    category: CuteCategory,
    placement: CutePlacement = 'parade',
  ): void {
    const existing = this.state.collection[id];
    const isNew = existing?.discovered !== true;
    if (existing) {
      existing.count += 1;
      existing.discovered = true;
    } else {
      this.state.collection[id] = {
        id,
        name,
        category,
        count: 1,
        placement,
        discovered: true,
      };
    }
    // Told before the notify, so a subscriber redrawing on it already knows
    // it is on its way to the book (which counts it once it is there).
    if (isNew && this.quietDepth === 0) {
      this.state.collection[id]!.fresh = true;
      for (const listener of this.collectListeners) listener(id);
    }
    this.notify();
  }

  /** She has seen these in the Cute-o-dex: they are not new any more. */
  seenInBook(ids: Iterable<string>): void {
    for (const id of ids) delete this.state.collection[id]?.fresh;
    this.notify();
  }

  // The three below are the park's, not hers ({@link ParkSession}): they are
  // here because this is where everything has always asked for them. Each
  // store in the session hears of the change, this one included.

  setTimeOfDay(timeOfDay: number, dayCount: number, lightsOn: boolean): void {
    this.session.setTimeOfDay(timeOfDay, dayCount, lightsOn);
  }

  setPaused(paused: boolean): void {
    this.session.setPaused(paused);
  }

  toggleDebugOverlay(): void {
    this.session.toggleDebugOverlay();
  }

  /** The splash-point record, kept here so it survives a save — see `setSplashPoints`. */
  setSplashPoints(points: number, best: number): void {
    if (this.state.splashPoints === points && this.state.bestSplashPoints === best) return;
    this.state.splashPoints = points;
    this.state.bestSplashPoints = Math.max(best, this.state.bestSplashPoints);
    this.notify();
  }

  // --------------------------------------------------------------- saving

  /**
   * Counts every change anything has made, so the autosave can tell "nothing
   * happened in the last five seconds" from "she has been shopping".
   *
   * Bumped synchronously in {@link notify}, ahead of its microtask coalescing:
   * a save that fires between the mutation and the notification must still see
   * the mutation.
   */
  get revision(): number {
    return this.changes;
  }

  /** The uid counter, for the save file — see `SaveFile.purchases`. */
  get purchases(): number {
    return this.purchaseCount;
  }

  /**
   * The part of the state worth writing to disk, as a **small literal that
   * points at the live sub-objects** rather than a copy of them.
   *
   * That is deliberate and it is the whole trick that keeps the five-second
   * autosave cheap: `JSON.stringify` walks `player`, `world`, `collection` and
   * `inventory` in place, so a save allocates one small object and one string
   * instead of cloning the object graph every tick. ARCHITECTURE-REVIEW keeps
   * an allocation-suspect list; this stays off it.
   *
   * The returned object must therefore be serialised immediately and never
   * stashed — it aliases live state.
   *
   * `world` is the clock of **her own park**: the session's for a host, and
   * for a guest the one her save came in with ({@link ParkRole}). So a child's
   * file has the same fields whoever's park she wrote it in, and an afternoon
   * at her sister's does not move her own park's day on.
   */
  savedGame(): SavedGame {
    const s = this.state;
    return {
      parkName: s.parkName,
      mode: s.mode,
      money: s.money,
      splashPoints: s.splashPoints,
      bestSplashPoints: s.bestSplashPoints,
      player: s.player,
      world: this.homeClock ?? s.world,
      collection: s.collection,
      inventory: s.inventory,
      carriedUid: s.carriedUid,
      wornFlowerUid: s.wornFlowerUid,
      wornHatUid: s.wornHatUid,
      wornJetpackUid: s.wornJetpackUid,
      wornKeychainUid: s.wornKeychainUid,
    };
  }

  /**
   * Restores a save over a fresh initial state.
   *
   * Overlaying rather than replacing is what makes "adding a field is never
   * fatal" true: `state/save.ts` leaves anything it could not read *absent*,
   * and an absent field simply keeps the value `createInitialState` gave it.
   * Nothing here has to know a second set of defaults.
   *
   * Must run **before `new Game(...)`**, exactly like character creation:
   * `Player`'s constructor reads `player.hairStyle` the moment it builds the
   * kid, and a hair style change swaps meshes rather than a colour, so there
   * is no path that rebuilds a live character model.
   */
  hydrate(file: SaveFile): void {
    const next = createInitialState(this.session);
    const g = file.game;

    if (g.parkName !== undefined) next.parkName = g.parkName;
    if (g.mode !== undefined) next.mode = g.mode;
    if (g.money !== undefined) next.money = g.money;
    if (g.splashPoints !== undefined) next.splashPoints = g.splashPoints;
    if (g.bestSplashPoints !== undefined) next.bestSplashPoints = g.bestSplashPoints;

    const p = g.player;
    if (p) {
      if (p.name !== undefined) next.player.name = p.name;
      if (p.kind !== undefined) next.player.kind = p.kind;
      if (p.skinColour !== undefined) next.player.skinColour = p.skinColour;
      if (p.hairColour !== undefined) next.player.hairColour = p.hairColour;
      if (p.hairStyle !== undefined) next.player.hairStyle = p.hairStyle;
      if (p.outfitColour !== undefined) next.player.outfitColour = p.outfitColour;
      // Every save written before this field existed has no opinion on the
      // arms at all — it was always the same one outfit colour throughout.
      // Falling back to the (just-resolved) body colour rather than to
      // `createInitialState`'s own default reproduces that: a save with a
      // Mint jumper still wears Mint arms, not whatever colour a brand-new
      // character starts in.
      next.player.outfitArmsColour = p.outfitArmsColour ?? next.player.outfitColour;
      if (p.shirtKind !== undefined) next.player.shirtKind = p.shirtKind;
      if (p.footballKit !== undefined) next.player.footballKit = p.footballKit;
      if (p.footballNumber !== undefined) next.player.footballNumber = p.footballNumber;
      if (p.bottomKind !== undefined) next.player.bottomKind = p.bottomKind;
      if (p.skirtColour !== undefined) next.player.skirtColour = p.skirtColour;
      if (p.hatColours !== undefined) next.player.hatColours = p.hatColours;
      if (p.shirtDesigns !== undefined) next.player.shirtDesigns = p.shirtDesigns;
      if (p.shirtDesign !== undefined) next.player.shirtDesign = p.shirtDesign;
      if (p.eyeColour !== undefined) next.player.eyeColour = p.eyeColour;
      if (p.backpackKind !== undefined) next.player.backpackKind = p.backpackKind;
      if (p.backpackColour !== undefined) next.player.backpackColour = p.backpackColour;
      if (p.shoeKind !== undefined) next.player.shoeKind = p.shoeKind;
      if (p.shoeColour !== undefined) next.player.shoeColour = p.shoeColour;
      if (p.glassesKind !== undefined) next.player.glassesKind = p.glassesKind;
      // A save from before the glasses could be recoloured has no opinion on
      // either colour: her kind's own (the colours it shipped in) keeps an old
      // pair looking exactly as it did, rather than repainting it in whatever
      // a brand-new character starts with.
      const glassesDefaults = defaultGlassesColours(next.player.glassesKind);
      next.player.glassesFrameColour = p.glassesFrameColour ?? glassesDefaults.frame;
      next.player.glassesLensColour = p.glassesLensColour ?? glassesDefaults.lens;
      if (p.wheelchair !== undefined) next.player.wheelchair = p.wheelchair;
      if (p.maxHealth !== undefined) next.player.maxHealth = Math.max(1, p.maxHealth);
      if (p.health !== undefined) next.player.health = p.health;
      if (p.facePaint !== undefined) next.player.facePaint = p.facePaint;
    }

    // The clock in a save is the clock of the park it was played in. A host's
    // becomes the session's, which starts again with it: running, and with the
    // overlay off, as a loaded game always has. A guest's is put by for her own
    // park ({@link homeClock}); the park she is visiting keeps its own time.
    if (this.homeClock) readClockInto(this.homeClock, g.world);
    else this.session.restore(g.world);

    if (g.collection) next.collection = g.collection;
    if (g.inventory) next.inventory = g.inventory;
    if (g.carriedUid !== undefined) next.carriedUid = g.carriedUid;
    if (g.wornFlowerUid !== undefined) next.wornFlowerUid = g.wornFlowerUid;
    if (g.wornHatUid !== undefined) next.wornHatUid = g.wornHatUid;
    if (g.wornJetpackUid !== undefined) next.wornJetpackUid = g.wornJetpackUid;
    if (g.wornKeychainUid !== undefined) next.wornKeychainUid = g.wornKeychainUid;

    // Derived rather than saved, so it can never contradict the mode.
    next.moneyIsFinite = next.mode === 'mayhem';
    if (next.mode === 'normal') next.player.health = next.player.maxHealth;
    else next.player.health = Math.min(Math.max(0, next.player.health), next.player.maxHealth);

    this.state = next;
    this.purchaseCount = Math.max(0, Math.floor(file.purchases));

    // Food used to be kept. A save written before that changed still has ice
    // creams and candy flosses sitting in the inventory, and leaving them there
    // would mean the rule only applied to children who started today — the one
    // player who matters most has a save going back weeks. They are eaten now:
    // the book keeps every one of them, the bag lets them go. Runs before the
    // `owns` checks below, so a treat that was in her hands is let go of too.
    if (next.inventory.some((item) => isEdible(item.kind))) {
      for (const item of next.inventory) {
        if (!isEdible(item.kind)) continue;
        const entry = next.collection[item.id];
        if (entry) entry.placement = 'eaten';
      }
      next.inventory = next.inventory.filter((item) => !isEdible(item.kind));
    }

    // "Chips with Ketchup" was a thing of its own until 28 Dec 2026, when she
    // came to put the sauce on herself: whoever had it has had Chips.
    const { 'chips.ketchup': withKetchup, ...others } = next.collection;
    if (withKetchup) next.collection = { ...others, 'chips.plain': { ...withKetchup, id: 'chips.plain', name: 'Chips', count: withKetchup.count + (others['chips.plain']?.count ?? 0) } };

    // Eggs used to be kept too (until 20 Dec 2026), each on her shelf beside
    // what hatched out of it. The hatchling is already its own entry, so the
    // shell is simply let go of — from the bag and from the book alike, or the
    // "everything she owns is filed" pass below would put it straight back.
    // Same place in the order as the food, for the same reason.
    const eggIds = new Set(next.inventory.filter((item) => opensWhenBought(item.kind)).map((item) => item.id));
    if (eggIds.size > 0) {
      next.inventory = next.inventory.filter((item) => !opensWhenBought(item.kind));
      // A copy, so the save file this was read from is left as it was.
      next.collection = { ...next.collection };
      for (const id of eggIds) delete next.collection[id];
    }

    // A uid that names nothing owned is worse than nothing: `WornHat` and
    // `CarriedItem` would look it up every frame and quietly draw air. Same
    // slot rules as `setWornHat` / `setWornFlower`, applied once on the way in.
    const owns = (uid: string | null, kind?: InventoryKind): boolean =>
      uid !== null && next.inventory.some((item) => item.uid === uid && (!kind || item.kind === kind));
    if (!owns(next.carriedUid)) next.carriedUid = null;
    if (!owns(next.wornHatUid, 'hat')) next.wornHatUid = null;
    if (!owns(next.wornFlowerUid, 'flower')) next.wornFlowerUid = null;
    if (!owns(next.wornJetpackUid, 'jetpack')) next.wornJetpackUid = null;
    if (!owns(next.wornKeychainUid, 'keychain')) next.wornKeychainUid = null;

    // **Everything she owns is in her Cute-o-dex**, because that is where her
    // things are used now (Jim, 16 Dec 2026: no separate "in the backpack").
    // An owned thing with no book entry — one the save's tolerance dropped
    // (`readCollection` drops a category it does not know), or one an older
    // build never filed — would be hers and nowhere to be seen. So it is filed
    // here, on the way in, and nothing she owns is lost with the backpack.
    for (const item of next.inventory) {
      const entry = next.collection[item.id];
      if (entry) {
        entry.discovered = true;
        continue;
      }
      next.collection[item.id] = {
        id: item.id,
        name: item.displayName,
        category: item.category,
        count: next.inventory.filter((owned) => owned.id === item.id).length,
        placement: 'shelf',
        discovered: true,
      };
    }

    // The Cute-o-dex's `placement` is derived from what is owned, so a save
    // written mid-change can never leave the book disagreeing with what she has.
    for (const id of Object.keys(next.collection)) this.refreshPlacement(id);

    this.notify();
    // A host has also just moved the park's clock, which is news to a guest's
    // store as well. Not to this one a second time: a load is one change.
    if (this.role === 'host') this.session.tell(this.sessionChanged);
  }

  // ------------------------------------------------------------ internal

  /**
   * Re-derives a Cute-o-dex entry's placement from the copies actually owned.
   *
   * `CuteThing.placement` is one word about a whole kind, so it takes the most
   * interesting answer: in your hands beats being worn, which beats walking
   * behind you, which beats waiting on the shelf.
   */
  private refreshPlacement(id: string): void {
    const entry = this.state.collection[id];
    if (!entry) return;
    const copies = this.state.inventory.filter((item) => item.id === id);
    // An eaten thing owns no copies to derive anything from, and "she has none
    // of these" is not the same fact as "she never had one" — deriving here
    // would file every ice cream she has ever finished under `shelf`.
    if (copies.length === 0 && entry.placement === 'eaten') return;
    const isWorn = (item: InventoryItem): boolean =>
      item.uid === this.state.wornHatUid ||
      item.uid === this.state.wornFlowerUid ||
      item.uid === this.state.wornJetpackUid ||
      item.uid === this.state.wornKeychainUid;
    if (copies.some((item) => item.uid === this.state.carriedUid)) entry.placement = 'carried';
    else if (copies.some(isWorn)) entry.placement = 'worn';
    else if (copies.some((item) => item.following)) entry.placement = 'parade';
    else entry.placement = 'shelf';
  }

  private notify(): void {
    // Ahead of the coalescing guard on purpose: the autosave asks "has
    // anything changed?", and every change must count even when three of them
    // share one listener callback.
    this.changes += 1;
    if (this.notifyQueued) return;
    this.notifyQueued = true;
    // Coalesce to a microtask so a burst of actions produces one UI update.
    queueMicrotask(() => {
      this.notifyQueued = false;
      for (const listener of this.listeners) listener(this.state);
    });
  }
}

/**
 * A new character, in `session`'s park. The three things that are the park's
 * are not copied in: the state is given a view of the session
 * ({@link viewOfSession}), for as long as either lasts.
 */
function createInitialState(session: ParkSession): GameState {
  const character: CharacterState = {
    parkName: 'Land of Good Places',
    mode: 'normal',
    money: 500,
    moneyIsFinite: false,
    splashPoints: 0,
    bestSplashPoints: 0,
    player: {
      name: PLAYER_DEFAULT_NAME,
      kind: 'kid',
      skinColour: PALETTE.skin,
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
      shirtDesigns: Array.from({ length: DESIGN_COUNT }, () => ''),
      shirtDesign: 0,
      eyeColour: PALETTE.iris,
      backpackKind: 'satchel',
      backpackColour: PALETTE.backpack,
      shoeKind: 'plain',
      shoeColour: PALETTE.shoe,
      glassesKind: null,
      glassesFrameColour: defaultGlassesColours(null).frame,
      glassesLensColour: defaultGlassesColours(null).lens,
      wheelchair: false,
      health: 5,
      maxHealth: 5,
      facePaint: null,
    },
    collection: {},
    inventory: [],
    carriedUid: null,
    wornFlowerUid: null,
    wornHatUid: null,
    wornJetpackUid: null,
    wornKeychainUid: null,
  };
  return viewOfSession(character, session);
}

/**
 * **Player one's store**, in this page's park ({@link parkSession}), which is
 * hers: the only store there is with one player, and what every call site
 * written before there could be two means by "the store". Import this unless
 * the thing you are writing is one child's of two, in which case it is handed
 * the store of the child it is for (`PlayerProfile`, `./profile`).
 */
export const gameStore = new CharacterStore(parkSession);

/**
 * **What a save would hydrate into, without hydrating anything** — for the
 * save-slot picker, which shows five games before any of them is played and
 * must leave `gameStore` untouched, since the one it opens may be a brand-new
 * character. Read through {@link CharacterStore.hydrate} itself, on a store of its
 * own, so a slot's card shows exactly the game that tapping it loads — one
 * reading of a save, not a second one beside it. The file is copied first,
 * because hydrating adopts (and tidies) the save's own objects.
 */
export function stateFromSave(file: SaveFile): Readonly<GameState> {
  const peek = new CharacterStore();
  peek.hydrate(structuredClone(file));
  return peek.get();
}
