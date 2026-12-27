import { BoxGeometry, CylinderGeometry, Group, Mesh, Vector3, type Box3, type BufferGeometry } from 'three';
import { toonMaterial } from '../../../art/style/materials';
import { PALETTE } from '../../../core/palette';
import { TALLEST_CHILD_HEIGHT } from '../../../art/models/kid';
import { STRING_LENGTH } from '../../../art/models/balloons';
import { PLAYER_RADIUS } from '../../../core/constants';
import { DEG } from '../../../core/mathUtils';
import { screenBasis3D } from '../../../core/screenBasis';
import type { FrameContext } from '../../../core/types';
import type { Player } from '../../../entities/Player';
import type { ZoneAction } from '../../interact';
import { StallView, type StallThing } from '../../StallView';
import { SHOP_SCALE_XZ, shopScaleY, type ShopUnitDefinition } from '../layout';
import { itemsForShop, type ShopId, type ShopItem } from './catalogue';
import { boxOf, joinedGood, ownedTick } from './goods';
import { COUNTER_BOARD_THICKNESS, COUNTER_BOARD_Y, COUNTER_HALF_WIDTH, COUNTER_Z, SHELF_Z } from './stallShape';

/**
 * **One of the mall's stalls, looked into** (`StallView.ts`, as the key ring
 * stand is): everything the catalogue sells there stands on its counter, so
 * what she can see is what she can have.
 *
 * Here is where each good stands, and how one gets from the counter to her.
 * What taking one *does* is `Shopping.ts`'s.
 *
 * In real metres, in the unit's own frame: +Z out to the customer. The stage
 * the kiosk is built in is squeezed sideways (`SHOP_SCALE_XZ`), which would
 * squeeze a teddy.
 */

/** The top of the counter's board. */
const BOARD_TOP = COUNTER_BOARD_Y + COUNTER_BOARD_THICKNESS / 2;
const COUNTER_FRONT = COUNTER_Z * SHOP_SCALE_XZ;
/** The board behind it (`kiosk.ts`'s `SHELF_Y`, and half its thickness). */
const SHELF_TOP = 0.765;
const SHELF = SHELF_Z * SHOP_SCALE_XZ;

/** A row of goods: how many, where, and the most each may be. */
interface Row {
  readonly count: number;
  /** The middle of the row, along the counter. */
  readonly x: number;
  /** What they stand on. */
  readonly y: number;
  readonly z: number;
  /** From one to the next, middle to middle. */
  readonly apart: number;
  readonly tallest: number;
  readonly widest: number;
  /** Stood on stands of their own, or a strip of grass, this high off what is under them. */
  readonly on?: { readonly what: 'stands' | 'grass'; readonly high: number };
}

/** The shopkeeper's end of the counter is the left; the goods have the rest. */
const ROWS: Readonly<Record<ShopId, readonly Row[]>> = {
  toy: [{ count: 4, x: 0.2, y: BOARD_TOP, z: COUNTER_FRONT + 0.06, apart: 0.46, tallest: 0.58, widest: 0.42 }],
  // On their strings, tied down behind the counter, so it is the balloons that fill the picture.
  balloon: [{ count: 3, x: 0.2, y: BOARD_TOP - 0.55, z: 0.42, apart: 0.65, tallest: STRING_LENGTH + 0.8, widest: 0.6 }],
  candyFloss: [{ count: 3, x: 0.35, y: BOARD_TOP, z: COUNTER_FRONT + 0.06, apart: 0.56, tallest: 0.7, widest: 0.52 }],
  iceCream: [{ count: 4, x: 0.2, y: BOARD_TOP, z: COUNTER_FRONT + 0.18, apart: 0.46, tallest: 0.68, widest: 0.43 }],
  hat: [
    { count: 4, x: 0.2, y: BOARD_TOP + 0.08, z: COUNTER_FRONT + 0.1, apart: 0.47, tallest: 0.36, widest: 0.45, on: { what: 'stands', high: 0.08 } },
    { count: 4, x: 0.2, y: BOARD_TOP + 0.4, z: SHELF, apart: 0.47, tallest: 0.36, widest: 0.45, on: { what: 'stands', high: BOARD_TOP + 0.4 - SHELF_TOP } },
  ],
  stickerPet: [
    { count: 3, x: 0.22, y: BOARD_TOP + 0.38, z: SHELF, apart: 0.58, tallest: 0.4, widest: 0.5, on: { what: 'grass', high: 0.12 } },
    { count: 3, x: 0.22, y: BOARD_TOP + 0.12, z: COUNTER_FRONT - 0.04, apart: 0.58, tallest: 0.44, widest: 0.5, on: { what: 'grass', high: 0.12 } },
  ],
  surpriseEgg: [{ count: 1, x: -0.03, y: BOARD_TOP, z: COUNTER_FRONT + 0.06, apart: 0, tallest: 0.52, widest: 0.5 }],
};
/** Air past each end of the goods in the picture, so the last one is well inside it. */
const PAST_THE_ENDS = 0.12;
/**
 * Where the shopkeeper stands, in the unit's own squeezed frame: behind the
 * counter at its left end, high enough to look over it.
 */
export const KEEPER_AT = { x: -1.18, y: 0.42, z: 0.45 } as const;
/** Her head, for the shot: its middle over her feet, and its half across. */
const KEEPER_HEAD = { high: 1.12, half: 0.28 } as const;

/** How she is looked at with the counter: square on, low enough to see under the roof. */
const PITCH_DEGREES = 9;
const DISTANCE = 7;
/** Beyond the end of the counter: her round, and air. */
const STAND_X = COUNTER_HALF_WIDTH * SHOP_SCALE_XZ + PLAYER_RADIUS + 0.16;

/** A good's way from the counter to her, seconds, and how high it hops. */
const HAND_OVER_SECONDS = 0.75;
const HAND_OVER_HOP = 0.45;
/** An egg's wobble before it hatches, and how long what was in it is held up to be seen. */
const HATCH_SECONDS = 1.1;
const PRIZE_SECONDS = 1.5;
/** A fresh one comes up in the gap. */
const RESTOCK_SECONDS = 0.35;
const SHAKE_SECONDS = 0.4;

interface Good extends StallThing {
  readonly item: ShopItem;
  /** The joined model, at the size it stands. */
  readonly drawn: Group;
  readonly tick: Mesh;
}

/** What a stall asks before it says anything about a good. */
export interface StallServer {
  /** What pressing it does, or nothing. */
  actions(stall: MallStall, item: ShopItem): readonly ZoneAction[];
  onSale(item: ShopItem): boolean;
  owns(item: ShopItem): boolean;
}

/** Something on its way to her. */
interface HandOver {
  readonly copy: Group;
  readonly from: Vector3;
  readonly fromScale: number;
  readonly toScale: number;
  readonly high: boolean;
  readonly then: () => void;
  time: number;
}

/** What a row stands on: a post and a foot for each hat, or one strip of grass for the pets. */
function addUnder(to: Group, row: Row, { what, high }: NonNullable<Row['on']>): void {
  const part = (geometry: BufferGeometry, colour: number, x: number, y: number): void => {
    const mesh = new Mesh(geometry, toonMaterial(colour));
    mesh.position.set(x, y, row.z);
    to.add(mesh);
  };
  if (what === 'grass') {
    part(new BoxGeometry(row.count * row.apart + 0.04, high, 0.42), PALETTE.grassLight, row.x, row.y - high / 2);
    // On the shelf, a crate under the grass brings it up to where it can be seen.
    const crate = row.y - high - SHELF_TOP;
    if (row.z === SHELF) part(new BoxGeometry(row.count * row.apart, crate, 0.32), PALETTE.wood, row.x, SHELF_TOP + crate / 2);
    return;
  }
  for (let i = 0; i < row.count; i += 1) {
    const x = row.x + (i - (row.count - 1) / 2) * row.apart;
    // Up into the hat, which is hollow.
    part(new CylinderGeometry(0.028, 0.028, high + 0.05, 8), PALETTE.woodDark, x, row.y - high / 2 + 0.025);
    part(new CylinderGeometry(0.1, 0.12, 0.04, 10), PALETTE.markerLilac, x, row.y - high + 0.02);
  }
}

export class MallStall {
  readonly view: StallView<Good>;
  readonly unit: ShopUnitDefinition;

  /** Real metres: the stage's squeeze undone. */
  private readonly root = new Group();
  private goods: Good[] = [];
  private composed = false;
  private player: Player | null = null;
  private readonly server: () => StallServer | null;

  private handing: HandOver | null = null;
  private hatching: { readonly good: Good; readonly then: () => void; time: number } | null = null;
  private shaking: { readonly good: Good; time: number } | null = null;
  private restocking: { readonly good: Good; time: number } | null = null;
  private readonly scratch = new Vector3();

  constructor(unit: ShopUnitDefinition, detail: Group, server: () => StallServer | null) {
    this.unit = unit;
    this.server = server;
    this.root.name = `goods:${unit.id}`;
    this.root.scale.set(1 / SHOP_SCALE_XZ, 1 / shopScaleY(unit), 1 / SHOP_SCALE_XZ);
    detail.add(this.root);
    this.stock();

    const yawDegrees = unit.yaw / DEG;
    this.view = new StallView<Good>({
      group: this.root,
      basis: screenBasis3D(unit.yaw, PITCH_DEGREES * DEG),
      pose: { yawDegrees, pitchDegrees: PITCH_DEGREES, distance: DISTANCE },
      margin: 0.11,
      // Small: a good is picked by its own box, and this only fills in round it.
      pickRadius: 0.08,
      holding: `the ${unit.title} counter`,
      closeLabel: `Close the ${unit.title}`,
      verb: 'Collect',
      // To the camera, with what she has been given in front of her.
      showFacing: unit.yaw,
      closeUp: { leastAcross: 1.7, apart: 0.5 },
      actions: (good) => this.server()?.actions(this, good.item) ?? [],
      onOpen: () => this.compose(),
      onClose: () => this.finish(),
    });
  }

  attachPlayer(player: Player): void {
    this.player = player;
    this.view.attachPlayer(player);
  }

  /** Something is on its way to her, or hatching. */
  get busy(): boolean {
    return this.handing !== null || this.hatching !== null;
  }

  /** Where a good stands, in the world. */
  whereIs(item: ShopItem, out: Vector3): Vector3 {
    const good = this.good(item);
    return out.set(good.x, good.y, good.z);
  }

  /**
   * It leaves the counter, hops over to her, and `then` she has it. A set path,
   * not a throw: it must land in her hand every time.
   */
  handOver(item: ShopItem, then: () => void): void {
    const good = this.good(item);
    this.fly(good.drawn, good.root.position, item, then);
    good.drawn.visible = false;
    this.restocking = { good, time: -HAND_OVER_SECONDS };
  }

  /** It wobbles, cracks, and `prize` comes out, is held up to be seen, and goes to her. */
  hatch(item: ShopItem, prize: () => ShopItem, then: () => void, cracked: () => void): void {
    const good = this.good(item);
    this.hatching = {
      good,
      time: 0,
      then: () => {
        const won = prize();
        const model = joinedGood(won.model().root);
        const box = boxOf(model);
        const scale = 0.42 / Math.max(box.max.y - box.min.y, box.max.x - box.min.x); // flat-ok: the model's own frame
        model.scale.setScalar(scale);
        // Its middle where the egg's was, whatever its own origin.
        model.position.y = -((box.max.y + box.min.y) / 2) * scale; // flat-ok: the model's own frame
        cracked();
        this.view.say(won.displayName);
        this.view.sparkle(good.root.position);
        this.fly(model, good.root.position, won, then, PRIZE_SECONDS);
        good.drawn.visible = false;
        this.restocking = { good, time: -HAND_OVER_SECONDS - PRIZE_SECONDS };
      },
    };
  }

  /** "Not that one": it shakes where it stands. */
  shake(item: ShopItem): void {
    this.shaking = { good: this.good(item), time: 0 };
  }

  /** The ticks, and what is out today. Asked as she looks in, and after each thing. */
  refresh(): void {
    const server = this.server();
    for (const good of this.goods) {
      good.root.visible = server?.onSale(good.item) ?? !good.item.rare;
      good.tick.visible = this.view.isOpen && (server?.owns(good.item) ?? false);
    }
  }

  update(context: Pick<FrameContext, 'dt' | 'elapsed'>): void {
    this.view.update(context);
    if (!this.view.isOpen) return;
    const { dt, elapsed } = context;
    this.goods.forEach((good, i) => {
      good.drawn.rotation.set(0, Math.sin(elapsed * 0.9 + i * 1.3) * 0.22, 0);
    });
    this.updateHatching(dt);
    this.updateHandOver(dt);
    if (this.shaking) {
      this.shaking.time += dt;
      const t = this.shaking.time / SHAKE_SECONDS;
      this.shaking.good.drawn.rotation.z = t < 1 ? Math.sin(t * Math.PI * 6) * 0.2 * (1 - t) : 0;
      if (t >= 1) this.shaking = null;
    }
    if (this.restocking) {
      const { good } = this.restocking;
      this.restocking.time += dt;
      const t = Math.min(1, this.restocking.time / RESTOCK_SECONDS);
      good.drawn.visible = t > 0;
      if (t > 0) good.root.scale.setScalar(t * (1 + Math.sin(t * Math.PI) * 0.25));
      if (t >= 1) this.restocking = null;
    }
  }

  // -------------------------------------------------------------- internals

  private good(item: ShopItem): Good {
    const good = this.goods.find((one) => one.item.id === item.id);
    if (!good) throw new Error(`MallStall: ${item.id} is not on ${this.unit.id}'s counter`);
    return good;
  }

  private fly(model: Group, at: Vector3, item: ShopItem, then: () => void, wait = 0): void {
    const copy = model.clone();
    copy.rotation.set(0, 0, 0);
    copy.position.add(at);
    this.root.add(copy);
    this.handing = {
      copy,
      from: copy.position.clone(),
      fromScale: copy.scale.x,
      toScale: item.heldScale,
      high: item.kind === 'jetpack',
      then,
      time: -wait,
    };
  }

  private updateHatching(dt: number): void {
    const egg = this.hatching;
    if (!egg) return;
    egg.time += dt;
    const t = egg.time / HATCH_SECONDS;
    egg.good.drawn.rotation.z = Math.sin(egg.time * 26) * 0.22 * Math.min(1, t * 1.6);
    if (t < 1) return;
    egg.good.drawn.rotation.z = 0;
    this.hatching = null;
    egg.then();
  }

  private updateHandOver(dt: number): void {
    const one = this.handing;
    if (!one) return;
    const waiting = one.time < 0;
    one.time += dt;
    if (waiting && one.time < 0) {
      // Held up where it hatched.
      const up = Math.min(1, (one.time + PRIZE_SECONDS) / 0.3);
      one.copy.position.set(one.from.x, one.from.y + up * 0.08, one.from.z);
      one.copy.scale.setScalar(one.fromScale * up);
      one.copy.rotation.y = Math.sin(one.time * 3) * 0.5;
      return;
    }
    this.view.drawBack();
    const t = Math.min(1, one.time / HAND_OVER_SECONDS);
    const eased = t * t * (3 - 2 * t);
    const to = this.herHand(one.high);
    one.copy.position.lerpVectors(one.from, to, eased);
    one.copy.position.y += Math.sin(t * Math.PI) * HAND_OVER_HOP;
    one.copy.scale.setScalar(one.fromScale + (one.toScale - one.fromScale) * eased);
    if (t >= 1) this.finish();
  }

  /** Whatever was on its way is hers now: it arrived, or she left before it did. */
  private finish(): void {
    if (this.hatching) {
      const { then, good } = this.hatching;
      this.hatching = null;
      good.drawn.rotation.z = 0;
      then();
    }
    const one = this.handing;
    this.handing = null;
    if (one) {
      one.copy.removeFromParent();
      one.then();
    }
    if (!this.view.isOpen) {
      for (const good of this.goods) {
        good.drawn.visible = true;
        good.drawn.rotation.set(0, 0, 0);
        good.root.scale.setScalar(1);
      }
      this.restocking = null;
      this.shaking = null;
    }
    this.refresh();
  }

  /** Her hand, or her back, in the stall's frame. */
  private herHand(back: boolean): Vector3 {
    const player = this.player;
    if (!player) return this.scratch.set(STAND_X, 1, COUNTER_FRONT);
    if (back) this.scratch.copy(player.position).setY(player.position.y + 1.1);
    else player.model.holdAnchor.getWorldPosition(this.scratch);
    return this.root.worldToLocal(this.scratch);
  }

  /** Stands every good the catalogue sells here on its row. */
  private stock(): void {
    const items = itemsForShop(this.unit.id as ShopId);
    const rows = ROWS[this.unit.id as ShopId];
    let next = 0;
    for (const row of rows) {
      for (let i = 0; i < row.count; i += 1) {
        const item = items[next];
        next += 1;
        if (!item) break;
        this.goods.push(this.place(item, row, row.x + (i - (row.count - 1) / 2) * row.apart));
      }
    }
    const under = new Group();
    for (const row of rows) if (row.on) addUnder(under, row, row.on);
    if (under.children.length > 0) this.root.add(joinedGood(under));
    // One with nowhere to stand could not be had at all.
    if (next !== items.length) throw new Error(`MallStall: ${this.unit.id} sells ${items.length} things and has room for ${next}`);
  }

  private place(item: ShopItem, row: Row, x: number): Good {
    const drawn = joinedGood(item.model().root);
    const box: Box3 = boxOf(drawn);
    const size = box.getSize(new Vector3());
    const scale = Math.min(row.tallest / size.y, row.widest / Math.max(size.x, size.z));
    drawn.scale.setScalar(scale);
    // The wrapper is the good's middle, so its zone, its turn and its hop are
    // too; the model hangs from it by its own box, wherever its origin was.
    const middle = box.getCenter(new Vector3()).multiplyScalar(scale);
    for (const mesh of drawn.children) (mesh as Mesh).geometry.translate(-middle.x / scale, -middle.y / scale, -middle.z / scale);
    const root = new Group();
    root.name = `good:${item.id}`;
    root.position.set(x, row.y + (size.y * scale) / 2, row.z);
    root.add(drawn);
    this.root.add(root);
    const tick = ownedTick();
    tick.position.set(x + Math.min(row.apart / 2 - 0.05, (size.x * scale) / 2), row.y + 0.06, row.z + Math.min(0.2, (size.z * scale) / 2 + 0.03));
    tick.visible = false;
    this.root.add(tick);
    const ownBox = box.clone();
    ownBox.min.multiplyScalar(scale).sub(middle);
    ownBox.max.multiplyScalar(scale).sub(middle);
    // What hangs down behind the counter is not in the picture.
    ownBox.min.y = Math.max(ownBox.min.y, BOARD_TOP - root.position.y); // flat-ok: the stall's own frame
    ownBox.min.x -= PAST_THE_ENDS;
    ownBox.max.x += PAST_THE_ENDS;
    // The world parts are filled in by `compose`: the castle's floors are not
    // where they will be until it is built.
    return { item, drawn, tick, root, ownBox, zoneId: `shop-${this.unit.id}:${item.id}`, what: item.displayName, x: 0, y: 0, z: 0, standX: 0, standZ: 0 };
  }

  /** Where everything is, once; then what is out today. */
  private compose(): void {
    if (!this.composed) {
      this.composed = true;
      this.root.updateWorldMatrix(true, true);
      const front = new Vector3();
      this.goods = this.goods.map((good) => {
        const { x, y, z } = good.root.getWorldPosition(new Vector3());
        this.root.localToWorld(front.set(good.root.position.x, 0, COUNTER_FRONT + 1));
        return { ...good, x, y, z, standX: front.x, standZ: front.z };
      });
      const stand = this.root.localToWorld(new Vector3(STAND_X, 0, COUNTER_FRONT + 0.1));
      const towards = this.root.localToWorld(new Vector3(0, 1, COUNTER_FRONT + 1.1));
      const keeper = [-1, 1].map((side) =>
        this.root.localToWorld(new Vector3(KEEPER_AT.x * SHOP_SCALE_XZ + side * KEEPER_HEAD.half, KEEPER_AT.y + KEEPER_HEAD.high, KEEPER_AT.z * SHOP_SCALE_XZ)),
      );
      this.view.compose(this.goods, stand, TALLEST_CHILD_HEIGHT, towards, keeper);
    }
    this.refresh();
  }
}
