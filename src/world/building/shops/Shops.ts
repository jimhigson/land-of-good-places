import type { ToyBalloons } from '../../../art/models/balloons';
import { Group, Vector3, type Mesh, type Object3D } from 'three';
import { PALETTE } from '../../../core/palette';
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
import { signFaces } from './signFaces';
import { COUNTER_FRONT_Z, FOOTPRINT_HALF } from './stallSizes';
import type * as KioskModule from './kiosk';
import type * as FitoutsModule from './fitouts';
import { KEEPER_LOOKS } from '../../../art/models/keeperLooks';
import { keeperAt, KEEPER_TURN, KEEPER_TURN_WITH_BUNCH, MallStall, type StallServer } from './MallStall';
import { KeeperFace } from '../../KeeperFaces';
import { isDrawn } from '../../../core/drawn';
import type { Player } from '../../../entities/Player';
import type { InteractZone } from '../../interact';
import type { Actor } from '../../players/Actor';
import { BalloonSellersBunch } from './BalloonSellersBunch';
import { joinedGood } from './goods';
import { itemsForShop, rainbowFlossAvailable, type ShopId, type ShopItem } from './catalogue';
import { ShirtStall } from './ShirtStall';
import { SpeechBubble } from '../../../ui/SpeechBubble';
import type { IsoCamera } from '../../../core/IsoCamera';
import type { IconName } from '../../../core/icons';

/**
 * The seven fitted-out shops.
 *
 * {@link ShopUnits} owns the empty alcoves; this owns what is in them. Each unit
 * gets its own stock and a shopkeeper; the stall round them comes with the
 * castle's interior ({@link Shops.furnish}). The name board that used to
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
  /** Painted at the park's start, and put on its sign when that stands. */
  readonly faces: readonly Mesh[];
  readonly stall: MallStall;
  readonly keeper: KeeperHandle;
  readonly seed: number;
}

/** What each shop's keeper says and has with them. */
interface Skin {
  readonly greeting: string;
  /** Something of the stall's own that they have on. */
  readonly wears?: string;
  /** They hold a big bunch of balloons. */
  readonly holdsBunch?: true;
}

const SKINS: Readonly<Record<ShopId, Skin>> = {
  toy: {
    greeting: 'Welcome to my toy stall! Choose one you like.',
  },
  balloon: {
    greeting: 'Welcome! Which balloon would you like?',
    holdsBunch: true,
  },
  candyFloss: {
    greeting: 'Welcome! Choose your candy floss.',
  },
  iceCream: {
    greeting: 'Welcome! Which ice cream would you like?',
  },
  hat: {
    greeting: 'Welcome to my hat stall! Try one on.',
    wears: 'hat.puff',
  },
  stickerPet: {
    greeting: 'Welcome! Who would you like to take home?',
  },
  surpriseEgg: {
    greeting: 'Welcome! What is inside? Nobody knows!',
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
export function leaveTheShadowPass(root: Group): void {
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

/** The balloon seller's bunch, and the hand it is in. */
export class HeldUp {
  readonly bunch: BalloonSellersBunch;
  private readonly keeper: KeeperHandle;
  /** Where the strings end, in the stall's own frame. */
  readonly fist = new Vector3();
  private readonly head = new Vector3();

  constructor(keeper: KeeperHandle) {
    this.keeper = keeper;
    this.find();
    this.bunch = new BalloonSellersBunch(this.fist, this.head);
  }

  update(dt: number, elapsed: number, player: Player | null): void {
    if (!isDrawn(this.bunch.group)) return;
    this.find();
    const away = player ? this.bunch.group.getWorldPosition(_at).distanceTo(player.position) : 0;
    this.bunch.update(dt, elapsed, away);
  }

  /** In the stall's own frame, a step up from the seller's root at a time: nothing above that moves. */
  private find(): void {
    const { root, body, head } = this.keeper;
    this.fist.copy(this.keeper.handUp!);
    this.head.copy(head.position);
    for (let node: Object3D | null = body; node; node = node.parent) {
      node.updateMatrix();
      this.fist.applyMatrix4(node.matrix);
      this.head.applyMatrix4(node.matrix);
      if (node === root) break;
    }
  }
}

const _at = new Vector3();

export class Shops {
  readonly stands: readonly ShopStand[];
  /** Whichever shopkeeper is talking. */
  readonly bubble = new SpeechBubble({ id: 'shopkeeper-says', item: '', kind: 'actionFeedback' }, PALETTE.markerPink, { overScenery: true });

  /** Where she draws her own. */
  readonly shirts: ShirtStall;

  /** Where each shopkeeper looks. */
  readonly keeperFaces: KeeperFace[] = [];

  private readonly shops: FittedShop[] = [];
  private readonly fitouts: FitoutsModule.Fitout[] = [];
  private server: StallServer | null = null;
  private rainbowOn = false;
  /** The balloon seller's bunch. */
  held: HeldUp | null = null;
  private player: Player | null = null;

  constructor(units: ShopUnits) {
    const stands: ShopStand[] = [];

    for (const unit of SHOP_UNITS) {
      const skin = SKINS[unit.id as ShopId];
      if (!skin) continue;

      const anchor = units.getGroup(unit.id);
      const detail = new Group();
      detail.name = `shop-detail:${unit.id}`;

      const worn = itemsForShop(unit.id as ShopId).find((item) => item.id === skin.wears);
      const hat = worn?.model();
      const keeper = createKeeper({ look: KEEPER_LOOKS[unit.id as ShopId], speaks: true, leftHandUp: skin.holdsBunch ?? false, ...(hat && { hat: joinedGood(hat.root) }) });
      const at = keeperAt(unit.id);
      keeper.root.position.copy(at);
      // They are in metres, and their stall is not.
      keeper.root.scale.setScalar(at.tall / SHOP_SCALE);
      detail.add(keeper.root);

      const held = skin.holdsBunch ? new HeldUp(keeper) : null;
      if (held) {
        this.held = held;
        detail.add(held.bunch.group);
      }
      const stall = new MallStall(unit, detail, { keeper, words: skin.greeting, bubble: this.bubble, holds: held?.bunch ?? null }, () => this.server);
      this.keeperFaces.push(
        new KeeperFace({
          ...keeper,
          front: (COUNTER_FRONT_Z - at.z) * SHOP_SCALE,
          turn: skin.holdsBunch ? KEEPER_TURN_WITH_BUNCH : KEEPER_TURN,
          serving: () => stall.view.isOpen,
          handing: () => stall.busy,
          helloAge: () => stall.view.helloAge,
          saying: () => stall.view.saying,
          towardsCamera: () => stall.towardsCamera,
        }),
      );
      leaveTheShadowPass(detail);
      anchor.add(detail);

      this.shops.push({ unit, detail, faces: signFaces(unit), stall, keeper, seed: stands.length * 1.7 });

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
    this.shirts = new ShirtStall(units, this.bubble);
    this.keeperFaces.push(this.shirts.face);
  }

  /**
   * Stands the stalls themselves round their goods: with the castle's interior
   * (`castleInterior.ts`), since their model is fetched as she comes to the
   * castle, not at the park's start.
   */
  furnish({ buildKiosk, buildUnder }: Pick<typeof KioskModule, 'buildKiosk' | 'buildUnder'>, { buildFitout }: Pick<typeof FitoutsModule, 'buildFitout'>, toys: ToyBalloons): void {
    this.held?.bunch.furnish(toys);
    for (const { unit, detail, faces, stall } of this.shops) {
      stall.furnish();
      const kiosk = buildKiosk(unit, faces);
      leaveTheShadowPass(kiosk);
      detail.parent!.add(kiosk);
      if (stall.under.length > 0) stall.standOn(buildUnder(unit, stall.under));
      const fitout = buildFitout(unit.id);
      detail.add(fitout.detail);
      this.fitouts.push(fitout);
      leaveTheShadowPass(detail);
    }
  }

  /** Who serves: `Shopping`, which owns what taking a thing does. */
  serveWith(server: StallServer): void {
    this.server = server;
    for (const { stall } of this.shops) stall.refresh();
  }

  attachPlayer(player: Player): void {
    this.player = player;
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
  /** The stall `by` is looking into (player one where none is named), or null. Two children may each be at one. */
  openStallOf(by?: Actor | null): MallStall | null {
    for (const { stall } of this.shops) if (stall.view.serves(by)) return stall;
    return null;
  }

  interactZones(by?: Actor): InteractZone[] {
    return this.openStallOf(by)?.view.zones(by) ?? [];
  }

  update(dt: number, elapsed: number, camera: IsoCamera): void {
    this.updateRainbowFloss();
    // Whatever is drawn: the way out of one must always answer.
    for (const { stall } of this.shops) stall.update({ dt, elapsed });
    if (!this.shops[0] || !isDrawn(this.shops[0].detail)) return;
    this.shirts.update(dt, elapsed, this.openStall === null ? this.player : null, camera);

    for (const fitout of this.fitouts) fitout.update(dt, elapsed);
    for (const shop of this.shops) {
      // The keeper sways and bobs — a shopkeeper standing perfectly
      // still reads as a mannequin, which is the opposite of what a shop wants.
      const t = elapsed + shop.seed;
      shop.keeper.body.rotation.z = Math.sin(t * 1.1) * 0.03;
      shop.keeper.head.rotation.z = Math.sin(t * 1.4) * 0.05;
      shop.keeper.setWalkPhase((t * 0.35) % 1, 0.5);
    }
    this.held?.update(dt, elapsed, this.player);
  }

  /** Where to be instead, for one who is where a stall stands: children go round the mall before the stalls are in it. */
  outOfAStall({ x, y, z }: Vector3): Pick<ShopStand, 'x' | 'y' | 'z'> | null {
    const at = this.shops.findIndex(({ detail }) => {
      const here = detail.worldToLocal(_at.set(x, y, z));
      return Math.abs(here.x) < FOOTPRINT_HALF && here.z > -0.6 && here.z < FOOTPRINT_HALF && Math.abs(here.y) < 1; // flat-ok: in the stall's own frame
    });
    return this.stands[at] ?? (this.shirts.standsOn(_at.set(x, y, z)) ? this.shirts.stand : null);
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
