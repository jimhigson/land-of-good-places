import type { Group } from 'three';
import { damp } from '../../../core/mathUtils';
import { PALETTE } from '../../../core/palette';
import { ART } from '../../../art/style/artPalette';
import { createKeeper, type KeeperHandle } from '../../../art/models/keeper';
import { gameStore } from '../../../state';
import {
  SHOP_RECESS_DEPTH,
  SHOP_SCALE,
  SHOP_STAND_Z,
  SHOP_UNITS,
  deckY,
  shopHasForecourt,
  shopLocalToBuilding,
  worldX,
  worldZ,
  type ShopUnitDefinition,
} from '../layout';
import type { ShopUnits } from '../ShopUnits';
import { buildKiosk } from './kiosk';
import { buildFitout, type Fitout } from './fitouts';
import { KEEPER_AT, MallStall, type StallServer } from './MallStall';
import { isDrawn } from '../../../core/drawn';
import type { Player } from '../../../entities/Player';
import type { InteractZone } from '../../interact';
import { joinedGood } from './goods';
import { itemsForShop, rainbowFlossAvailable, type ShopId, type ShopItem } from './catalogue';
import { SpeechBubble } from '../../../ui/SpeechBubble';
import type { IconName } from '../../../core/icons';

/**
 * The seven fitted-out shops.
 *
 * {@link ShopUnits} owns the empty alcoves; this owns what is in them. Each unit
 * gets the shared kiosk shell (counter, shelves, awning), its own stock on the
 * shelves, and a shopkeeper behind the counter. The name board that used to
 * hang off the awning is gone — the shop's own goods say what it is, and its
 * chip, which names those goods ("Toys", "Pets"), does the rest (see
 * `building/interactZones.ts` and `sells` in `layout.ts`).
 *
 * **Drawn with the floor they stand on, and not moved while it is not drawn**
 * (`isDrawn`). A `setVisibleDeck` used to show each deck's stock as she came to
 * it; when the floors were split apart nothing called it any more, and all
 * seven counters stood bare. What it costs is kept down by joining each good
 * into a mesh or two (`goods.ts`).
 *
 * The goods themselves, and how she is served, are `MallStall.ts`'s.
 */

/**
 * Where a child stands to be served, in unit-local metres.
 *
 * **Defined in `layout.ts` now, and re-exported from here** so every existing
 * importer is unaffected. It moved because the market's aisle width is derived
 * from it — see its declaration for why that could not be done from a copy.
 */
export { SHOP_STAND_Z };
/** How close to that spot counts as "at the counter". Scaled the same way. */
export const SHOP_REACH = 2.2 * SHOP_SCALE;

export interface ShopStand {
  /**
   * Any shop the catalogue sells for — the castle's seven `ShopId`s here, and
   * the Reptile House's two stands (`reptileHouse/stall.ts`), which
   * `World.shopStands()` pools with these for `Shopping.openShopById`.
   */
  readonly id: ShopItem['shopId'];
  readonly title: string;
  /** The shop's emoji, from `SHOP_UNITS` — the same one on its name board. */
  readonly glyph: IconName;
  readonly greeting: string;
  readonly accent: number;
  readonly deck: number;
  /** World position of the spot in front of the counter. */
  readonly x: number;
  readonly z: number;
  /** World height of the deck it is on. */
  readonly y: number;
}

interface FittedShop {
  readonly unit: ShopUnitDefinition;
  readonly detail: Group;
  readonly fitout: Fitout;
  readonly stall: MallStall;
  readonly keeper: KeeperHandle;
  readonly seed: number;
}

/** A line of patter and a keeper's colours for each shop. */
interface Skin {
  readonly greeting: string;
  readonly apron: number;
  readonly hair: number;
  readonly skin: number;
  /** Something of the stall's own that they have on. */
  readonly wears?: string;
}

const SKINS: Readonly<Record<ShopId, Skin>> = {
  toy: {
    greeting: 'Welcome to my toy stall! Choose one you like.',
    apron: PALETTE.markerSky,
    hair: PALETTE.hair,
    skin: PALETTE.skin,
  },
  balloon: {
    greeting: 'Welcome! Which balloon would you like?',
    apron: PALETTE.markerLemon,
    hair: ART.ripikaTip,
    skin: ART.biscuitMuzzle,
  },
  candyFloss: {
    greeting: 'Welcome! Choose your candy floss.',
    apron: PALETTE.markerMint,
    hair: PALETTE.markerLilac,
    skin: ART.corgiTanDark,
  },
  iceCream: {
    greeting: 'Welcome! Which ice cream would you like?',
    apron: PALETTE.markerPink,
    hair: ART.ripikaTip,
    skin: PALETTE.skin,
  },
  hat: {
    greeting: 'Welcome to my hat stall! Try one on.',
    apron: PALETTE.markerSky,
    hair: PALETTE.flowerYellow,
    skin: ART.biscuitMuzzle,
    wears: 'hat.puff',
  },
  stickerPet: {
    greeting: 'Welcome! Who would you like to take home?',
    apron: PALETTE.markerLilac,
    hair: PALETTE.hair,
    skin: ART.corgiTanDark,
  },
  surpriseEgg: {
    greeting: 'Welcome! What is inside? Nobody knows!',
    apron: PALETTE.blossomPink,
    hair: PALETTE.markerMint,
    skin: PALETTE.skin,
  },
};

/**
 * Takes a shop's contents out of the shadow pass altogether.
 *
 * Two reasons, and the second one is a trap worth knowing about:
 *
 * 1. The art assets are authored as free-standing park objects, so every solid
 *    part of them casts — quite right for RiPika running about the garden, quite
 *    wrong for a 40 cm RiPika on a shelf inside a shell that already drops a
 *    deep shadow across the whole floor plate.
 * 2. **Under `VSMShadowMap`, `receiveShadow` costs a shadow-pass draw call too.**
 *    three.js renders receivers as well as casters into a VSM shadow map, so the
 *    house convention of "castShadow = false, receiveShadow = true" for interior
 *    fittings still draws everything twice. Measured on the balloon shop: 82
 *    meshes, 124 draw calls with `receiveShadow`, 82 without.
 *
 * Nothing inside a kiosk casts a shadow, so nothing inside one has anything to
 * receive but the building's own — which the toon ramp and the interior lift
 * already stand in for.
 */
function leaveTheShadowPass(root: Group): void {
  root.traverse((object) => {
    const mesh = object as {
      isMesh?: boolean;
      isInstancedMesh?: boolean;
      castShadow?: boolean;
      receiveShadow?: boolean;
    };
    if (!mesh.isMesh && !mesh.isInstancedMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  });
}

export class Shops {
  readonly stands: readonly ShopStand[];
  /** Whichever shopkeeper is talking. */
  readonly bubble = new SpeechBubble({ id: 'shopkeeper-says', item: '', kind: 'actionFeedback' }, PALETTE.markerPink, { overScenery: true });

  private readonly shops: FittedShop[] = [];
  private server: StallServer | null = null;
  private rainbowOn = false;

  constructor(units: ShopUnits) {
    const stands: ShopStand[] = [];

    for (const unit of SHOP_UNITS) {
      const skin = SKINS[unit.id as ShopId];
      if (!skin) continue;

      const anchor = units.getGroup(unit.id);
      const kiosk = buildKiosk(unit);
      leaveTheShadowPass(kiosk.group);
      anchor.add(kiosk.group);

      const fitout = buildFitout(unit.id);
      const detail = fitout.detail;
      detail.name = `shop-detail:${unit.id}`;

      const worn = itemsForShop(unit.id as ShopId).find((item) => item.id === skin.wears);
      const keeper = createKeeper({ colour: skin.apron, hair: skin.hair, skin: skin.skin, ...(worn && { hat: joinedGood(worn.model().root) }) });
      keeper.root.position.set(KEEPER_AT.x, KEEPER_AT.y, KEEPER_AT.z);
      detail.add(keeper.root);

      const stall = new MallStall(unit, detail, { keeper, words: skin.greeting, bubble: this.bubble }, () => this.server);
      leaveTheShadowPass(detail);
      anchor.add(detail);
      // Gone, not hidden: this unit has a real shop in it now and the empty-unit
      // counter and awning behind the kiosk are never seen again. See
      // ShopUnits.discardPlaceholder — seven coplanar seams (#472) and seven
      // units of dead geometry.
      units.discardPlaceholder(unit.id);

      this.shops.push({ unit, detail, fitout, stall, keeper, seed: stands.length * 1.7 });

      const [standX, standZ] = shopLocalToBuilding(unit, 0, SHOP_STAND_Z);
      stands.push({
        id: unit.id as ShopId,
        title: unit.title,
        glyph: unit.glyph,
        greeting: skin.greeting,
        accent: unit.accent,
        deck: unit.deck,
        x: worldX(standX),
        z: worldZ(standZ),
        // Recessed shops stand a child SHOP_RECESS_DEPTH lower than the deck
        // around them — the stand point has to agree, or shopAt()'s height
        // check would reject a child standing exactly where the game put them.
        y: deckY(unit.deck) - (shopHasForecourt(unit) ? SHOP_RECESS_DEPTH : 0),
      });
    }

    this.stands = stands;
  }

  /** Who serves: `Shopping`, which owns what taking a thing does. */
  serveWith(server: StallServer): void {
    this.server = server;
    for (const { stall } of this.shops) stall.refresh();
  }

  attachPlayer(player: Player): void {
    for (const { stall } of this.shops) stall.attachPlayer(player);
  }

  mountUi(uiRoot: HTMLElement): void {
    for (const { stall } of this.shops) stall.view.mountUi(uiRoot);
  }

  stall(id: string): MallStall | null {
    return this.shops.find(({ unit }) => unit.id === id)?.stall ?? null;
  }

  get stalls(): readonly MallStall[] {
    return this.shops.map(({ stall }) => stall);
  }

  /** For the checks: who stands behind this counter, and all that is on it. */
  standing(unitId: string): { readonly keeper: KeeperHandle; readonly detail: Group } | undefined {
    return this.shops.find(({ unit }) => unit.id === unitId);
  }

  /** The one she is looking into. */
  get openStall(): MallStall | null {
    for (const { stall } of this.shops) if (stall.view.isOpen) return stall;
    return null;
  }

  /** The goods of {@link openStall}. */
  interactZones(): InteractZone[] {
    return this.openStall?.view.zones() ?? [];
  }

  update(dt: number, elapsed: number): void {
    this.updateRainbowFloss();
    // Whatever is drawn: the way out of one must always answer.
    for (const { stall } of this.shops) stall.update({ dt, elapsed });
    if (!this.shops[0] || !isDrawn(this.shops[0].detail)) return;

    for (const shop of this.shops) {
      shop.fitout.update(dt, elapsed);
      // The keeper sways, looks about and bobs — a shopkeeper standing perfectly
      // still reads as a mannequin, which is the opposite of what a shop wants.
      const t = elapsed + shop.seed;
      shop.keeper.body.rotation.z = Math.sin(t * 1.1) * 0.03;
      const hello = shop.stall.view.helloAge;
      const { head } = shop.keeper;
      // Talking to her: straight at her, with a nod or two.
      head.rotation.y = damp(head.rotation.y, hello === null ? Math.sin(t * 0.6) * 0.35 : shop.stall.towardsCamera, 0.12, dt);
      head.rotation.x = damp(head.rotation.x, hello === null ? 0 : Math.max(0, Math.sin(hello * 6)) * 0.22, 0.05, dt);
      head.rotation.z = Math.sin(t * 1.4) * 0.05;
      shop.keeper.setWalkPhase((t * 0.35) % 1, 0.5);
    }
  }

  /** The shop counter the player is standing at, or null. */
  shopAt(x: number, y: number, z: number): ShopStand | null {
    let best: ShopStand | null = null;
    let bestDistance = SHOP_REACH;
    for (const stand of this.stands) {
      // Height matters: shops sit above one another on different decks, and a
      // counter two floors up is not one you can lean on.
      if (Math.abs(y - stand.y) > 1.6) continue;
      const distance = Math.hypot(x - stand.x, z - stand.z);
      if (distance >= bestDistance) continue;
      best = stand;
      bestDistance = distance;
    }
    return best;
  }

  /**
   * Rare rainbow candy floss: on sale in one short window on some days, so a
   * child has to come back and look. The stand's display follows the catalogue,
   * never the other way round.
   */
  private updateRainbowFloss(): void {
    const world = gameStore.get().world;
    const on = rainbowFlossAvailable(world.dayCount, world.timeOfDay);
    if (on === this.rainbowOn) return;
    this.rainbowOn = on;
    for (const { stall } of this.shops) stall.refresh();
  }
}
