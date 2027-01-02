import type { Actor } from '../../players/Actor';
import type { AssetHandle } from '../../../art/style/asset';
import { Group, Matrix4, Mesh, Vector3, type Box3, type Object3D } from 'three';
import type { Turn } from '../../KeeperFaces';
import { KEEPER_HEAD_HEIGHT, type KeeperHandle } from '../../../art/models/keeper';
import { KID_HEAD_HEIGHT, TALLEST_CHILD_HEIGHT } from '../../../art/models/kid';
import { STRING_LENGTH } from '../../../art/models/balloons';
import { levelShape } from '../../../core/detail';
import { isDrawn } from '../../../core/drawn';
import { DEG } from '../../../core/mathUtils';
import { screenBasis3D } from '../../../core/screenBasis';
import type { SpeechBubble } from '../../../ui/SpeechBubble';
import type { FrameContext } from '../../../core/types';
import type { Player } from '../../../entities/Player';
import type { ZoneAction } from '../../interact';
import { turnBetween } from '../../shotPose';
import { draughtAt, type Wind } from '../../wind';
import { StallView, type StallNews, type StallThing } from '../../StallView';
import { catalogueThing, queueIconWarm, thingIcon } from '../../../ui/thingIcon';
import type { StallLook } from '../../StallCamera';
import { PALETTE } from '../../../core/palette';
import { COUNTER_STAND_OFF, GOOD_SEEN, herParts, herSize, pastHer, type SheHas } from '../../stallParts';
import { boxPart, type ShotPart } from '../../stallShot';
import { SHOP_SCALE, type ShopUnitDefinition } from '../layout';
import { itemsForShop, type ShopId, type ShopItem } from './catalogue';
import { RainbowNews } from './rainbowNews';
import { boxOf, joinedGood, ownedTick } from './goods';
import { BALLOON_ROWS, COUNTER_DEPTH, COUNTER_TOP as BOARD_TOP, COUNTER_Z, GRASS, GRASS_AT, HAT_BLOCK, HAT_STEPS, ICE_BOX, TOY_BOX } from './stallSizes';
import type { StallPiece } from '../../../art/models/mallStalls';

/**
 * **One of the mall's stalls, looked into** (`StallView.ts`, as the key ring
 * stand is): everything the catalogue sells there stands on its counter, so
 * what she can see is what she can have.
 *
 * Here is where each good stands, and how one gets from the counter to her.
 * What taking one *does* is `Shopping.ts`'s.
 *
 * In the stall's own metres, `SHOP_SCALE` of the world's: +Z out to the customer.
 */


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
  /** Each on a stand of its own, its foot this far under them. */
  readonly stands?: number;
}

/**
 * The shopkeeper has the end of the counter where she stands, and the goods the
 * rest: from round the other end, as an upright phone looks (`stallShot.ts`),
 * the goods are nearest, and the two of them face them and the camera.
 */
const ROWS: Readonly<Record<ShopId, readonly Row[]>> = {
  // Two and two, the back pair on a step: an upright phone has height to spare, and no width.
  toy: [
    { count: 2, x: -0.56, y: BOARD_TOP, z: 1.32, apart: 0.84, tallest: 0.58, widest: 0.6 },
    { count: 2, x: TOY_BOX.x, y: TOY_BOX.top, z: TOY_BOX.z, apart: 0.72, tallest: 0.6, widest: 0.6 },
  ],
  // On their strings, so it is the balloons that fill the picture.
  balloon: BALLOON_ROWS.map(({ x, z, apart, top }) => ({ count: 2, x, y: top, z, apart, tallest: STRING_LENGTH + 0.92, widest: 0.64 })),
  // The third is not there every day, and must not stand before the shopkeeper's face as they tell of it.
  candyFloss: [{ count: 3, x: -0.85, y: BOARD_TOP, z: COUNTER_Z - 0.1, apart: 0.58, tallest: 0.8, widest: 0.56 }],
  // Two and two, as the toys: in one row the last is behind the third.
  iceCream: [
    { count: 2, x: -0.86, y: BOARD_TOP, z: COUNTER_Z + 0.2, apart: 0.7, tallest: 0.72, widest: 0.5 },
    { count: 2, x: ICE_BOX.x, y: ICE_BOX.top, z: ICE_BOX.z, apart: 0.7, tallest: 0.68, widest: 0.5 },
  ],
  // Up a stand of three steps, for the same reason.
  hat: [
    { count: 3, x: -0.8, y: BOARD_TOP + 0.1, z: 1.36, apart: 0.66, tallest: 0.48, widest: 0.62, stands: 0.1 },
    { count: 3, x: HAT_STEPS[0].x, y: HAT_STEPS[0].top + 0.1, z: HAT_STEPS[0].z, apart: 0.66, tallest: 0.44, widest: 0.62, stands: 0.1 },
    { count: 2, x: HAT_STEPS[1].x, y: HAT_STEPS[1].top + 0.1, z: HAT_STEPS[1].z, apart: 0.7, tallest: 0.43, widest: 0.66, stands: 0.1 },
  ],
  stickerPet: [
    { count: 3, x: GRASS.x, y: GRASS_AT[0].top, z: GRASS_AT[0].z, apart: 0.72, tallest: 0.46, widest: 0.58 },
    { count: 3, x: GRASS.x, y: GRASS_AT[1].top, z: GRASS_AT[1].z, apart: 0.72, tallest: 0.55, widest: 0.58 },
  ],
  surpriseEgg: [{ count: 1, x: -1.05, y: BOARD_TOP, z: COUNTER_Z + 0.06, apart: 0, tallest: 0.66, widest: 0.62 }],
};
/** Where the shopkeeper stands: behind the counter at her end of it, on a step, `tall` of a keeper's own size. */
const KEEPER_AT = { x: 1.2, y: 0.2, z: 0.46, tall: 0.9 } as const;
/** Two of the roofs come down where the others have their head: these stand clear of them. */
const KEEPER_CLEAR: Partial<Record<string, Partial<Record<keyof typeof KEEPER_AT, number>>>> = { toy: { y: 0.24, z: 0.53, tall: 0.85 }, candyFloss: { x: 1.06, z: 0.42 } };
export const keeperAt = (id: string): Readonly<Record<keyof typeof KEEPER_AT, number>> => ({ ...KEEPER_AT, ...KEEPER_CLEAR[id] });
/** How far round they may turn: the stall's end post is just behind them, on their left. */
export const KEEPER_TURN: Turn = [-1.35, 0.55];
/** The balloon seller less, so the bunch in their left hand stays at the end of the stall, off the board and the goods; the neck does the rest. */
export const KEEPER_TURN_WITH_BUNCH: Turn = [-0.5, 0.55];

/** Before the middle of the counter. */
const STAND = { x: 0, z: COUNTER_Z + COUNTER_DEPTH / 2 + COUNTER_STAND_OFF / SHOP_SCALE } as const;

/** A good's way from the counter to her, seconds, and how high it hops. */
const HAND_OVER_SECONDS = 0.75;
const HAND_OVER_HOP = 0.4;
/** An egg's wobble before it hatches, and how long what was in it is held up to be seen. */
const HATCH_SECONDS = 1.1;
const PRIZE_SECONDS = 1.5;
/** A fresh one comes up in the gap. */
const RESTOCK_SECONDS = 0.35;
const SHAKE_SECONDS = 0.4;
/** How far a balloon on the counter leans in the draught, radians to a metre a second of it; and she is no further off than this, metres. */
const LEANS = 0.11;
const FLOATS_WITHIN = 30;
const air: Wind = { x: 0, z: 0 };

const RAINBOW = 'floss.rainbow';

interface Good extends StallThing {
  readonly item: ShopItem;
  /** The joined model, at the size it stands. */
  readonly drawn: Group;
  /** How far under its middle the bottom of it is, metres, below nought. */
  readonly foot: number;
  readonly tick: Mesh;
}

/** What the shopkeeper says as she comes, and in what. */
export interface Greeter {
  readonly keeper: KeeperHandle;
  readonly words: string;
  readonly bubble: SpeechBubble;
  /** What they have in their hand: it gives way, so the camera need not. */
  readonly holds: { readonly group: Object3D; part(): ShotPart } | null;
}

/** What a stall asks before it says anything about a good. */
export interface StallServer {
  /** What pressing it does for `by`, the child at the counter (player one where none is named), or nothing. */
  actions(stall: MallStall, item: ShopItem, by?: Actor): readonly ZoneAction[];
  onSale(item: ShopItem): boolean;
  /** Whether that child has one already. */
  owns(item: ShopItem, by?: Actor): boolean;
}

/** Where each kind of thing goes when it is hers. The rest go into her hand. */
const HAS: Readonly<Partial<Record<ShopItem['kind'], SheHas>>> = { balloon: 'onString', hat: 'onHead', jetpack: 'onBack' };

/** Something on its way to her. */
interface HandOver {
  readonly item: ShopItem;
  readonly copy: Group;
  readonly from: Vector3;
  readonly fromScale: number;
  readonly toScale: number;
  /** Over her feet, for what goes on her back or her head; else it goes to her hand. */
  readonly high: number | null;
  readonly then: () => void;
  time: number;
}

/**
 * How far over its lowest point a hat rests on {@link HAT_BLOCK}, from its own
 * mesh: the first of it to touch, whichever way the hat has turned.
 */
export function hatRests(hat: Group): number {
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  const at = new Vector3();
  let lowest = Infinity;
  let rests = Infinity;
  hat.updateMatrix();
  for (const child of hat.children) {
    const shape = levelShape((child as Mesh).geometry, 0);
    const points = shape.getAttribute('position');
    const count = shape.index?.count ?? points.count;
    for (let i = 0; i < count; i += 3) {
      corners.forEach((corner, k) => corner.fromBufferAttribute(points, shape.index?.getX(i + k) ?? i + k).applyMatrix4(hat.matrix));
      for (const corner of corners) lowest = Math.min(lowest, corner.y);
      // Over the whole of each face: a big one can touch by its middle.
      for (let a = 0; a <= 8; a += 1) {
        for (let b = 0; b <= 8 - a; b += 1) {
          at.set(0, 0, 0).addScaledVector(corners[0], a / 8).addScaledVector(corners[1], b / 8).addScaledVector(corners[2], (8 - a - b) / 8);
          const out = Math.hypot(at.x, at.z);
          if (out <= HAT_BLOCK.bottom) rests = Math.min(rests, at.y + (Math.max(0, out - HAT_BLOCK.top) / (HAT_BLOCK.bottom - HAT_BLOCK.top)) * HAT_BLOCK.high);
        }
      }
    }
  }
  return rests - lowest;
}

/** A stand for each hat of a row, as tall as that hat is deep. */
function hatStands(row: Row, foot: number, goods: readonly Good[]): StallPiece[] {
  return goods.flatMap(({ root, drawn }): StallPiece[] => {
    const { x } = root.position;
    const top = row.y + hatRests(drawn);
    const stem = new Matrix4().makeScale(1, top - HAT_BLOCK.high - foot, 1).setPosition(x, foot, row.z);
    return [['hat_block', new Matrix4().makeTranslation(x, top, row.z)], ['hat_stem', stem], ['hat_foot', new Matrix4().makeTranslation(x, foot, row.z)]];
  });
}

export class MallStall {
  readonly view: StallView<Good>;
  readonly unit: ShopUnitDefinition;

  /** What its goods stand on that is made to their size, drawn with the stall (`Shops.furnish`). */
  readonly under: StallPiece[] = [];

  private readonly root = new Group();
  private goods: Good[] = [];
  private composed = false;
  private player: Player | null = null;
  private readonly server: () => StallServer | null;
  private readonly keeper: KeeperHandle;
  private readonly holds: Greeter['holds'];
  /** What she is being given, or an egg that is about to be something. */
  private giving: SheHas | 'egg' = 'inHand';

  private handing: HandOver | null = null;
  private hatching: { readonly good: Good; readonly then: () => void; time: number } | null = null;
  private shaking: { readonly good: Good; time: number } | null = null;
  private restocking: { readonly good: Good; time: number } | null = null;
  /** How far round the goods have turned to the camera, radians. */
  private turned = 0;
  /** Where she stands, in the world. */
  private readonly stand = new Vector3();
  private readonly scratch = new Vector3();

  constructor(unit: ShopUnitDefinition, detail: Group, { keeper, words, bubble, holds }: Greeter, server: () => StallServer | null) {
    this.unit = unit;
    this.server = server;
    this.keeper = keeper;
    this.holds = holds;
    this.root.name = `goods:${unit.id}`;
    detail.add(this.root);
    this.stock();

    this.view = new StallView<Good>({
      group: this.root,
      basis: screenBasis3D(unit.yaw, 0),
      margin: 0.11,
      // Small: a good is picked by its own box, and this only fills in round it.
      pickRadius: 0.08,
      holding: `the ${unit.title} counter`,
      closeLabel: `Close the ${unit.title}`,
      verb: 'Collect',
      // To the camera, with what she has been given in front of her.
      showFacing: unit.yaw,
      hello: {
        words,
        bubble,
        over: () => {
          const floor = detail.parent!.parent!.parent!;
          // One bubble for all seven, on the floor they stand on.
          if (bubble.sprite.parent !== floor) floor.add(bubble.sprite);
          return floor.worldToLocal(keeper.root.localToWorld(this.scratch.set(0, keeper.seen.to, 0)));
        },
      },
      ...(this.goods.some(({ item }) => item.id === RAINBOW) && { news: this.rainbowNews() }),
      looks: {
        yawDegrees: unit.yaw / DEG,
        key: (look) => (look === 'hello' ? '' : `${look === 'given' ? this.giving : ''} ${herSize(this.her)}`),
        parts: (look) => this.parts(look),
        // The whole floor: the stall's own roof and posts, and its neighbours'.
        scenery: () => detail.parent!.parent!.parent!,
        notScenery: holds ? [this.root, keeper.root, holds.group] : [this.root, keeper.root],
      },
      actions: (good, by) => this.server()?.actions(this, good.item, by) ?? [],
      onOpen: () => this.compose(),
      onClose: () => this.finish(),
    });
  }

  /** The goods, if what they are drawn from was not here when the stall was built (the toy balloons): before she can see it. */
  furnish(): void {
    if (this.goods.length === 0 && !this.stock()) throw new Error(`MallStall: something ${this.unit.id} sells is not here with the castle's inside`);
  }

  standOn(under: Mesh): void {
    this.root.add(under);
  }

  attachPlayer(player: Player): void {
    this.player = player;
    this.view.attachPlayer(player);
  }

  /** The child at the counter, or player one while nobody is. */
  private get her(): Player | null {
    return this.view.occupant?.player ?? this.player;
  }

  /** Something is on its way to her, or hatching. */
  get busy(): boolean {
    return this.handing !== null || this.hatching !== null;
  }

  /** How far round from square on the camera is, radians. */
  get towardsCamera(): number {
    const shot = this.view.looks?.shot;
    return shot ? turnBetween(this.unit.yaw, shot.yawDegrees * DEG) : 0;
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
    this.give(item);
  }

  /** It wobbles, cracks, and `prize` comes out, is held up to be seen, and goes to her. */
  hatch(item: ShopItem, prize: () => ShopItem, then: () => void, cracked: () => void): void {
    const good = this.good(item);
    this.giving = 'egg';
    this.view.give();
    this.hatching = {
      good,
      time: 0,
      then: () => {
        const won = prize();
        const made = won.model();
        if (!made) {
          // Out of its shell with nothing to see: hers all the same.
          cracked();
          this.view.say(won.displayName);
          then();
          return;
        }
        const model = joinedGood(made.root);
        const box = boxOf(model);
        const scale = 0.52 / Math.max(box.max.y - box.min.y, box.max.x - box.min.x); // flat-ok: the model's own frame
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

  /** She turns to show what she has: to be asked once it is hers. */
  show(item: ShopItem, seconds?: number): void {
    this.give(item);
    this.view.show(item.kind === 'jetpack', seconds);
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
      good.tick.visible = this.view.isOpen && (server?.owns(good.item, this.view.occupant ?? undefined) ?? false);
    }
  }

  update(context: Pick<FrameContext, 'dt' | 'elapsed'>): void {
    this.view.update(context);
    if (this.unit.id === 'balloon') this.float(context.elapsed);
    if (!this.view.isOpen) return;
    const { dt, elapsed } = context;
    // All of them look at whoever is choosing, from wherever that is.
    this.turned += (this.towardsCamera * 0.85 - this.turned) * Math.min(1, dt * 5);
    this.goods.forEach((good, i) => {
      good.drawn.rotation.y = this.turned + Math.sin(elapsed * 0.9 + i * 1.3) * 0.18;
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

  /** The balloons on their strings, leaning about in the draught, each from the foot of its string; with her near enough to see it. */
  private float(elapsed: number): void {
    if (!this.player || !isDrawn(this.root) || this.root.getWorldPosition(this.scratch).distanceToSquared(this.player.position) > FLOATS_WITHIN * FLOATS_WITHIN) return;
    this.goods.forEach(({ drawn, foot, item }, i) => {
      draughtAt(elapsed, i * 1.7, air);
      if (this.shaking?.good.item !== item) drawn.rotation.z = -air.x * LEANS;
      drawn.rotation.x = air.z * LEANS;
      drawn.position.set(0, foot, 0).sub(this.scratch.set(0, foot, 0).applyEuler(drawn.rotation));
    });
  }

  /** Of the rainbow candy floss, here or not. */
  private rainbowNews(): StallNews {
    const news = new RainbowNews();
    const { item } = this.goods.find((good) => good.item.id === RAINBOW)!;
    const here = (): boolean => this.server()?.onSale(item) ?? false;
    const thing = catalogueThing(RAINBOW);
    if (thing) queueIconWarm([thing]);
    return {
      newVisit: () => news.newVisit(),
      next: () => news.next(here()),
      get here() {
        return here();
      },
      colour: PALETTE.markerPink,
      picture: () => thingIcon(thing, item.icon),
    };
  }

  /** The camera goes to where `item` will be. */
  private give(item: ShopItem): void {
    this.giving = HAS[item.kind] ?? 'inHand';
    this.view.give();
  }

  /** What the camera has to show (`stallShot.ts`). */
  private parts(look: StallLook): ShotPart[] {
    // What they hold is to be seen as well, from the welcome on.
    const seller = this.holds ? [this.keeperPart(), this.holds.part()] : [this.keeperPart()];
    const player = this.her;
    const past = player ? pastHer(player, this.stand) : [];
    if (look === 'hello') return [...seller, ...past];
    if (look === 'given' && this.giving !== 'egg') return player ? herParts(player, this.stand, this.giving) : [];
    const goods = this.goods.filter((good) => good.root.visible).map((good) => {
      // As deep as it is wide, since it turns to be looked at.
      const { min, max } = good.ownBox;
      return boxPart(good.what, good.root.matrixWorld, min.clone().setZ(min.x), max.clone().setZ(max.x), look === 'choose' ? GOOD_SEEN : 0.99, look === 'choose');
    });
    // An egg, with room over it for what comes out.
    if (look === 'given') return [...goods.map((egg) => ({ ...egg, frame: egg.frame.concat(egg.frame.map((at) => at.clone().setY(at.y + 0.35))) })), ...past];
    return [...goods, ...seller, ...(player ? herParts(player, this.stand, 'choosing') : [])];
  }

  /** The shopkeeper's head and shoulders. */
  private keeperPart(): ShotPart {
    const { from, to, half } = this.keeper.seen;
    const { matrixWorld } = this.keeper.root;
    const part = boxPart('the shopkeeper', matrixWorld, new Vector3(-half, from, -half * 0.6), new Vector3(half, to, half * 0.6), 0.99, false);
    // The whole round of the face, so nothing on the counter so much as touches it.
    const round = Array.from({ length: 8 }, (_, i) => new Vector3(Math.cos((i * Math.PI) / 4) * 0.45, KEEPER_HEAD_HEIGHT + Math.sin((i * Math.PI) / 4) * 0.38, 0.12).applyMatrix4(matrixWorld));
    return { ...part, sight: round };
  }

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
      item,
      copy,
      from: copy.position.clone(),
      fromScale: copy.scale.x,
      toScale: item.heldScale / SHOP_SCALE,
      high: item.kind === 'jetpack' ? 1.1 : item.kind === 'hat' ? KID_HEAD_HEIGHT + 0.5 : null,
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
    if (waiting) this.give(one.item);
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

  /** Her hand, or `high` over her feet, in the stall's frame. */
  private herHand(high: number | null): Vector3 {
    const player = this.her;
    if (!player) return this.scratch.set(STAND.x, 1, STAND.z);
    if (high !== null) this.scratch.copy(player.position).setY(player.position.y + high);
    else player.model.holdAnchor.getWorldPosition(this.scratch);
    return this.root.worldToLocal(this.scratch);
  }

  /** Stands every good the catalogue sells here on its row, if what they are drawn from is here. */
  private stock(): boolean {
    const items = itemsForShop(this.unit.id as ShopId).flatMap((item) => {
      const model = item.model();
      return model ? [{ item, model }] : [];
    });
    if (items.length < itemsForShop(this.unit.id as ShopId).length) return false;
    const rows = ROWS[this.unit.id as ShopId];
    let next = 0;
    for (const row of rows) {
      const first = this.goods.length;
      for (let i = 0; i < row.count; i += 1) {
        const each = items[next];
        next += 1;
        if (!each) break;
        this.goods.push(this.place(each.item, each.model, row, row.x + (i - (row.count - 1) / 2) * row.apart));
      }
      if (row.stands !== undefined) this.under.push(...hatStands(row, row.y - row.stands, this.goods.slice(first)));
    }
    // One with nowhere to stand could not be had at all.
    if (next !== items.length) throw new Error(`MallStall: ${this.unit.id} sells ${items.length} things and has room for ${next}`);
    return true;
  }

  private place(item: ShopItem, model: AssetHandle, row: Row, x: number): Good {
    const drawn = joinedGood(model.root);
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
    // The world parts are filled in by `compose`: the castle's floors are not
    // where they will be until it is built.
    return { item, drawn, foot: -(size.y * scale) / 2, tick, root, ownBox, zoneId: `shop-${this.unit.id}:${item.id}`, what: item.displayName, x: 0, y: 0, z: 0, standX: 0, standZ: 0 };
  }

  /** Where everything is, once; then what is out today. */
  private compose(): void {
    if (!this.composed) {
      this.composed = true;
      this.root.updateWorldMatrix(true, true);
      const front = new Vector3();
      this.goods = this.goods.map((good) => {
        const { x, y, z } = good.root.getWorldPosition(new Vector3());
        this.root.localToWorld(front.set(good.root.position.x, 0, COUNTER_Z + 1));
        return { ...good, x, y, z, standX: front.x, standZ: front.z };
      });
      this.root.localToWorld(this.stand.set(STAND.x, 0, STAND.z));
      const towards = this.root.localToWorld(new Vector3(STAND.x, 1, 0));
      this.view.compose(this.goods, this.stand, TALLEST_CHILD_HEIGHT, towards);
    }
    this.refresh();
  }
}
