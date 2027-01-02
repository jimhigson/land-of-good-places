import type { Object3D } from 'three';
import { clamp01 } from '../core/mathUtils';
import type { FrameContext, GameSystem } from '../core/types';
import { gameStore, type CharacterStore, type GameState } from '../state';
import { shopItem } from '../world/building/shops/catalogue';
import { putHatOn, type HatOn, type HatWearer } from './kidDressing';

/**
 * Whatever hat the player is wearing on their head.
 *
 * Mirrors `WornFlower.ts` on purpose: a store subscriber, not something told
 * directly, so "which hat is worn" is a fact about the save rather than a side
 * effect of a button press. Two things set `wornHatUid`: the character creator
 * (`gameStore.completeCharacterCreation`) picks the starting hat, and "Wear it!"
 * on a hat's space in the Cute-o-dex (`gameStore.setWornHat`) swaps it thereafter.
 * Neither needed a line of this file — it already draws whatever `wornHatUid`
 * names, which is the point of the arrangement.
 *
 * Parented to `hatAnchor` — the crown of the head, see `art/models/kid.ts` —
 * at the model's own natural scale: `art/models/hats.ts`'s own doc comment
 * promises "no offset maths" for exactly this attachment.
 *
 * **Checks `hairHidesHat` before ever drawing anything** (31 July 2026, Jim's
 * words: "just allow any hair other than rooster with a hat, and disable the
 * hat, not the hair in this case"). Mohican's crest occupies the same space a
 * hat wants, and it is the hat that gives way for that one style —
 * `wornHatUid`, the inventory and the Cute-o-dex all still say the hat is
 * worn; this file simply declines to draw a mesh for it, the same as if the
 * catalogue lookup below had failed.
 */

/** Seconds the pop-in takes, same beat as `WornFlower`'s and a purchase's. */
const POP_SECONDS = 0.3;

export class WornHat implements GameSystem {
  readonly name = 'wornHat';

  /**
   * Read live, not captured once — see {@link rebind}. Her wardrobe
   * rebuilds the player's own model in place (`Player.replaceModel`), so the
   * one this should be drawing on can change under it; a plain field would silently keep pointing at the disposed one.
   */
  private readonly her: () => HatWearer;
  /** Whose things these are: her store. Player one's unless another child's is handed in. */
  private readonly store: CharacterStore;
  private readonly unsubscribe: () => void;
  private readonly onWornChange: ((worn: boolean) => void) | null;

  private on: HatOn | null = null;
  private outfit = false;
  private currentUid: string | null = null;
  /** The colour she chose for it, or `null` for its own. */
  private currentColour: number | null = null;
  private pop = 1;
  /** The last value {@link onWornChange} was told. See {@link update}. */
  private notifiedWorn = false;

  /**
   * `her` is the character's model. Its
   * `hairHidesHat` is read fresh every time `wornHatUid` changes (see
   * {@link sync}) — a live check rather than a value captured once. That is
   * no longer the hypothetical it was written as: her wardrobe changes her
   * hat on a live model, by rebuilding it in place
   * (`Player.replaceModel`), and {@link rebind} below is how this class is
   * told about it.
   *
   * `onWornChange` is told whenever a hat mesh actually appears or
   * disappears — driven off `this.on`, so it already reads "nothing was
   * drawn" the same way whether that's because nothing is worn or because
   * `hairHidesHat()` said no. Optional, because a hat worn on a character
   * with no hair opinions (a display stand, a future NPC) needs no such
   * courtesy.
   */
  constructor(her: () => HatWearer, onWornChange?: (worn: boolean) => void, store: CharacterStore = gameStore) {
    this.her = her;
    this.onWornChange = onWornChange ?? null;
    this.store = store;
    this.unsubscribe = store.subscribe((state) => this.sync(state));
  }

  /**
   * The player's own model was just rebuilt (`Game.applyClothes`) — whatever
   * this was drawing lived on the *old* one and is already gone with it.
   * `wornHatUid` itself has not necessarily changed, so an ordinary store
   * notification would see the same uid it already has and do nothing (see
   * `sync`'s own early return) — forgetting `currentUid` first is what makes
   * the redraw happen anyway, onto whatever `her()` now is.
   *
   * `notifiedWorn` has to be forgotten for the same reason, and it is easy to
   * miss: `clear()` then `sync()` takes `this.on` null and non-null again
   * inside this one call, so {@link update}'s edge detector never sees a
   * change and `onWornChange` never fires. The *new* model would then never be
   * told a hat is on it — and that call (`Player`'s `setHatWorn`) is what
   * re-measures its height, so the name label and the balloons would go on
   * using a bare-headed measurement.
   */
  rebind(): void {
    this.clear();
    this.currentUid = null;
    this.notifiedWorn = false;
    this.sync(this.store.get());
  }

  /**
   * The currently-worn hat's own `height` (`art/models/hats.ts`, measured
   * from `hatAnchor` to the tip) — or `null` bare-headed. The name label adds
   * this to `CharacterModel.hatAnchorHeight` to clear whatever is worn; see
   * `Player`.
   */
  get hatHeight(): number | null {
    return this.on?.height ?? null;
  }

  /** The worn hat as drawn, its middle where her head's is; `null` bare-headed. It pops up to size as it goes on. */
  get shape(): Object3D | null {
    return this.on?.shape ?? null;
  }

  /** She has a whole outfit on, feet and all (`ShopItem.outfit`): she waddles in it. */
  get inOutfit(): boolean {
    return this.outfit;
  }

  update({ dt }: FrameContext): void {
    // Deliberately here, and deliberately derived from `this.on` rather than
    // fired from inside `sync`: `sync` has several early returns (an item that
    // has gone from the inventory, a catalogue entry that no longer exists),
    // and it is about to be rewritten by the backpack "wear this" route, which
    // will put hats on and take them off far more often than the character
    // creator ever did. A one-boolean-compare-per-frame edge detector cannot
    // be broken by any of that; a notification threaded through five exit
    // paths in somebody else's file certainly can.
    const worn = this.on !== null;
    if (worn !== this.notifiedWorn) {
      this.notifiedWorn = worn;
      this.onWornChange?.(worn);
    }

    if (!this.on || this.pop >= 1) return;
    this.pop = clamp01(this.pop + dt / POP_SECONDS);
    // Same overshoot-then-settle pop every purchase and pick uses.
    const eased = 1 + Math.sin(this.pop * Math.PI) * 0.35;
    this.on.setSize(eased * this.pop);
  }

  dispose(): void {
    this.unsubscribe();
    this.clear();
  }

  // -------------------------------------------------------------- internals

  private sync(state: GameState): void {
    const owned = state.inventory.find((item) => item.uid === state.wornHatUid);
    const colour = (owned && state.player.hatColours[owned.id]) ?? null;
    if (state.wornHatUid === this.currentUid && colour === this.currentColour) return;
    this.currentUid = state.wornHatUid;
    this.currentColour = colour;
    this.clear();
    if (!state.wornHatUid) return;

    if (!owned) return;
    const catalogue = shopItem(owned.id);
    if (!catalogue) return;

    // The hairstyle, not the hat, decides whether anything actually shows —
    // see this class's own doc comment. `wornHatUid` stays exactly what it
    // was asked to be; only the drawing stops.
    this.on = putHatOn(this.her(), catalogue, colour);
    this.outfit = catalogue.outfit !== undefined;
    this.pop = 0;
    this.on?.setSize(0.001);
  }

  private clear(): void {
    this.on?.takeOff();
    this.on = null;
    this.outfit = false;
  }
}
