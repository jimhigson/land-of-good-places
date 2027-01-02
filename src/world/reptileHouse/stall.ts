import { BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { PALETTE } from '../../core/palette';
import { ART } from '../../art/style/artPalette';
import { bulkOf, createBalloon, STRING_LENGTH } from '../../art/models/balloons';
import { TiedBalloons } from '../../entities/TiedBalloons';
import { KeeperFace } from '../KeeperFaces';
import { KEEPER_LOOKS } from '../../art/models/keeperLooks';
import { createKeeper, type KeeperHandle } from '../../art/models/keeper';
import { createNoodleMeter, createReptileStallDressing } from '../../art/models/reptileStallAssets';
import { solid } from '../../art/style/materials';
import { interiorMaterial } from '../building/parts';
import {
  BACK_PANEL_THICKNESS,
  BACK_PANEL_Z,
  COUNTER_BOARD_THICKNESS,
  COUNTER_DEPTH,
  COUNTER_HALF_WIDTH,
  COUNTER_Z,
  SHELF_HALF_WIDTH,
  SHELF_Z,
} from '../building/shops/stallSizes';
import { itemsForShop } from '../building/shops/catalogue';
import type { ShopStand } from '../building/shops/Shops';
import { highlightObject } from '../highlight';
import { pressZone, type InteractZone } from '../interact';
import { livePicture } from '../../ui/thingIcon';
import type { HallContext } from './context';
import {
  EXHIBIT_PLACEMENTS,
  METER_FACING,
  METER_POSITION,
  METER_STAND,
  REPTILE_BABY_SNAKE_UNIT,
  REPTILE_HOUSE_ORIGIN_X,
  REPTILE_HOUSE_ORIGIN_Z,
  STALL_FACING,
  STALL_POSITION,
  STALL_STAND,
  type LocalPoint,
} from './layout';

/**
 * **Scales & Tails, and the Noodle-o-meter.**
 *
 * The stall is the market's own counter — the same plan `kiosk.ts` builds to,
 * read from `stallSizes.ts` rather than copied — with
 * the `stall` kit's snake-scalloped awning dropped onto it, a keeper in a
 * green apron behind it and its stock stood on the counter top. Its chip is
 * what it sells, as every market stall's is, and pressing it opens the
 * ordinary purchase panel through `InteriorControls.openShop`: the shop is a
 * `ShopStand` like the castle's seven, found by `World.shopStands()`.
 *
 * The nursery's adoption stand is the second {@link ShopStand} here: no
 * counter of its own, just the Nursery's "Adopt a snake!" chip opening the
 * panel on the three pets.
 *
 * Colliders: the counter is one thick wall and the back panel another, the
 * two overlapping at the ends so the keeper's pocket between them is sealed —
 * `check:reptile-house` proves nobody can get in.
 */
/** How high this counter's top, the middle of its board and its back panel are: the mall's stand lower, and bigger. */
const COUNTER_TOP_Y = 1.02;
const COUNTER_BOARD_Y = 0.98;
const BACK_PANEL_HEIGHT = 1.5;

export const REPTILE_STALL_SHOP = 'reptileStall';
export const REPTILE_NURSERY_SHOP = 'reptileNursery';

/** "You are N baby snakes tall!" — how many rungs of the Noodle-o-meter a `height` (metres, hat and all) reaches. */
export function meterRungs(height: number): number {
  return Math.max(1, Math.round(height / REPTILE_BABY_SNAKE_UNIT));
}

/** What the Noodle-o-meter says for a height. */
export function meterReading(height: number): string {
  const rungs = meterRungs(height);
  return `You are ${rungs} baby snake${rungs === 1 ? '' : 's'} tall!`;
}

export class ReptileStall {
  readonly stands: readonly ShopStand[];
  private readonly ctx: HallContext;
  private readonly keeper: KeeperHandle;
  /** Where she looks. */
  readonly keeperFaces: readonly KeeperFace[];
  private readonly stallGroup: Group;
  private readonly meterGroup: Group;
  private readonly stock: { update?(dt: number, elapsed: number): void }[] = [];

  constructor(ctx: HallContext) {
    this.ctx = ctx;
    const stallYaw = (STALL_FACING * Math.PI) / 180;
    const group = new Group();
    group.name = 'reptile-stall';
    group.position.set(STALL_POSITION.x, 0, STALL_POSITION.z);
    group.rotation.y = stallYaw;
    ctx.root.add(group);
    this.stallGroup = group;

    // The counter and back panel, to `kiosk.ts`'s own dimensions.
    const accent = interiorMaterial(ART.snakeMint, 0.66);
    const cream = interiorMaterial(PALETTE.buildingWall, 0.7);
    const counter = solid(new Mesh(new BoxGeometry(COUNTER_HALF_WIDTH * 2, 0.95, COUNTER_DEPTH), accent));
    counter.position.set(0, 0.475, COUNTER_Z);
    group.add(counter);
    const top = solid(new Mesh(new BoxGeometry(COUNTER_HALF_WIDTH * 2 + 0.24, COUNTER_BOARD_THICKNESS, COUNTER_DEPTH + 0.16), cream));
    top.position.set(0, COUNTER_BOARD_Y, COUNTER_Z);
    group.add(top);
    const back = solid(new Mesh(new BoxGeometry(COUNTER_HALF_WIDTH * 2, BACK_PANEL_HEIGHT, BACK_PANEL_THICKNESS), cream));
    back.position.set(0, BACK_PANEL_HEIGHT / 2, BACK_PANEL_Z);
    group.add(back);
    const shelf = solid(new Mesh(new BoxGeometry(SHELF_HALF_WIDTH * 2, 0.09, 0.44), interiorMaterial(PALETTE.wood, 0.72)));
    shelf.position.set(0, 0.72, SHELF_Z);
    group.add(shelf);

    const dressing = createReptileStallDressing();
    group.add(dressing.root);
    ctx.atlas.applyTo(dressing.sign);

    this.keeper = createKeeper({ look: KEEPER_LOOKS.reptile });
    this.keeper.root.scale.setScalar(0.9);
    this.keeper.root.position.set(-0.62, 0.16, 0.36);
    group.add(this.keeper.root);
    this.keeperFaces = [new KeeperFace({ ...this.keeper, front: COUNTER_Z + COUNTER_DEPTH / 2 - this.keeper.root.position.z, counter: 2.8 })];

    // The stock, on the counter and the shelf, from the catalogue's own models.
    // Three on the counter, with a gap for the keeper's hands, the rest spread along the shelf — spaced to the
    // shelf's own width, so a fifth item (the snake egg) sits on wood rather
    // than floating off its end.
    const items = itemsForShop(REPTILE_STALL_SHOP);
    const onShelf = Math.max(1, items.length - 3);
    items.forEach((item, index) => {
      const balloon = item.id === 'balloon.snake';
      const model = balloon ? createBalloon(ctx.toys, 'snake', { includeString: false }) : item.model();
      if (!model) throw new Error(`the reptile stall: ${item.id} is drawn with something the hall does not wait for`);
      const onCounter = index < 3;
      const x = onCounter ? [-1.2, 0.1, 0.75][index]! : -SHELF_HALF_WIDTH + 0.4 + ((index - 3) * (SHELF_HALF_WIDTH * 2 - 0.8)) / Math.max(1, onShelf - 1);
      // The balloon is on a string of its own, tied where the others stand.
      const tied = balloon ? new TiedBalloons([{ handle: model, at: new Vector3(), facing: 0, size: { ...bulkOf('snake'), string: STRING_LENGTH } }]) : null;
      const stood = tied?.group ?? model.root;
      stood.position.set(x, onCounter ? COUNTER_TOP_Y + 0.02 : 0.77, onCounter ? COUNTER_Z : SHELF_Z);
      stood.scale.setScalar(0.5);
      stood.rotation.y = 0.2 * index;
      group.add(stood);
      const update = tied?.update.bind(tied) ?? model.update?.bind(model);
      if (update) this.stock.push({ update });
    });

    // Colliders: the counter one thick wall, the back panel another, in the hall's frame.
    const local = (x: number, z: number): LocalPoint => ({
      x: STALL_POSITION.x + Math.cos(stallYaw) * x + Math.sin(stallYaw) * z,
      z: STALL_POSITION.z - Math.sin(stallYaw) * x + Math.cos(stallYaw) * z,
    });
    // Each to its own drawn top: the counter to the plank across it, the back
    // panel to its edge.
    ctx.props.wall('the stall counter', local(-COUNTER_HALF_WIDTH, COUNTER_Z), local(COUNTER_HALF_WIDTH, COUNTER_Z), COUNTER_DEPTH / 2 + 0.05);
    // The panel's solid is fattened to be met square; its drawn edge is 10 cm,
    // an edge and not a ledge — it was the stair from the counter onto the
    // planting beds (`check:solids`, 17 Oct 2026).
    ctx.props.wall('the stall back panel', local(-COUNTER_HALF_WIDTH, BACK_PANEL_Z), local(COUNTER_HALF_WIDTH, BACK_PANEL_Z), 0.3);
    // Solid as drawn (#891): the counter with its plank, the back panel and
    // the shelf, each a box; the awning and its posts as drawn, over her head
    // when she jumps onto the counter. The keeper, the stock and the snake on
    // the awning are not.
    ctx.props.drawn('the stall counter', [counter, top], 'box');
    ctx.props.drawn('the stall back panel', back, 'box');
    ctx.props.drawn('the stall shelf', shelf, 'box');
    ctx.props.drawn(
      'the stall awning',
      dressing.root.children.filter((part) => part.name === 'rs-awning' || part.name === 'rs-awning-posts'),
      'mesh',
    );

    // The Noodle-o-meter.
    const meter = createNoodleMeter();
    const meterGroup = new Group();
    meterGroup.name = 'noodle-o-meter';
    meterGroup.position.set(METER_POSITION.x, 0, METER_POSITION.z);
    meterGroup.rotation.y = (METER_FACING * Math.PI) / 180;
    meterGroup.add(meter.root);
    ctx.root.add(meterGroup);
    this.meterGroup = meterGroup;
    ctx.atlas.applyTo(meter.board);
    ctx.props.disc('the Noodle-o-meter', METER_POSITION.x, METER_POSITION.z, meter.baseRadius);
    ctx.props.drawn('the Noodle-o-meter', meter.root, 'hull');
    // Everyone is solid (#891): the keeper behind her counter, as drawn at
    // rest — she only sways where she stands, like the den's cat.
    ctx.props.drawn('the keeper', this.keeper.root, 'hull');

    const nursery = EXHIBIT_PLACEMENTS.find((exhibit) => exhibit.id === 'nursery');
    if (!nursery) throw new Error('Reptile House: no nursery placement for the adoption stand');
    this.stands = [
      {
        id: REPTILE_STALL_SHOP,
        title: 'Scales & Tails',
        glyph: 'snake',
        greeting: 'Hisss! Something snakey for you?',
        accent: ART.snakeMint,
        deck: 0,
        x: REPTILE_HOUSE_ORIGIN_X + STALL_STAND.x,
        z: REPTILE_HOUSE_ORIGIN_Z + STALL_STAND.z,
        y: 0,
      },
      {
        id: REPTILE_NURSERY_SHOP,
        title: 'The Nursery',
        glyph: 'snake',
        greeting: 'Who wants to come home with you?',
        accent: ART.snakeCoral,
        deck: 0,
        x: REPTILE_HOUSE_ORIGIN_X + nursery.stand.x,
        z: REPTILE_HOUSE_ORIGIN_Z + nursery.stand.z,
        y: 0,
      },
    ];
  }

  zones(): InteractZone[] {
    const counterX = REPTILE_HOUSE_ORIGIN_X + STALL_POSITION.x;
    const counterZ = REPTILE_HOUSE_ORIGIN_Z + STALL_POSITION.z;
    return [
      pressZone(
        {
          id: 'reptile:stall',
          label: 'Scales & Tails',
          x: counterX,
          y: 1,
          z: counterZ,
          pickRadius: 2.4,
          standX: REPTILE_HOUSE_ORIGIN_X + STALL_STAND.x,
          standZ: REPTILE_HOUSE_ORIGIN_Z + STALL_STAND.z,
          verb: 'Shop',
          highlight: highlightObject(this.stallGroup),
          // Every child's, each with her own panel and her own money, where the panel can be opened for her (`shopsForEach`).
          ...(this.ctx.shopsForEach() ? { everyone: true as const } : {}),
        },
        (by) => this.ctx.openShop(REPTILE_STALL_SHOP, by),
        'bag',
        'Snake toys',
        // What it sells, as itself (`ui/thingIcon.ts`).
        () => {
          const item = itemsForShop(REPTILE_STALL_SHOP)[0];
          return item ? { kind: 'item', item } : null;
        },
      ),
      pressZone(
        {
          id: 'reptile:meter',
          label: 'Noodle-o-meter',
          x: REPTILE_HOUSE_ORIGIN_X + METER_POSITION.x,
          y: 1,
          z: REPTILE_HOUSE_ORIGIN_Z + METER_POSITION.z,
          pickRadius: 2,
          standX: REPTILE_HOUSE_ORIGIN_X + METER_STAND.x,
          standZ: REPTILE_HOUSE_ORIGIN_Z + METER_STAND.z,
          verb: 'How tall',
          highlight: highlightObject(this.meterGroup),
          everyone: true,
        },
        // How tall the child who asked is.
        (by) => this.ctx.say('reptile:meter', meterReading(this.ctx.playerHeight(by)), METER_POSITION, 3.3),
        'snake',
        'How tall?',
        // The Noodle-o-meter itself, as it stands (`ui/thingIcon.ts`).
        () => livePicture('reptile:meter', this.meterGroup, { yaw: 0.3, pitch: 0.1 }),
      ),
    ];
  }

  update(dt: number, elapsed: number): void {
    const keeper = this.keeper;
    keeper.body.rotation.z = Math.sin(elapsed * 1.1) * 0.03;
    keeper.setWalkPhase((elapsed * 0.35) % 1, 0.5);
    for (const item of this.stock) item.update?.(dt, elapsed);
  }
}
