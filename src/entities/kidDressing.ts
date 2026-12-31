import { Group, type Object3D } from 'three';
import { attachFacePaint, type KidHandle } from '../art/models/kid';
import type { LazyPart } from '../world/LazyPart';
import { createGlasses, GLASSES_GLB } from '../art/models/glasses';
import { KEYCHAIN_WORN_SCALE, keychainWornLift } from '../art/models/keychains';
import { FACE_PAINT_INFO, facePaintToCome, type FacePaintDesign } from '../art/style/faces';
import type { FacePaintId, GlassesFrameColour, GlassesKind, GlassesLensColour } from '../state';
import { disposeTree } from '../art/style/materials';
import { modelWhenHere, shopItem, type ShopItem } from '../world/building/shops/catalogue';

/**
 * **What a kid wears over her body, put on a kid who is standing still** —
 * the one owner of dressing a freshly built `createKid` for a picture of her:
 * the character creator's live preview (and the stalls' previews that share
 * it), and the library's picture books, whose girl is the one holding the book
 * (#717).
 *
 * In the park the same things go on through `WornHat`, `WornKeychain` and the
 * face-paint stall's `attachFacePaint`, which also animate them on and swing
 * them about. This is the still version of exactly those attachments, so a
 * preview and a picture show the hat, the keyring and the face paint she
 * really walks about in — drawn by one piece of code, not three that agree
 * today.
 */
export interface KidDressing {
  /** The face-paint design, or `null` for a clean face. */
  readonly facePaint: FacePaintDesign | null;
  /** A hat's catalogue id, or `''` for none — the creator's "nothing chosen" sentinel. */
  readonly hatId: string;
  /** The colour she chose for it, or `null` for its own. */
  readonly hatColour: number | null;
  readonly glasses: GlassesKind | null;
  /** The glasses' frame and lens colours; left out, the kind's own (`createGlasses`). */
  readonly glassesFrame?: GlassesFrameColour;
  readonly glassesLens?: GlassesLensColour;
  /** A keyring's catalogue id, or `''` for none. */
  readonly keychainId: string;
}

/**
 * What `dressing` is drawn with that is not here yet: what {@link dressKid}
 * would put on her when it comes. A picture of her is made once, so whoever
 * makes one waits for these first.
 */
export function lookParts({ hatId, keychainId, glasses, facePaint }: Pick<KidDressing, 'hatId' | 'keychainId' | 'glasses' | 'facePaint'>): LazyPart<unknown>[] {
  const bodies = [hatId, keychainId].map((id) => (id ? shopItem(id)?.body : undefined));
  return [...bodies, glasses ? GLASSES_GLB : undefined, facePaintToCome(facePaint) ?? undefined].filter((part) => part !== undefined && part.loaded === null) as LazyPart<unknown>[];
}

/** Fetches them; `null` when they are all here. What cannot be had, she is drawn without. */
export function loadLook(dressing: Parameters<typeof lookParts>[0]): Promise<unknown> | null {
  const parts = lookParts(dressing);
  return parts.length === 0 ? null : Promise.allSettled(parts.map((part) => part.load()));
}

/** True when `value` is one of the face-paint stall's designs (a saved id may be stale). */
export function isFacePaintDesign(value: FacePaintId): value is FacePaintDesign {
  return value !== null && Object.hasOwn(FACE_PAINT_INFO, value);
}

/** Whoever puts a hat on: the player's model, or a child's limbs with her body and her hat's place. */
export interface HatWearer {
  readonly body: Object3D;
  readonly leftArm: Object3D;
  readonly rightArm: Object3D;
  readonly leftLeg: Object3D;
  readonly rightLeg: Object3D;
  readonly hatAnchor: Object3D;
  /** Her hair, every part of it. */
  readonly hairParts: readonly { readonly mesh: Object3D }[];
  /** Her hair stands where a hat would: she wears none, but a hood takes it all in. */
  readonly hairHidesHat: boolean;
}

/** A hat somebody has on, or a whole outfit with a hood ({@link ShopItem.outfit}). */
export interface HatOn {
  /** What is on her head; `null` for nothing. */
  readonly shape: Object3D | null;
  /** From her hat's place to the top of it. */
  readonly height: number | null;
  /** `amount` 0..1, for popping it on. */
  setSize(amount: number): void;
  takeOff(): void;
}

/** Puts `item` on her, or `null` where her hair leaves no room for it. */
export function putHatOn(her: HatWearer, item: ShopItem, colour: number | null): HatOn | null {
  const { outfit, body } = item;
  if (outfit) {
    let on = outfit(her);
    let off = false;
    let size = 1;
    if (!on) {
      body?.load().then(
        () => {
          if (off) return;
          on = outfit(her);
          on?.setSize(size);
        },
        (error: unknown) => console.error(`Land of Good Places: ${item.displayName} did not load`, error),
      );
    }
    return {
      get shape() {
        return on?.shape ?? null;
      },
      get height() {
        return on?.height ?? null;
      },
      setSize: (amount) => {
        size = amount;
        on?.setSize(amount);
      },
      takeOff: () => {
        off = true;
        on?.takeOff();
      },
    };
  }
  if (her.hairHidesHat) return null;
  let height = 0;
  const { root, height: now } = modelWhenHere(item, colour, (made) => {
    height = made.height;
  });
  height = now;
  her.hatAnchor.add(root);
  return {
    shape: root,
    get height() {
      return height;
    },
    setSize: (amount) => root.scale.setScalar(amount),
    takeOff: () => {
      root.removeFromParent();
      disposeTree(root);
    },
  };
}

/**
 * Dresses `kid` in `dressing`. `keychainPivot` is what the keyring hangs from —
 * a caller that sways it (the preview) passes its own and keeps it; it is
 * emptied and re-hung here either way.
 */
export function dressKid(kid: KidHandle, dressing: KidDressing, keychainPivot: Group = new Group()): void {
  // The face paint, if any — built by the very same call the face-painting
  // stall makes on the real player (`attachFacePaint`), so the design shown is
  // the design she walks away wearing.
  if (dressing.facePaint) attachFacePaint(kid).setDesign(dressing.facePaint);

  // Same attachment every worn hat uses in the real game — see
  // `art/models/hats.ts`'s doc comment: no offset maths needed. `putHatOn`
  // asks `hairHidesHat`: the freshly-built kid already knows whether the
  // chosen hair style (Mohican, today) cannot coexist with a worn hat, and
  // if so the *hat* is the one that does not get attached — hair is never
  // the thing that hides any more, see `art/models/hair.ts`'s
  // `HairPart.hideUnderHat`.
  const hat = shopItem(dressing.hatId);
  const { body, hatAnchor, hairParts, hairHidesHat } = kid;
  const hatOn = hat && kid.limbs ? putHatOn({ ...kid.limbs, body, hatAnchor, hairParts, hairHidesHat }, hat, dressing.hatColour) : null;
  // Same courtesy `entities/WornHat.ts` does in the park: tell the model a
  // hat's attachment just changed, so its measured height re-checks. Not
  // "is a hat worn" any more — see `KidHandle.setHatWorn`'s doc comment.
  kid.setHatWorn(hatOn !== null);

  // Glasses — hats and glasses coexist cleanly (separate anchors, a hat's
  // brim already contractually clears the eye line: see `art/models/
  // kid.ts`'s `glassesAnchor` doc comment), so unlike the hat there is no
  // hiding check here, and no `setXWorn` remeasure call: glasses do not
  // change `height`. `null` ("None" in the creator) attaches nothing.
  if (dressing.glasses) {
    kid.glassesAnchor.add(createGlasses(dressing.glasses, dressing.glassesFrame, dressing.glassesLens).root);
  }

  // The worn keychain, hung exactly the way `entities/WornKeychain.ts` hangs
  // the real one: the keyring models stand up from their own base (the asset
  // contract grants the `'anchor'` origin reading only to `hat.` ids), so it
  // is dropped by its own measured `height` (at `KEYCHAIN_WORN_SCALE`, and
  // lifted the same `keychainWornLift` amount off the bag's exact corner)
  // and swung about the top rather than about its feet — a preview must not
  // show a smaller keyring than the one she is about to actually wear.
  keychainPivot.clear();
  keychainPivot.removeFromParent();
  const keychainAsset = dressing.keychainId ? shopItem(dressing.keychainId)?.model() : null;
  if (keychainAsset) {
    keychainAsset.root.position.y = -keychainAsset.height * KEYCHAIN_WORN_SCALE;
    keychainAsset.root.scale.setScalar(KEYCHAIN_WORN_SCALE);
    keychainPivot.position.set(0, keychainWornLift(kid.keychainAnchor.position.y, keychainAsset.height), 0);
    keychainPivot.add(keychainAsset.root);
    kid.keychainAnchor.add(keychainPivot);
  }
}
