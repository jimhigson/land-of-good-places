import { Color, Group, Mesh, Vector3, type Object3D } from 'three';
import { BOTTLE_HIGH, BOTTLE_ROUND, LETTERS, TOPPINGS, type Squeezes, type Topping } from '../../art/models/saucePlan';
import { CARTON_SIZE } from '../../art/models/chipsPlan';
import { TALLEST_CHILD_HEIGHT } from '../../art/models/kid';
import { KEEPER_LOOKS } from '../../art/models/keeperLooks';
import { LAMP } from '../../art/models/chipStallStyles';
import { createKeeper } from '../../art/models/keeper';
import { KeeperFace, RIGHT_ROUND } from '../KeeperFaces';
import { isTouchDevice } from '../../core/device';
import { DEG } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { screenBasis3D } from '../../core/screenBasis';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Player } from '../../entities/Player';
import { STALL_PLACEMENTS, STALL_STANDS_BY_ID } from '../../minigames/stallPlacement';
import type { Physics } from '../../physics/Physics';
import { shopWords } from '../../state/wording';
import { playOpenChime } from '../../ui/chime';
import type { ManagedLabel } from '../../ui/LabelManager';
import { SpeechBubble } from '../../ui/SpeechBubble';
import { boxOf } from '../building/shops/goods';
import { theChips, type ShopItem } from '../building/shops/catalogue';
import type { Glow } from '../BulbLight';
import { highlightObject } from '../highlight';
import { pressAction, type InteractZone, type ZoneAction } from '../interact';
import { turnBetween } from '../shotPose';
import type { StallLook } from '../StallCamera';
import { COUNTER_STAND_OFF, GOOD_SEEN, herParts, herSize, pastHer } from '../stallParts';
import { boxPart, type ShotPart } from '../stallShot';
import { StallView, type StallThing } from '../StallView';
import { standOnSphere, terrainHeight } from '../terrain';
import { CHIP_AWNING, CHIP_COUNTER, CHIP_KEEPER, CHIP_WINDOW } from './dimensions';
import { chipStallModel, SAUCE_BOTTLES } from './model';
import { SAUCE_ICONS, SAUCE_NAMES, SauceStep, type Bottle } from './SauceStep';

/**
 * **The chips stall: a giant carton of chips beside a path, with a shopkeeper
 * in it** (Jim, 27 December 2026: *"as soon as the character has bought them
 * they eat them"*).
 *
 * She takes chips, then puts on any sauce, and salt, as often as she likes
 * (`SauceStep.ts`), and presses the carton when she is done: she eats it, and
 * that is her visit. How it is looked into is
 * `StallView.ts`'s, as every stall's is; what becomes of her carton is
 * `Shopping.ts`'s, which has her eat it.
 */

const ID = 'chips';
const REACH = 3.3;
/** The carton once it may have sauce on it: another thing to choose than the chips she came for, or a press too many would take them bare. */
const TAKE_ID = 'stall-chips:take';
const TAKE = 'Take the chips';
const zoneOf = (which: Topping): string => `stall-chips:${which}`;
/** The size a carton stands on the counter: seen from the path. It is handed over at its own. */
const SHOWN = 2 / CARTON_SIZE;
const CARTON_X = -0.05;
const BOTTLES_X = { ketchup: -0.64, mayo: -0.91, spicy: -1.13, salt: -0.4 } as const satisfies Record<Topping, number>;
const GOODS_Z = CHIP_COUNTER.front - 0.3;
const COUNTER_TOP = CHIP_WINDOW.sill + 0.02;
/** Before the keeper's end of the counter, clear of what is on it. */
const STAND = { x: 0.62, z: CHIP_COUNTER.front + COUNTER_STAND_OFF } as const;
const SET_DOWN_SECONDS = 0.35;
const HAND_OVER_SECONDS = 0.7;
const HAND_OVER_HOP = 0.35;
/** Out of the window at night, and warm. */
const WINDOW_LIGHT = /* @__PURE__ */ new Color(1, 0.72, 0.4);

interface Carton extends StallThing {
  readonly item: ShopItem;
  readonly drawn: Group;
  /** {@link drawn}'s own height in {@link root}. */
  readonly foot: number;
}

/** She has her carton, with her sauce on it (`Shopping.ts`). */
export type ChipServer = (stall: ChipStall, item: ShopItem, squeezes: Squeezes) => void;

export class ChipStall implements GameSystem {
  readonly name = 'chipStall';
  readonly group = new Group();
  readonly view: StallView<Carton | Bottle>;
  readonly bubble = new SpeechBubble({ id: 'chips-says', item: '', kind: 'actionFeedback' }, PALETTE.markerPink, { overScenery: true });

  /** `Game`'s: what is drawn round it that its camera must see past, and what of that comes and goes. */
  among: { readonly scene: Object3D; readonly ignore: readonly Object3D[] } | null = null;

  private readonly facing = STALL_PLACEMENTS.chips.facing;
  private readonly keeper = createKeeper({ look: KEEPER_LOOKS.chips, lamp: LAMP, speaks: true });
  /** Where the shopkeeper looks. */
  readonly keeperFaces = [
    new KeeperFace({
      ...this.keeper,
      front: CHIP_COUNTER.front - CHIP_KEEPER.z,
      turn: RIGHT_ROUND,
      serving: () => this.view.isOpen,
      handing: () => this.busy || this.setDown > 0,
      helloAge: () => this.view.helloAge,
      saying: () => this.view.saying,
      towardsCamera: () => this.towardsCamera,
    }),
  ];
  private readonly goods = new Group();
  private readonly carton: Carton;
  private readonly take: Carton;
  /** Putting sauce on it. */
  readonly sauces: SauceStep;
  private step: 'chips' | 'sauce' = 'chips';
  /** `/chip-sauces`: on to the sauce as soon as she may choose. */
  private straightOn = false;
  /** Seconds left of the hop as the keeper sets it down for her. */
  private setDown = 0;
  private readonly stand: Vector3;
  private readonly scratch = new Vector3();
  private player: Player | null = null;
  private server: ChipServer | null = null;
  private turned = 0;
  private handing: { readonly copy: Object3D; readonly from: Vector3; readonly squeezes: Squeezes; time: number } | null = null;

  constructor(physics: Physics) {
    const [x, z] = STALL_PLACEMENTS.chips.position;
    this.group.name = 'chipStall';
    // They turn, and leave: never baked in with the box (`parkStatics.ts`).
    this.goods.userData['turns'] = true;
    this.group.position.set(x, terrainHeight(x, z), z);
    this.group.rotation.y = this.facing;
    standOnSphere(this.group);
    const { root, solids } = chipStallModel().createChipStall();
    this.group.add(root, this.goods, this.keeper.root, this.bubble.sprite);
    this.keeper.root.position.set(CHIP_KEEPER.x, CHIP_KEEPER.y, CHIP_KEEPER.z);
    this.group.updateMatrixWorld(true);
    physics.ownedBy('booth', () => solids.map(({ mesh, shape, what }) => physics.solid([mesh], shape, what)));

    this.carton = this.place(theChips(), CARTON_X);
    this.take = { ...this.carton, zoneId: TAKE_ID };
    this.sauces = new SauceStep(this.carton, chipStallModel().COUNTER_PAINT);
    this.goods.add(this.sauces.group);
    this.stand = this.group.localToWorld(new Vector3(STAND.x, 0, STAND.z));

    const notScenery = (): readonly Object3D[] => [this.goods, this.keeper.root, this.bubble.sprite, ...(this.among?.ignore ?? [])];
    this.view = new StallView<Carton | Bottle>({
      group: this.group,
      basis: screenBasis3D(this.facing, 0),
      margin: 0.11,
      pickRadius: 0.08,
      holding: 'the chips stall',
      closeLabel: 'Close the chips stall',
      verb: 'Collect',
      onOpen: () => void this.fetchBottles(),
      showFacing: this.facing,
      hello: { words: 'Hello! Lovely hot chips!', bubble: this.bubble, over: () => this.scratch.copy(this.keeper.root.position).setY(CHIP_KEEPER.y + this.keeper.seen.to) },
      looks: {
        yawDegrees: this.facing / DEG,
        key: (look) => (look === 'hello' ? '' : herSize(this.player)),
        parts: (look) => this.parts(look),
        // A park stall has more near it than its own roof: a bridge, trees.
        scenery: () => this.among?.scene ?? this.group,
        reach: 9,
        foot: isTouchDevice() ? 0 : 34,
        get notScenery() {
          return notScenery();
        },
      },
      actions: (thing) => this.actionsOf(thing),
      atOnce: () => this.step === 'sauce',
      keys: {
        claimed: new Set(['KeyA', 'KeyD', 'KeyF', 'KeyK', 'KeyM', 'KeyS', 'KeyW', 'Enter']),
        on: () => this.step === 'sauce',
        caps: [
          ...Object.entries(LETTERS).map(([letter, which]) => ({ code: `Key${letter.toUpperCase()}`, zoneId: zoneOf(which), label: letter.toUpperCase() })),
          { code: 'Enter', zoneId: TAKE_ID, label: '↵', padX: true },
        ],
      },
      onClose: () => this.leave(),
    });
    this.offer([this.carton]);
  }

  get screenLabels(): readonly ManagedLabel[] {
    return [this.bubble];
  }

  serveWith(server: ChipServer): void {
    this.server = server;
  }

  attachPlayer(player: Player): void {
    this.player = player;
    this.view.attachPlayer(player);
  }

  mountUi(uiRoot: HTMLElement): void {
    this.view.mountUi(uiRoot);
  }

  /** What its window throws on the ground at night. */
  windowLight(): Glow[] {
    return [{ at: this.group.localToWorld(new Vector3(0, CHIP_WINDOW.head, CHIP_COUNTER.front + 0.5)), colour: WINDOW_LIGHT }];
  }

  interactZones(): InteractZone[] {
    if (this.view.isOpen) return this.view.zones();
    const { x, y, z } = this.group.position;
    const stand = STALL_STANDS_BY_ID.get(ID);
    if (!stand) throw new Error('ChipStall: no stand point for the chips stall');
    const item = theChips();
    return [
      {
        id: `stall:${ID}`,
        label: 'Chips!',
        x,
        y,
        z,
        pickRadius: REACH,
        standX: stand.x,
        standZ: stand.z,
        standRadius: REACH,
        highlight: highlightObject(this.group),
        actions: () => (!this.player || this.player.riding || this.view.resting ? [] : pressAction('Get some chips!', () => this.open(), 'chips', { kind: 'item', item })),
      },
    ];
  }

  /** `/chips`: at the counter; `/chip-sauces`: with her chips before her. */
  requestOpen(sauces = false): boolean {
    if (!this.player || this.player.riding) return false;
    this.open();
    this.straightOn = sauces;
    return true;
  }

  /** How far round from square on the camera is, radians. */
  private get towardsCamera(): number {
    const shot = this.view.isOpen ? this.view.looks?.shot : null;
    return shot ? turnBetween(this.facing, shot.yawDegrees * DEG) : 0;
  }

  private open(): void {
    playOpenChime();
    this.view.open();
  }

  get busy(): boolean {
    return this.handing !== null;
  }

  private actionsOf(thing: Carton | Bottle): readonly ZoneAction[] {
    if (this.busy || !this.server || this.player?.eating.active) return [];
    if (this.step === 'chips') return 'item' in thing ? pressAction(`${shopWords().verb} the ${thing.item.displayName}!`, () => this.toSauces(), thing.item.icon, { kind: 'item', item: thing.item }) : [];
    if (!this.sauces.ready) return [];
    const [action] = 'item' in thing ? pressAction(TAKE, () => this.handOver(), thing.item.icon, { kind: 'item', item: thing.item }) : pressAction(SAUCE_NAMES[thing.sauce], () => this.sauces.squeeze(thing.sauce), SAUCE_ICONS[thing.sauce]);
    return [{ ...action!, wideAs: [TAKE, ...Object.values(SAUCE_NAMES)] }];
  }

  /** What she may choose from now. */
  private offer(things: readonly (Carton | Bottle)[]): void {
    this.view.compose(things, this.stand, TALLEST_CHILD_HEIGHT, this.group.localToWorld(new Vector3(0, 1, 1.5)));
  }

  private get withSauces(): readonly (Carton | Bottle)[] {
    return [...this.sauces.bottles, this.take];
  }

  /** The bottles, which nothing needs before she comes. */
  private async fetchBottles(): Promise<void> {
    const { sauceBottle } = await SAUCE_BOTTLES.load();
    this.sauces.stand(sauceBottle, TOPPINGS.map((sauce) => ({ sauce, at: bottleAt(sauce) })), ({ sauce, at }, root, box) => ({ ...this.where(at.x), zoneId: zoneOf(sauce), what: SAUCE_NAMES[sauce], root, ownBox: box, ...worldOf(this.group, at.x, at.y + BOTTLE_HIGH[sauce] / 2, at.z) }));
    if (this.step === 'sauce') this.offer(this.withSauces);
  }

  /** The keeper sets her carton down, and up come the sauces. */
  private toSauces(): void {
    if (this.step === 'sauce') return;
    this.step = 'sauce';
    this.setDown = SET_DOWN_SECONDS;
    playOpenChime();
    this.sauces.begin();
    this.offer(this.withSauces);
  }

  /** As they are: the carton hops over the counter to her with what she put on it, and then it is hers. */
  private handOver(): void {
    if (this.handing) return;
    this.sauces.finish();
    const { drawn, root } = this.carton;
    const copy = drawn.clone();
    copy.rotation.set(0, 0, 0);
    copy.position.add(root.position);
    this.goods.add(copy);
    root.visible = false;
    this.handing = { copy, from: copy.position.clone(), squeezes: [...this.sauces.squeezes], time: 0 };
    this.sauces.end();
    this.view.give();
  }

  update({ dt, elapsed }: FrameContext): void {
    this.view.update({ dt, elapsed });
    this.keeper.setWalkPhase((elapsed * 0.35) % 1, 0.5);
    if (!this.view.isOpen) return;
    this.turned += (this.towardsCamera * 0.85 - this.turned) * Math.min(1, dt * 5);
    const { drawn, foot } = this.carton;
    if (this.straightOn && this.view.zones().length > 0) {
      this.straightOn = false;
      this.toSauces();
    }
    this.setDown = Math.max(0, this.setDown - dt);
    drawn.position.y = foot + Math.sin((this.setDown / SET_DOWN_SECONDS) * Math.PI) * 0.16; // flat-ok: the stall's own frame
    // Still, while there is something to aim at it.
    drawn.rotation.y = this.turned + (this.step === 'chips' ? Math.sin(elapsed * 0.9) * 0.18 : 0);
    this.sauces.update(dt, this.turned);
    const one = this.handing;
    if (!one) return;
    one.time += dt;
    const t = Math.min(1, one.time / HAND_OVER_SECONDS);
    const eased = t * t * (3 - 2 * t);
    if (this.player) this.group.worldToLocal(this.player.model.holdAnchor.getWorldPosition(this.scratch));
    one.copy.position.lerpVectors(one.from, this.scratch, eased);
    one.copy.position.y += Math.sin(t * Math.PI) * HAND_OVER_HOP;
    one.copy.scale.setScalar(SHOWN + (this.carton.item.heldScale - SHOWN) * eased);
    if (t >= 1) this.finish();
  }

  /** It is hers now: it got there, or she left before it did. */
  private finish(): void {
    const one = this.handing;
    this.handing = null;
    this.toChips();
    if (!one) return;
    one.copy.removeFromParent();
    this.carton.root.visible = true;
    this.server?.(this, this.carton.item, one.squeezes);
  }

  /** Before she takes them she has taken nothing: the carton is as it was. */
  private leave(): void {
    this.straightOn = false;
    this.finish();
  }

  private toChips(): void {
    if (this.step === 'chips') return;
    this.step = 'chips';
    this.sauces.end();
    this.offer([this.carton]);
  }

  dispose(): void {
    this.view.dispose();
    this.bubble.dispose();
    this.keeper.dispose?.();
  }

  private parts(look: StallLook): ShotPart[] {
    const { player } = this;
    if (look === 'hello') return [this.keeperPart(), ...(player ? pastHer(player, this.stand) : [])];
    if (look === 'given') return player ? [...herParts(player, this.stand, 'inHand').map((part, i) => (i === 0 ? { ...part, sight: [...part.sight, ...this.down()] } : part)), this.air()] : [];
    const { what, root, ownBox } = this.carton;
    const { min, max } = ownBox;
    // The bottles too, from the first: one picture for the chips and for the sauce.
    const bottles = TOPPINGS.map((sauce) => {
      const r = BOTTLE_ROUND[sauce];
      return boxPart(SAUCE_NAMES[sauce], this.group.matrixWorld, bottleAt(sauce).add(new Vector3(-r, 0, -r)), bottleAt(sauce).add(new Vector3(r, BOTTLE_HIGH[sauce], r)), GOOD_SEEN, true); // flat-ok: the stall's own frame
    });
    return [boxPart(what, root.matrixWorld, min.clone().setZ(min.x), max.clone().setZ(max.x), GOOD_SEEN, true), ...bottles, this.keeperPart(), this.itsAwning(), ...(player ? herParts(player, this.stand, 'choosing').map((part) => this.halfOfHer(part)) : [])];
  }

  /** The air round her as she eats: with the park's bridge between it and the camera she is seen, and little else is. */
  private air(): ShotPart {
    const sight = [1.4, 2.4, 3.3].flatMap((y) => [-1.5, -0.9, 0.9, 1.5].map((x) => this.group.localToWorld(new Vector3(STAND.x + x, y, STAND.z + 0.5))));
    return { what: 'the air round her', frame: [], sight, seen: 0.99, bulks: [] };
  }

  /** From her chin to her knees: she has the carton there, and no wall may be in front of it. */
  private down(): Vector3[] {
    return [0.4, 0.7, 1].flatMap((y) => [-0.3, 0.3].map((x) => this.group.localToWorld(new Vector3(STAND.x + x, y, STAND.z))));
  }

  /** She chooses under it, so there is some of the stall round what she chooses. */
  private itsAwning(): ShotPart {
    const { half, top } = CHIP_AWNING;
    const frame = [-half * 0.85, 0].map((x) => this.group.localToWorld(new Vector3(x, top, CHIP_COUNTER.front)));
    return { what: 'the awning', frame, sight: [], seen: 1, bulks: [] };
  }

  /** The side of her head by the counter's goods is enough of her: a phone held upright has no width to spare for the rest, and a wider screen shows it anyway. */
  private halfOfHer(part: ShotPart): ShotPart {
    const middle = (from: number): Vector3 => part.frame.slice(from, from + 4).reduce((sum, at) => sum.addScaledVector(at, 0.25), new Vector3());
    const aside = this.group.localToWorld(new Vector3(-0.3, 0, 0)).sub(this.group.getWorldPosition(new Vector3()));
    return { ...part, frame: [middle(0).add(aside), middle(4).add(aside)] };
  }

  private keeperPart(): ShotPart {
    const { from, to, half } = this.keeper.seen;
    return boxPart('the shopkeeper', this.keeper.root.matrixWorld, new Vector3(-half, from, -half * 0.6), new Vector3(half, to, half * 0.6), 0.99, false);
  }

  private place(item: ShopItem, x: number): Carton {
    const drawn = new Group();
    for (const mesh of [...item.model().root.children]) {
      (mesh as Mesh).material = chipStallModel().COUNTER_PAINT;
      drawn.add(mesh);
    }
    drawn.scale.setScalar(SHOWN);
    const box = boxOf(drawn);
    const middle = ((box.min.y + box.max.y) / 2) * SHOWN; // flat-ok: the carton's own frame
    drawn.position.y = -middle; // flat-ok: the carton's own frame
    const root = new Group();
    root.name = `good:${item.id}`;
    root.position.set(x, COUNTER_TOP + middle, GOODS_Z);
    root.add(drawn);
    this.goods.add(root);
    root.updateWorldMatrix(true, true);
    const ownBox = box.clone();
    ownBox.min.multiplyScalar(SHOWN).setY(-middle); // flat-ok: the carton's own frame
    ownBox.max.multiplyScalar(SHOWN).setY(middle); // flat-ok: the carton's own frame
    return { item, drawn, foot: -middle, root, ownBox, zoneId: `stall-chips:${item.id}`, what: item.displayName, ...worldOf(this.group, x, root.position.y, GOODS_Z), ...this.where(x) };
  }

  /** The ground before a thing on the counter. */
  private where(x: number): { readonly standX: number; readonly standZ: number } {
    const front = this.group.localToWorld(new Vector3(x, 0, CHIP_COUNTER.front + 1));
    return { standX: front.x, standZ: front.z };
  }
}

const bottleAt = (sauce: Topping): Vector3 => new Vector3(BOTTLES_X[sauce], COUNTER_TOP, GOODS_Z);
function worldOf(group: Group, x: number, y: number, z: number): { readonly x: number; readonly y: number; readonly z: number } {
  const at = group.localToWorld(new Vector3(x, y, z));
  return { x: at.x, y: at.y, z: at.z };
}
