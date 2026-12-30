import { Vector3 } from 'three';
import type { CreatureHandle } from './art/style/asset';
import type { FrameContext, GameSystem } from './core/types';
import { CarriedItem } from './entities/CarriedItem';
import type { Player } from './entities/Player';
import type { ChipStall } from './world/chipStall/ChipStall';
import type { Squeezes } from './art/models/saucePlan';
import type { World } from './world';
import type { PetGuest } from './world/petInvite/invites';
import type { ShopStand } from './world/building/shops/Shops';
import type { MallStall } from './world/building/shops/MallStall';
import { pressAction, type ZoneAction } from './world/interact';
import { petWords, shopWords } from './state/wording';
import {
  eggPrize,
  itemsForShop,
  rainbowFlossAvailable,
  shopItem,
  type ShopItem,
  whenHere,
} from './world/building/shops/catalogue';
import { gameStore, type PurchaseSpec } from './state';
import { ShopPanel, type ShopPanelItem } from './ui/ShopPanel';
import { playOpenChime, playPurchaseChime, playSurpriseChime } from './ui/chime';

/**
 * Buying things.
 *
 * The join between the shops in `world/building/shops`, the store that
 * remembers what she owns, and what is in her hand. Two ways a shop is used:
 *
 * - **the castle's mall**: she looks into the stall itself and presses the
 *   thing (`world/building/shops/MallStall.ts`). What each press does is
 *   {@link stallActions}; the park goes on round her.
 * - **the Reptile House's stall and nursery**: the panel (`ui/ShopPanel.ts`),
 *   a list with a button on every row, under which the park is paused
 *   ({@link syncPaused}).
 *
 * Both are opened by the counter's own chip, through {@link openShopById}.
 * Where a bought thing goes is `gameStore.buy`'s to say, not this class's.
 */
export class Shopping implements GameSystem {
  readonly name = 'shopping';

  private readonly player: Player;
  private readonly world: World;
  private readonly panel: ShopPanel;
  private readonly carried: CarriedItem;

  /** The middle of the counter the open panel is for. */
  private counter: { readonly x: number; readonly z: number } | null = null;
  private wasPausedByUs = false;
  private readonly invite: (guest: PetGuest) => boolean;

  constructor(uiRoot: HTMLElement, player: Player, world: World, invite: (guest: PetGuest) => boolean) {
    this.invite = invite;
    this.player = player;
    this.world = world;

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
    world.chipStall.serveWith((stall, item, squeezes) => this.giveChips(stall, item, squeezes));
    world.building.shops.serveWith({
      actions: (stall, item) => this.stallActions(stall, item),
      onSale: (item) => onSale(item),
      owns: (item) => gameStore.get().inventory.some((owned) => owned.id === item.id),
    });
  }

  /** Her chips, with her sauce on, and she eats them there and then: no further press. */
  private giveChips(stall: ChipStall, item: ShopItem, squeezes: Squeezes): void {
    const bought = gameStore.buy(specFor(item));
    if (bought.outcome !== 'eaten') return;
    this.player.eating.start(bought.id, undefined, squeezes);
    // With spicy sauce on them she is seen going red before she is off.
    stall.view.show(false, this.player.eating.seconds + (squeezes.includes('spicy') ? RED_SEEN_SECONDS : 0));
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
    return this.world.building.shops.openStall?.busy || (this.uiOpen && this.panel.isRevealing) || this.player.eating.active;
  }

  /**
   * Her wardrobe, by way of `Game.applyClothes`: `player.model` has
   * just been rebuilt, so what `carried` had hung on the old `holdAnchor` is
   * gone with it, and it cannot tell that on its own.
   */
  rebindPlayerModel(): void {
    this.carried.rebind();
  }

  update(context: FrameContext): void {
    const { dt, elapsed } = context;

    this.carried.update(dt, elapsed);
    // Re-derived every frame rather than toggled at the start and end of a
    // munch, the same way `syncPaused` below re-derives the pause: there is
    // then no path — a swapped item, a finished treat, a disposed system —
    // that can leave her holding an invisible teddy.
    this.carried.setVisible(!this.player.eating.active && !this.player.snowArm.taken);
    this.syncPaused();

    // No "Press E to shop" prompt, and no press handling either. GAME_DESIGN.md's
    // SELECTION RULE puts a "Shop!" chip over the counter, and since issue #122
    // that chip runs {@link openShopById} directly. This used to call
    // `shops.shopAt(...)` and read `justPressed('interact')` — one more
    // proximity test with its own idea of "close enough", racing every other
    // one in the park for the same key.
  }

  /**
   * Open shop unit `unitId` — the run body of its counter's chip,
   * wired through `InteriorControls.openShop`.
   *
   * Named rather than searched: the chip says which counter it is over, so
   * there is no lookup by position that could answer differently.
   */
  openShopById(unitId: string): void {
    if (this.uiOpen || this.player.riding) return;
    const stall = this.world.building.shops.stall(unitId);
    if (stall) {
      playOpenChime();
      stall.view.open();
      return;
    }
    // Every stand in the game — the castle's and the Reptile House's — so a
    // chip wired through `InteriorControls.openShop` in either building opens
    // its panel rather than silently finding nothing.
    const stand = this.world.shopStands().find((candidate) => candidate.id === unitId);
    if (stand) this.openShop(stand);
  }

  dispose(): void {
    this.panel.dispose();
    this.carried.dispose();
  }

  // -------------------------------------------------------------- internals

  private openShop(stand: ShopStand): void {
    const items = itemsForShop(stand.id).map((item): ShopPanelItem => ({
      id: item.id,
      displayName: item.displayName,
      blurb: item.blurb,
      icon: item.icon,
      price: item.price,
      pet: item.kind === 'pet',
      available: onSale(item),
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

  /**
   * **What pressing a thing on a mall stall does**, in the words the key ring
   * stand uses. A thing she wears is put on and taken off here; anything else
   * may be had again and again, as the family have always been able to.
   */
  private stallActions(stall: MallStall, item: ShopItem): readonly ZoneAction[] {
    if (!onSale(item)) return [];
    const name = item.displayName;
    const press = (label: string, run: () => void, glyph = item.icon): readonly ZoneAction[] => 
      // One at a time; the thing stays lit meanwhile, so the next press is for it too.
      pressAction(label, () => (stall.busy ? undefined : run()), glyph, { kind: 'item', item });
    if (item.kind === 'hat' || item.kind === 'jetpack') {
      const state = gameStore.get();
      const wornUid = item.kind === 'hat' ? state.wornHatUid : state.wornJetpackUid;
      const mine = state.inventory.filter((owned) => owned.id === item.id);
      if (mine.some((owned) => owned.uid === wornUid)) return press(`Take off the ${name}!`, () => this.wear(stall, item, null), 'bag');
      const last = mine.at(-1);
      if (last) return press(`Wear the ${name}!`, () => this.wear(stall, item, last.uid));
    }
    const words = item.kind === 'pet' ? petWords() : shopWords();
    const price = words.showPrice ? ` ${item.price}` : '';
    return press(`${words.verb} ${item.kind === 'pet' ? '' : 'the '}${name}!${price}`, () => this.takeFromStall(stall, item));
  }

  private wear(stall: MallStall, item: ShopItem, uid: string | null): void {
    if (item.kind === 'hat') gameStore.setWornHat(uid);
    else gameStore.setWornJetpack(uid);
    if (uid) gameStore.tellAgain(item.id);
    playOpenChime();
    stall.show(item);
  }

  /**
   * **From the counter to her.** What it costs is asked first, and she has it
   * when it reaches her — or at once, if she leaves before it does
   * (`MallStall.finish`).
   */
  private takeFromStall(stall: MallStall, item: ShopItem): void {
    const state = gameStore.get();
    if (state.moneyIsFinite && state.money < item.price) {
      stall.shake(item);
      return;
    }
    if (item.kind === 'pet') {
      // It is asked, as every pet is, by the two of them beside the counter:
      // she must be let go of first.
      const from = stall.whereIs(item, new Vector3());
      stall.view.close();
      this.askToCome(item, from);
      return;
    }
    if (item.kind === 'egg') {
      // Paid for as it is pressed; what is in it is hers when it reaches her.
      gameStore.buy(specFor(item));
      const prize = eggPrize(state.inventory.length, item.shopId);
      stall.hatch(
        item,
        () => prize,
        () => {
          gameStore.buy(specFor(prize));
          stall.show(prize);
          playPurchaseChime();
        },
        () => playSurpriseChime(),
      );
      return;
    }
    stall.handOver(item, () => {
      const bought = gameStore.buy(specFor(item));
      if (bought.outcome === 'refused') return;
      if (bought.outcome === 'eaten') {
        this.player.eating.start(bought.id);
        // Seen to the last bite.
        stall.show(item, this.player.eating.seconds);
        return;
      }
      // On her head at once: she can see it, and it is what a hat is for.
      if (bought.outcome === 'kept' && item.kind === 'hat') gameStore.setWornHat(bought.item.uid);
      playPurchaseChime();
      stall.show(item);
    });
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
      this.player.eating.start(bought.id);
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
    const { x, y, z } = this.player.position;
    const from = this.counter ?? { x: x + Math.sin(this.player.facing) * 1.4, z: z + Math.cos(this.player.facing) * 1.4 };
    if (this.askToCome(item, new Vector3(from.x, y + 0.6, from.z))) this.closeUi();
  }

  private askToCome(item: ShopItem, from: Vector3): boolean {
    const handle = item.model() as CreatureHandle | null;
    if (!handle) {
      // Asked as soon as it can be drawn.
      whenHere(item).then(
        (made) => {
          (made as CreatureHandle).dispose?.();
          this.askToCome(item, from);
        },
        (error: unknown) => console.error(`Land of Good Places: ${item.displayName} did not load`, error),
      );
      return true;
    }
    if (this.invite({ spec: specFor(item), price: item.price, handle, from })) return true;
    handle.dispose?.();
    return false;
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

/** Her face going red, and the steam out of her ears. */
const RED_SEEN_SECONDS = 2.8;

/** The rainbow candy floss is the only thing that comes and goes. */
function onSale(item: ShopItem): boolean {
  const { dayCount, timeOfDay } = gameStore.get().world;
  return !item.rare || rainbowFlossAvailable(dayCount, timeOfDay);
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


