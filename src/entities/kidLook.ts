import { createKid, type KidClothes, type KidHandle } from '../art/models/kid';
import { isFootball } from '../art/models/shirts';
import type { FacePaintDesign } from '../art/style/faces';
import type { BackpackKind, GameState, GlassesFrameColour, GlassesKind, GlassesLensColour, HairStyle, PlayerState, ShoeKind } from '../state';
import { dressKid, isFacePaintDesign } from './kidDressing';

/**
 * **How she looks** — the player in the store, reduced to what the kid model
 * needs, down to what she is wearing today: face paint, hat, glasses and the
 * keyring on her bag (`entities/kidDressing.ts`).
 *
 * One owner for every still picture of her: the library's picture books draw
 * the girl reading with it (`world/library/reader/pagePictures.ts`, where it
 * was born as `ReaderLook`), and the save-slot picker draws each slot's
 * character with it (`ui/thingIcon.ts`'s `kid` picture).
 */
export interface KidLook {
  readonly skin: number;
  readonly hair: number;
  readonly hairStyle: HairStyle;
  readonly outfit: number;
  readonly outfitArms: number;
  /** What is printed on her shirt, with her name if that is, and her skirt. */
  readonly clothes: KidClothes;
  readonly eye: number;
  readonly backpackKind: BackpackKind;
  readonly backpackColour: number;
  readonly shoeKind: ShoeKind;
  readonly shoe: number;
  readonly glasses: GlassesKind | null;
  /** Her glasses' frame colour — kept, like the save keeps it, while she wears none. */
  readonly glassesFrame: GlassesFrameColour;
  /** Her lenses' tint. */
  readonly glassesLens: GlassesLensColour;
  readonly facePaint: FacePaintDesign | null;
  /** The worn hat's catalogue id, or `''`. */
  readonly hatId: string;
  /** The colour she chose for it, or `null` for its own. */
  readonly hatColour: number | null;
  /** The worn keyring's catalogue id, or `''`. */
  readonly keychainId: string;
}

/** A stable string for a look, so a cached picture of her is redrawn when she changes. */
export function kidLookKey(look: KidLook): string {
  return [
    look.skin,
    look.hair,
    look.hairStyle,
    look.outfit,
    look.outfitArms,
    clothesKey(look.clothes),
    look.eye,
    look.backpackKind,
    look.backpackColour,
    look.shoeKind,
    look.shoe,
    look.glasses ?? '-',
    look.glassesFrame,
    look.glassesLens,
    look.facePaint ?? '-',
    look.hatId || '-',
    look.hatColour ?? '-',
    look.keychainId || '-',
  ].join(':');
}

/** Her shirt and skirt in a word or two. Her name and number only when they are printed. */
export const clothesKey = ({ shirt, kit, name, number, skirt, drawing }: KidClothes): string =>
  `${shirt}${shirt === 'football' ? `-${kit ?? ''}` : ''}${isFootball(shirt) ? `(${name}${number ?? ''})` : shirt === 'mine' ? drawingKey(drawing ?? '') : ''}/${skirt ?? '-'}`;

/** A drawing told apart from another in a few characters: it may be thousands long. */
export function drawingKey(drawing: string): string {
  let sum = 2166136261;
  for (let i = 0; i < drawing.length; i += 1) sum = Math.imul(sum ^ drawing.charCodeAt(i), 16777619);
  return `(${drawing.length}.${sum >>> 0})`;
}

/** What she has on, from her place in the store: her shirt, her name and number for its back, and her skirt. */
export const clothesOf = (player: Pick<PlayerState, 'name' | 'shirtKind' | 'footballKit' | 'footballNumber' | 'bottomKind' | 'skirtColour' | 'shirtDesigns' | 'shirtDesign'>): KidClothes => ({
  shirt: player.shirtKind,
  kit: player.footballKit,
  name: player.name,
  number: player.footballNumber,
  skirt: player.bottomKind === 'skirt' ? player.skirtColour : null,
  drawing: player.shirtDesigns[player.shirtDesign] ?? '',
});

/** Her look in `state` — the store's player, or a save read through `stateFromSave`. */
export function kidLookOf(state: Readonly<GameState>): KidLook {
  const player = state.player;
  /** A worn item's catalogue id, or `''` — the same lookup `WornHat` and `WornKeychain` make. */
  const worn = (uid: string | null): string =>
    (uid === null ? undefined : state.inventory.find((item) => item.uid === uid)?.id) ?? '';
  return {
    skin: player.skinColour,
    hair: player.hairColour,
    hairStyle: player.hairStyle,
    outfit: player.outfitColour,
    outfitArms: player.outfitArmsColour,
    clothes: clothesOf(player),
    eye: player.eyeColour,
    backpackKind: player.backpackKind,
    backpackColour: player.backpackColour,
    shoeKind: player.shoeKind,
    shoe: player.shoeColour,
    glasses: player.glassesKind,
    glassesFrame: player.glassesFrameColour,
    glassesLens: player.glassesLensColour,
    facePaint: isFacePaintDesign(player.facePaint) ? player.facePaint : null,
    hatId: worn(state.wornHatUid),
    hatColour: player.hatColours[worn(state.wornHatUid)] ?? null,
    keychainId: worn(state.wornKeychainUid),
  };
}

/** A fresh kid built and dressed as `look`, standing still, or sat in her wheelchair. */
export function createKidWithLook(look: KidLook, { wheelchair = false }: { readonly wheelchair?: boolean } = {}): KidHandle {
  const kid = createKid({
    seasonalHat: false,
    wheelchair,
    skin: look.skin,
    hair: look.hair,
    hairStyle: look.hairStyle,
    outfit: look.outfit,
    outfitArms: look.outfitArms,
    clothes: look.clothes,
    eyeColour: look.eye,
    backpackKind: look.backpackKind,
    backpackColour: look.backpackColour,
    shoeKind: look.shoeKind,
    shoe: look.shoe,
  });
  dressKid(kid, {
    facePaint: look.facePaint,
    hatId: look.hatId,
    hatColour: look.hatColour,
    glasses: look.glasses,
    glassesFrame: look.glassesFrame,
    glassesLens: look.glassesLens,
    keychainId: look.keychainId,
  });
  return kid;
}
