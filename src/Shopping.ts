import { Vector3 } from 'three';
import type { CreatureHandle } from './art/style/asset';
import type { FrameContext, GameSystem } from './core/types';
import { CarriedItem } from './entities/CarriedItem';
import { EatenTreat } from './entities/EatenTreat';
import type { Player } from './entities/Player';
import type { World } from './world';
import type { PetGuest } from './world/petInvite/invites';
import type { ShopStand } from './world/building/shops/Shops';
import {
  eggPrize,
  itemsForShop,
  rainbowFlossAvailable,
  shopItem,
  type ShopItem,
} from './world/building/shops/catalogue';
import { gameStore, type PurchaseSpec } from './state';
import { ShopPanel, type ShopPanelItem } from './ui/ShopPanel';
import { playEatingSound, playOpenChime, playPurchaseChime, playSurpriseChime } from './ui/chime';

/**
 * Buying things.
 *
 * This is the join between three layers that otherwise do not know about each
 * other: the shop geometry in `world/building/shops`, the purchase panel in
 * `ui/`, and the store that remembers what you own. It lives
 * at the top level next to {@link Game} for the same reason `Game` does —
 * everything below it stays one-directional.
 *
 * How a purchase happens, both ways round:
 *
 * - **Walking up.** Stand at a counter and the HUD says so; press E and the
 *   panel opens.
 * - **Tapping.** Every shop registers an interact zone
 *   (`world/building/interactZones.ts`), so a tap walks the character to the
 *   serving spot and fires the same `interact` action on arrival. There is one
 *   opening path, not two.
 *
 * Once it is open, **one press buys**: every item in the list has its own Buy
 * button beside its description, and there is no chosen item to get wrong (see
 * `ui/ShopPanel.ts`). Whatever is bought goes wherever that kind of thing goes
 * — the hands, the parade behind you, or her shelf — and that routing is
 * `gameStore.buy`'s job, not this panel's; nothing about the one-click change
 * touched it.
 *
 * While a panel is open the game is paused and this object owns the keyboard:
 * arrows move between the Buy buttons, Enter/Space/E presses the focused one,
 * Esc closes. The game's own `menu` binding is suppressed by {@link uiOpen} so
 * that Escape does not close the shop *and* pause the park behind it.
 *
 * Pausing is re-derived from {@link uiOpen} every frame ({@link syncPaused}),
 * rather than toggled at each individual open/close call site. A close
 * affordance that forgets to tell `Shopping` about it — the old backpack
 * drawer's ✕ button used to close it directly and leave the park paused
 * forever — can no longer desync the pause state: whatever the panel's
 * `isOpen` says, the next frame's `update()` puts the park back in step.
 */
export class Shopping implements GameSystem {
  readonly name = 'shopping';

  private readonly player: Player;
  private readonly world: World;
  private readonly panel: ShopPanel;
  private readonly carried: CarriedItem;
  private readonly eating: EatenTreat;

  /** The middle of the counter the open panel is for. */
  private counter: { readonly x: number; readonly z: number } | null = null;
  private wasPausedByUs = false;
  /**
   * True while something is open over the panel — the Cute-o-dex, showing off
   * what was just bought. The panel stays open under it and leaves the keys
   * alone, so she is back at the counter when the book closes.
   */
  private readonly covered: () => boolean;
  private readonly invite: (guest: PetGuest) => boolean;

  constructor(uiRoot: HTMLElement, player: Player, world: World, invite: (guest: PetGuest) => boolean, covered: () => boolean = () => false) {
    this.invite = invite;
    this.player = player;
    this.world = world;
    this.covered = covered;

    this.panel = new ShopPanel(uiRoot, {
      onBuy: (itemId) => this.buy(itemId),
      onClose: () => this.closeUi(),
    });
    // The anchor is a closure, not a captured `Group` — see `WornHat.ts`'s
    // doc comment on the same pattern. It reads `player.model.holdAnchor`
    // fresh every time either of these actually draws something, so her wardrobe
    // rebuilding `player.model` in place never leaves them
    // reaching into a disposed hand.
    this.carried = new CarriedItem(() => player.model.holdAnchor);
    // The same hand: a treat is eaten out of it, and whatever she was already
    // holding steps aside for a couple of seconds — see `CarriedItem.setVisible`.
    this.eating = new EatenTreat(() => player.model.holdAnchor);

    window.addEventListener('keydown', this.onKeyDown);
  }

  /** True while a shop panel owns the screen. */
  get uiOpen(): boolean {
    return this.panel.isOpen;
  }

  /**
   * True while an egg is hatching in the panel or a treat is being eaten —
   * moments of their own that the Cute-o-dex's reveal waits for rather than
   * covering (the munch would freeze under its pause).
   */
  get busy(): boolean {
    return (this.uiOpen && this.panel.isRevealing) || this.eating.active;
  }

  /**
   * Her wardrobe, by way of `Game.applyClothes`: `player.model` has
   * just been rebuilt, so whatever `carried`/`eating` had reached into the
   * old `holdAnchor` is gone with it. Neither needs reconstructing — each
   * already reads the anchor live (see the constructor's own doc comment) —
   * they just need telling, since neither can tell on its own that the mesh
   * it was tracking has already been disposed out from under it.
   */
  rebindPlayerModel(): void {
    this.carried.rebind();
    this.eating.rebind();
  }

  update(context: FrameContext): void {
    const { dt, elapsed, input } = context;

    this.carried.update(dt, elapsed);
    this.eating.update(dt, elapsed);
    // Re-derived every frame rather than toggled at the start and end of a
    // munch, the same way `syncPaused` below re-derives the pause: there is
    // then no path — a swapped item, a finished treat, a disposed system —
    // that can leave her holding an invisible teddy.
    this.carried.setVisible(!this.eating.active);
    this.syncPaused();

    if (this.uiOpen) {
      // Esc / B on a pad closes whatever is open; nothing else gets through.
      // Unless something is over the panel: then the key was for that.
      if (!this.covered() && (input.justPressed('menu') || input.justPressed('cancel'))) this.closeUi();
      return;
    }

    // No "Press E to shop" prompt, and no press handling either. GAME_DESIGN.md's
    // SELECTION RULE puts a "Shop!" chip over the counter, and since issue #122
    // that chip runs {@link openShopById} directly. This used to call
    // `shops.shopAt(...)` and read `justPressed('interact')` — one more
    // proximity test with its own idea of "close enough", racing every other
    // one in the park for the same key.
  }

  /**
   * Open shop unit `unitId`'s panel — the run body of its counter's chip,
   * wired through `InteriorControls.openShop`.
   *
   * Named rather than searched: the chip says which counter it is over, so
   * there is no lookup by position that could answer differently.
   */
  openShopById(unitId: string): void {
    if (this.uiOpen || this.player.riding) return;
    // Every stand in the game — the castle's and the Reptile House's — so a
    // chip wired through `InteriorControls.openShop` in either building opens
    // its panel rather than silently finding nothing.
    const stand = this.world.shopStands().find((candidate) => candidate.id === unitId);
    if (stand) this.openShop(stand);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.panel.dispose();
    this.carried.dispose();
    this.eating.dispose();
  }

  // -------------------------------------------------------------- internals

  /**
   * Keys for the open panel.
   *
   * A DOM listener rather than the InputSystem, because the panel needs the
   * *keys* (which row, which direction) and not the game's action vocabulary.
   * It only ever acts while a panel is open, so ordinary play is untouched.
   */
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    if (!this.uiOpen || this.covered()) return;
    const used = this.panel.handleKey(event.code);
    if (used) event.preventDefault();
  };

  private openShop(stand: ShopStand): void {
    const world = gameStore.get().world;
    const items = itemsForShop(stand.id).map((item): ShopPanelItem => ({
      id: item.id,
      displayName: item.displayName,
      blurb: item.blurb,
      icon: item.icon,
      price: item.price,
      pet: item.kind === 'pet',
      // The rainbow candy floss is the only thing that comes and goes.
      available: !item.rare || rainbowFlossAvailable(world.dayCount, world.timeOfDay),
    }));

    const zone = this.world.interactZones().find((one) => Math.hypot(one.standX - stand.x, one.standZ - stand.z) < 0.05);
    this.counter = zone ? { x: zone.x, z: zone.z } : null;
    this.panel.openWith({
      title: stand.title,
      glyph: stand.glyph,
      greeting: stand.greeting,
      accent: stand.accent,
      items,
    });
    playOpenChime();
  }

  private closeUi(): void {
    this.panel.close();
  }

  /** Every shop panel put away — the "Next day" button's tidy-up. */
  closeAll(): void {
    this.closeUi();
  }

  /**
   * Buys one thing, hatches it if it was an egg, and eats it if it was food.
   *
   * *Where* the thing goes is not decided here — `gameStore.buy` routes it and
   * says what happened (see `Acquisition` in `state/store.ts`). This only
   * chooses the noise and, for a treat, starts the munch: an ice cream is
   * enjoyed on the spot rather than kept, so it gets its own sound instead of
   * the purchase chime, and the model is in her hand for a couple of seconds.
   *
   * An egg is paid for and opened on the spot (`opensWhenBought`): only what
   * was inside it goes on her shelf — Jim, 20 Dec 2026, *"the egg doesn't
   * need to be counted in the cute o dex or have a space on the shelf. Just
   * the thing inside the egg."* The prize is hers the moment the egg is paid
   * for, not when the wobble ends: the hatch in the panel is the show, and a
   * panel closed mid-wobble (which cancels its timers) must not take away the
   * thing she paid for, now there is no egg left on the shelf to show for it.
   */
  private buy(itemId: string): void {
    const item = shopItem(itemId);
    if (!item) return;

    if (item.kind === 'pet') {
      this.inviteOne(item);
      return;
    }

    const bought = gameStore.buy(specFor(item));
    if (bought.outcome === 'refused') return;
    if (bought.outcome === 'eaten') {
      // The panel comes down first. It covers most of the screen, and a park
      // that is paused behind it runs on `dt = 0` (see `Game.tick`) — so
      // leaving it up would hide the one thing the family asked to be shown
      // and freeze the munch under it while the sound played on regardless.
      this.closeUi();
      this.eating.start(bought.id);
      playEatingSound();
      return;
    }
    playPurchaseChime();
    if (bought.outcome !== 'opened') return;

    // Any egg hatches — the mall's surprise egg, the Reptile House's snake
    // egg — into one of its own shop's prizes. Bought before the hatch is put
    // up, in the same breath: the Cute-o-dex's reveal of it waits while the
    // panel is revealing (`busy`), so it is still a surprise until the crack.
    const prize = eggPrize(gameStore.get().inventory.length, item.shopId);
    gameStore.buy(specFor(prize));
    this.panel.showSurprise(item, prize, () => playSurpriseChime());
  }

  /**
   * **A pet at a counter is asked, as every pet is** (`world/petInvite/`): the
   * panel comes down, and the one she chose hops out over the counter to her.
   */
  private inviteOne(item: ShopItem): void {
    const handle = item.model() as CreatureHandle;
    const { x, y, z } = this.player.position;
    const from = this.counter ?? { x: x + Math.sin(this.player.facing) * 1.4, z: z + Math.cos(this.player.facing) * 1.4 };
    if (this.invite({ spec: specFor(item), price: item.price, handle, from: new Vector3(from.x, y + 0.6, from.z) })) {
      this.closeUi();
      return;
    }
    handle.dispose?.();
  }

  /**
   * Keeps the park's pause state a mirror of {@link uiOpen}, checked fresh
   * every frame rather than threaded through every place that opens or closes
   * a panel. That is what makes it impossible for a close path to forget to
   * unpause: however `panel.isOpen` got to its current value — the ✕ button,
   * tap-outside, Esc, a toggle — this is the one and only place that
   * reconciles it against `gameStore.paused`.
   *
   * Pausing is shared with the game's own pause, so this only ever *un*-pauses
   * something it paused itself — otherwise closing a shop would resume a park a
   * grown-up had deliberately paused.
   */
  private syncPaused(): void {
    if (this.uiOpen) {
      if (!gameStore.get().paused) {
        this.wasPausedByUs = true;
        gameStore.setPaused(true);
      }
      return;
    }
    if (this.wasPausedByUs) {
      this.wasPausedByUs = false;
      gameStore.setPaused(false);
    }
  }
}

function specFor(item: ShopItem): PurchaseSpec {
  return {
    id: item.id,
    kind: item.kind,
    displayName: item.displayName,
    icon: item.icon,
    category: item.category,
    shopId: item.shopId,
    price: item.price,
    carryable: item.carryable,
  };
}


