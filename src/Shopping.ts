import { Vector3 } from 'three';
import type { CreatureHandle } from './art/style/asset';
import { OverlayPause } from './core/overlayPause';
import type { FrameContext, GameSystem } from './core/types';
import { CarriedItem } from './entities/CarriedItem';
import type { Player } from './entities/Player';
import type { ChipStall } from './world/chipStall/ChipStall';
import type { Squeezes } from './art/models/saucePlan';
import type { World } from './world';
import { askedBy, hasOwnScene, type PetGuest } from './world/petInvite/invites';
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
import type { CharacterStore } from './state/store';
import type { PlayerSessions } from './game/session/PlayerSessions';
import { OwnScreens } from './game/stalls/ownScreens';
import type { Actor } from './world/players';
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
 *   ({@link panelPause}, every frame in {@link update}).
 *
 * Both are opened by the counter's own chip, through {@link openShopById}.
 * Where a bought thing goes is `gameStore.buy`'s to say, not this class's.
 *
 * **For whoever pressed.** Everything here is done for the child it is handed
 * (`world/players/Actor.ts`): paid from *her* money into *her* things, eaten
 * by her, worn by her, in her own part of the screen, while the other child
 * plays on. Player one where nobody is named, as ever. A second child's own
 * panel, what she carries and her own screens ({@link Hers}) are made the
 * first time she needs them: with one player there are none.
 */
export class Shopping implements GameSystem {
  readonly name = 'shopping';

  private readonly player: Player;
  private readonly world: World;
  private readonly panel: ShopPanel;
  /** Player one's list with two players: in her own half, made the first time she opens one ({@link firstPanel}). */
  private halfPanel: ShopPanel | null = null;
  private readonly carried: CarriedItem;

  /** The middle of the counter the open panel is for. */
  private counter: { readonly x: number; readonly z: number } | null = null;
  /**
   * Keeps the park's pause a mirror of {@link uiOpen}, checked fresh every
   * frame rather than threaded through every place that opens or closes a
   * panel: however `panel.isOpen` got to its current value — the ✕ button,
   * tap-outside, Esc, a toggle — no close path can forget to unpause. It only
   * ever un-pauses what it paused itself, so closing a shop never resumes a
   * park a grown-up had deliberately paused (`core/overlayPause.ts`).
   */
  private readonly panelPause = new OverlayPause();
  private readonly invite: (guest: PetGuest) => boolean;
  /** Everybody playing, for what is each child's own. Not given by a check that builds this alone. */
  private readonly sessions: PlayerSessions | null;
  /** What is a second child's own, by her place in the park's list. Empty with one player. */
  private readonly others = new Map<Actor, Hers>();

  constructor(uiRoot: HTMLElement, player: Player, world: World, invite: (guest: PetGuest) => boolean, sessions: PlayerSessions | null = null) {
    this.invite = invite;
    this.player = player;
    this.world = world;
    this.sessions = sessions;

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
    world.chipStall.serveWith((stall, item, squeezes, by) => this.giveChips(stall, item, squeezes, by));
    world.building.shops.serveWith({
      actions: (stall, item, by) => this.stallActions(stall, item, by),
      onSale: (item) => onSale(item),
      owns: (item, by) => this.storeOf(by).get().inventory.some((owned) => owned.id === item.id),
    });
  }

  /** The body of the child a thing is done for: player one's where nobody is named. */
  private bodyOf(by?: Actor): Player {
    return by?.player ?? this.player;
  }

  /** Her own money and things: player one's where nobody is named. */
  private storeOf(by?: Actor): CharacterStore {
    return by?.store ?? gameStore;
  }

  /** Her chips, with her sauce on, and she eats them there and then: no further press. */
  private giveChips(stall: ChipStall, item: ShopItem, squeezes: Squeezes, by?: Actor): void {
    const bought = this.storeOf(by).buy(specFor(item));
    if (bought.outcome !== 'eaten') return;
    const { eating } = this.bodyOf(by);
    eating.start(bought.id, undefined, squeezes);
    // With spicy sauce on them she is seen going red before she is off.
    stall.view.show(false, eating.seconds + (squeezes.includes('spicy') ? RED_SEEN_SECONDS : 0));
  }

  /** True while a shop panel owns **player one's** screen. */
  get uiOpen(): boolean {
    return this.firstPanel().isOpen;
  }

  /** Some child's list is up. With two players it is over her own half, so the two are not one picture meanwhile (`game/tools/PlayerTools.ts`). */
  get listOpen(): boolean {
    if (this.uiOpen) return true;
    for (const hers of this.others.values()) if (hers.panel?.isOpen) return true;
    return false;
  }

  /** Player one's list: the page's, or with two players the one in her own half, which is not over the other child's. */
  private firstPanel(make = false): ShopPanel {
    const screen = this.sessions?.shared ? this.sessions.first.screen : null;
    if (!screen) return this.panel;
    if (!this.halfPanel && make) this.halfPanel = new ShopPanel(screen.overlay(), { onBuy: (itemId) => this.buy(itemId), onClose: () => this.closeUi() }, screen.buttons);
    return this.halfPanel ?? this.panel;
  }

  /**
   * True while an egg is hatching in the panel or a treat is being eaten —
   * moments of their own, which a selfie does not interrupt.
   */
  get busy(): boolean {
    return this.world.building.shops.openStallOf()?.busy || (this.uiOpen && this.firstPanel().isRevealing) || this.player.eating.active;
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
    // munch, the same way `panelPause` below re-derives the pause: there is
    // then no path — a swapped item, a finished treat, a disposed system —
    // that can leave her holding an invisible teddy.
    this.carried.setVisible(!this.player.eating.active && !this.player.snowArm.taken);
    // Only the real pause stops both children: with two, her panel is over her own half and the other plays on.
    this.panelPause.sync(this.uiOpen && !this.sessions?.shared);
    this.updateOthers(context);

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
  openShopById(unitId: string, by?: Actor): void {
    if (this.panelOf(by)?.isOpen || this.bodyOf(by).riding) return;
    const stall = this.world.building.shops.stall(unitId);
    if (stall) {
      // One child at a time at a counter: first come, first served (`StallView.serves`).
      if (stall.view.isOpen) return;
      playOpenChime();
      // Player one by name where nobody is (a link): its cross goes in her own part of the screen.
      stall.view.open(by ?? (this.world.players.any ? this.world.players.first : undefined));
      return;
    }
    // Every stand in the game — the castle's and the Reptile House's — so a
    // chip wired through `InteriorControls.openShop` in either building opens
    // its panel rather than silently finding nothing.
    const stand = this.world.shopStands().find((candidate) => candidate.id === unitId);
    if (stand) this.openShop(stand, by);
  }

  dispose(): void {
    this.panel.dispose();
    this.halfPanel?.dispose();
    this.carried.dispose();
    for (const hers of this.others.values()) {
      hers.panel?.dispose();
      hers.carried.dispose();
    }
    this.others.clear();
  }

  // ------------------------------------------------------- a second child's

  /**
   * **Straight after every child's controls are read** (`Game.tick`): a
   * second child's open screen has her controls for this frame, and she does
   * not walk with them. Nothing with one player.
   */
  controlOthers(dt: number): void {
    const all = this.sessions?.all;
    if (!all) return;
    for (let i = 1; i < all.length; i += 1) this.hersAt(i)?.screens?.control(dt);
  }

  private updateOthers(context: FrameContext): void {
    const all = this.sessions?.all;
    if (!all) return;
    for (let i = 1; i < all.length; i += 1) {
      const hers = this.hersAt(i);
      if (!hers) continue;
      const { player } = all[i]!;
      // Her own wardrobe has just rebuilt her model (`game/session/herWardrobe.ts`): what she carries hung on the old one's hand.
      if (player.model !== hers.model) {
        hers.model = player.model;
        hers.carried.rebind();
      }
      hers.carried.update(context.dt, context.elapsed);
      hers.carried.setVisible(!player.eating.active && !player.snowArm.taken);
      hers.screens?.afterWalk();
    }
  }

  /** What is the `index`th child's own, made the first time it is asked for once she is in the park's list. */
  private hersAt(index: number): Hers | null {
    const actor = this.world.players.at(index);
    const session = this.sessions?.at(index);
    if (!actor || !session) return null;
    let hers = this.others.get(actor);
    if (!hers) {
      const { player } = session;
      hers = { carried: new CarriedItem(() => player.model.holdAnchor, session.store), model: player.model, screens: null, panel: null, counter: null, give: null };
      this.others.set(actor, hers);
    }
    // Her screens want her own actions, which come a little after she does.
    if (!hers.screens && session.actions) hers.screens = new OwnScreens(session, actor, this.world);
    return hers;
  }

  /** The list panel `by` buys from: player one's, or a second child's own, made in her part of the screen the first time. */
  private panelOf(by?: Actor, make = false): ShopPanel | null {
    if (!by || by.index === 0) return this.firstPanel(make);
    const hers = this.hersAt(by.index);
    if (!hers) return null;
    if (!hers.panel && make && by.screen) {
      hers.panel = new ShopPanel(by.screen.overlay(), { onBuy: (itemId) => this.buy(itemId, by), onClose: () => this.closeUi(by) }, by.screen.buttons);
    }
    return hers.panel;
  }

  // -------------------------------------------------------------- internals

  private openShop(stand: ShopStand, by?: Actor): void {
    const panel = this.panelOf(by, true);
    if (!panel) return;
    const items = itemsForShop(stand.id).map((item): ShopPanelItem => ({
      id: item.id,
      displayName: item.displayName,
      blurb: item.blurb,
      icon: item.icon,
      price: item.price,
      pet: item.kind === 'pet',
      available: onSale(item),
    }));

    const zone = this.world.interactZones(by).find((one) => Math.hypot(one.standX - stand.x, one.standZ - stand.z) < 0.05);
    const counter = zone ? { x: zone.x, z: zone.z } : null;
    const hers = by && by.index > 0 ? this.others.get(by) : null;
    if (hers) {
      hers.counter = counter;
      // Her buttons are the panel's, and nothing in the park is hers to press, until it is closed. The other child plays on.
      hers.give ??= by?.screen?.takeControls({ press: () => by.screen?.buttons.press(), second: () => by.screen?.buttons.pressSecond() }) ?? null;
    } else this.counter = counter;
    panel.openWith({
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
  private stallActions(stall: MallStall, item: ShopItem, by?: Actor): readonly ZoneAction[] {
    if (!onSale(item)) return [];
    const name = item.displayName;
    const press = (label: string, run: (by?: Actor) => void, glyph = item.icon): readonly ZoneAction[] => 
      // One at a time; the thing stays lit meanwhile, so the next press is for it too.
      pressAction(label, (by) => (stall.busy ? undefined : run(by)), glyph, { kind: 'item', item });
    if (item.kind === 'hat' || item.kind === 'jetpack') {
      const state = this.storeOf(by).get();
      const wornUid = item.kind === 'hat' ? state.wornHatUid : state.wornJetpackUid;
      const mine = state.inventory.filter((owned) => owned.id === item.id);
      if (mine.some((owned) => owned.uid === wornUid)) return press(`Take off the ${name}!`, (by) => this.wear(stall, item, null, by), 'bag');
      const last = mine.at(-1);
      if (last) return press(`Wear the ${name}!`, (by) => this.wear(stall, item, last.uid, by));
    }
    const words = item.kind === 'pet' ? petWords() : shopWords();
    const price = words.showPrice ? ` ${item.price}` : '';
    return press(`${words.verb} ${item.kind === 'pet' ? '' : 'the '}${name}!${price}`, (by) => this.takeFromStall(stall, item, by));
  }

  private wear(stall: MallStall, item: ShopItem, uid: string | null, by?: Actor): void {
    const store = this.storeOf(by);
    if (item.kind === 'hat') store.setWornHat(uid);
    else store.setWornJetpack(uid);
    if (uid) store.tellAgain(item.id);
    playOpenChime();
    stall.show(item);
  }

  /**
   * **From the counter to her.** What it costs is asked first, and she has it
   * when it reaches her — or at once, if she leaves before it does
   * (`MallStall.finish`).
   */
  private takeFromStall(stall: MallStall, item: ShopItem, by?: Actor): void {
    const store = this.storeOf(by);
    const { eating } = this.bodyOf(by);
    const state = store.get();
    if (state.moneyIsFinite && state.money < item.price) {
      stall.shake(item);
      return;
    }
    if (item.kind === 'pet') {
      // It is asked, as every pet is, by the two of them beside the counter:
      // she must be let go of first.
      const from = stall.whereIs(item, new Vector3());
      stall.view.close();
      this.askToCome(item, from, by);
      return;
    }
    if (item.kind === 'egg') {
      // Paid for as it is pressed; what is in it is hers when it reaches her.
      store.buy(specFor(item));
      const prize = eggPrize(state.inventory.length, item.shopId);
      stall.hatch(
        item,
        () => prize,
        () => {
          store.buy(specFor(prize));
          stall.show(prize);
          playPurchaseChime();
        },
        () => playSurpriseChime(),
      );
      return;
    }
    stall.handOver(item, () => {
      const bought = store.buy(specFor(item));
      if (bought.outcome === 'refused') return;
      if (bought.outcome === 'eaten') {
        eating.start(bought.id);
        // Seen to the last bite.
        stall.show(item, eating.seconds);
        return;
      }
      // On her head at once: she can see it, and it is what a hat is for.
      if (bought.outcome === 'kept' && item.kind === 'hat') store.setWornHat(bought.item.uid);
      playPurchaseChime();
      stall.show(item);
    });
  }

  private closeUi(by?: Actor): void {
    this.panelOf(by)?.close();
    const hers = by ? this.others.get(by) : null;
    hers?.give?.();
    if (hers) hers.give = null;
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
  private buy(itemId: string, by?: Actor): void {
    const item = shopItem(itemId);
    if (!item) return;
    const store = this.storeOf(by);

    if (item.kind === 'pet') {
      this.inviteOne(item, by);
      return;
    }

    const bought = store.buy(specFor(item));
    if (bought.outcome === 'refused') return;
    if (bought.outcome === 'eaten') {
      // The panel comes down first. It covers most of the screen, and a park
      // that is paused behind it runs on `dt = 0` (see `Game.tick`) — so
      // leaving it up would hide the one thing the family asked to be shown
      // and freeze the munch under it while the sound played on regardless.
      this.closeUi(by);
      this.bodyOf(by).eating.start(bought.id);
      return;
    }
    playPurchaseChime();
    if (bought.outcome !== 'opened') return;

    // Any egg hatches — the mall's surprise egg, the Reptile House's snake
    // egg — into one of its own shop's prizes. Bought before the hatch is put
    // up, in the same breath: its picture flies to the Cute-o-dex once the
    // panel is closed, so it is still a surprise until the crack.
    const prize = eggPrize(store.get().inventory.length, item.shopId);
    store.buy(specFor(prize));
    this.panelOf(by)?.showSurprise(item, prize, () => playSurpriseChime());
  }

  /**
   * **A pet at a counter is asked, as every pet is** (`world/petInvite/`): the
   * panel comes down, and the one she chose hops out over the counter to her.
   */
  private inviteOne(item: ShopItem, by?: Actor): void {
    const her = this.bodyOf(by);
    const { x, y, z } = her.position;
    const counter = by && by.index > 0 ? this.others.get(by)?.counter : this.counter;
    const from = counter ?? { x: x + Math.sin(her.facing) * 1.4, z: z + Math.cos(her.facing) * 1.4 };
    if (this.askToCome(item, new Vector3(from.x, y + 0.6, from.z), by)) this.closeUi(by);
  }

  private askToCome(item: ShopItem, from: Vector3, by?: Actor): boolean {
    // A second child with no scene of her own (a headless park, a check's stand-in): hers at once,
    // paid for, and it walks with her from the counter. With one, it is asked below as player one's is.
    const second = by !== undefined && by.index > 0;
    if (second && !hasOwnScene(by)) {
      const joined = by.store.invitePet(specFor(item), item.price);
      if (joined) {
        by.store.petArrived();
        playPurchaseChime();
      }
      return joined !== null;
    }
    const handle = item.model() as CreatureHandle | null;
    if (!handle) {
      // Asked as soon as it can be drawn.
      whenHere(item).then(
        (made) => {
          (made as CreatureHandle).dispose?.();
          this.askToCome(item, from, by);
        },
        (error: unknown) => console.error(`Land of Good Places: ${item.displayName} did not load`, error),
      );
      return true;
    }
    const guest: PetGuest = { spec: specFor(item), price: item.price, handle, from };
    // Player one's scene has the whole screen (`Game.invites`); a second child's is her own, in her own half (`session/sessionInvites.ts`).
    if (second ? askedBy(guest, by) : this.invite(guest)) return true;
    handle.dispose?.();
    return false;
  }
}

/** What is a second child's own in the shops. */
interface Hers {
  /** What is in her hand. */
  readonly carried: CarriedItem;
  /** The model it was last hung on: a wardrobe rebuilds her, and it is hung again on the new one. */
  model: Player['model'];
  /** Her own screens: her panels' buttons and a stall's shot, from her own controls. Null until she has her own actions. */
  screens: OwnScreens | null;
  /** Her own list panel, in her part of the screen: made the first time she opens one. */
  panel: ShopPanel | null;
  /** The middle of the counter her open panel is for. */
  counter: { readonly x: number; readonly z: number } | null;
  /** Gives her controls back to the park ({@link ActorScreen.takeControls}), while her panel has them. */
  give: (() => void) | null;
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


