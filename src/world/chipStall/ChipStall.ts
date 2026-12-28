import { Color, Group, Mesh, Vector3, type Object3D } from 'three';
import { CARTON_SIZE } from '../../art/models/chipsPlan';
import { TALLEST_CHILD_HEIGHT } from '../../art/models/kid';
import { KEEPER_LOOKS } from '../../art/models/keeperLooks';
import { createKeeper } from '../../art/models/keeper';
import { KeeperFace, RIGHT_ROUND } from '../KeeperFaces';
import { DEG } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { screenBasis3D } from '../../core/screenBasis';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Player } from '../../entities/Player';
import { STALL_PLACEMENTS, STALL_STANDS_BY_ID } from '../../minigames/stallPlacement';
import type { Physics } from '../../physics/Physics';
import { playOpenChime } from '../../ui/chime';
import type { ManagedLabel } from '../../ui/LabelManager';
import { SpeechBubble } from '../../ui/SpeechBubble';
import { boxOf } from '../building/shops/goods';
import { chipItems, type ShopItem } from '../building/shops/catalogue';
import type { Glow } from '../BulbLight';
import { highlightObject } from '../highlight';
import { pressAction, type InteractZone, type ZoneAction } from '../interact';
import { turnBetween } from '../shotPose';
import type { StallLook } from '../StallCamera';
import { COUNTER_STAND_OFF, GOOD_SEEN, herParts, herSize, pastHer } from '../stallParts';
import { boxPart, type ShotPart } from '../stallShot';
import { StallView, type StallThing } from '../StallView';
import { standOnSphere, terrainHeight } from '../terrain';
import { CHIP_COUNTER, CHIP_KEEPER, CHIP_WINDOW } from './dimensions';
import { chipStallModel } from './model';

/**
 * **The chips stall: a giant carton of chips beside a path, with a shopkeeper
 * in it** (Jim, 27 December 2026: *"as soon as the character has bought them
 * they eat them"*).
 *
 * How it is looked into is `StallView.ts`'s, as every stall's is; what taking a
 * carton does is `Shopping.ts`'s, which hands it over and has her eat.
 */

const ID = 'chips';
const REACH = 3.3;
/** The size a carton stands on the counter: seen from the path. It is handed over at its own. */
const SHOWN = 1.9 / CARTON_SIZE;
const GOODS_AT = [-0.78, -0.22] as const;
const GOODS_Z = CHIP_COUNTER.front - 0.3;
const COUNTER_TOP = CHIP_WINDOW.sill + 0.02;
/** Before the middle of the counter. */
const STAND = { x: 0, z: CHIP_COUNTER.front + COUNTER_STAND_OFF } as const;
const HAND_OVER_SECONDS = 0.7;
const HAND_OVER_HOP = 0.35;
/** Out of the window at night, and warm. */
const WINDOW_LIGHT = /* @__PURE__ */ new Color(1, 0.72, 0.4);

interface Carton extends StallThing {
  readonly item: ShopItem;
  readonly drawn: Group;
}

/** What pressing one does (`Shopping.ts`). */
export type ChipServer = (stall: ChipStall, item: ShopItem) => readonly ZoneAction[];

export class ChipStall implements GameSystem {
  readonly name = 'chipStall';
  readonly group = new Group();
  readonly view: StallView<Carton>;
  readonly bubble = new SpeechBubble({ id: 'chips-says', item: '', kind: 'actionFeedback' }, PALETTE.markerPink, { overScenery: true });

  /** `Game`'s: what is drawn round it that its camera must see past, and what of that comes and goes. */
  among: { readonly scene: Object3D; readonly ignore: readonly Object3D[] } | null = null;

  private readonly facing = STALL_PLACEMENTS.chips.facing;
  private readonly keeper = createKeeper({ look: KEEPER_LOOKS.chips, speaks: true });
  /** Where the shopkeeper looks. */
  readonly keeperFaces = [
    new KeeperFace({
      ...this.keeper,
      turn: RIGHT_ROUND,
      serving: () => this.view.isOpen,
      handing: () => this.busy,
      helloAge: () => this.view.helloAge,
      saying: () => this.view.saying,
      towardsCamera: () => this.towardsCamera,
    }),
  ];
  private readonly goods = new Group();
  private readonly cartons: Carton[] = [];
  private readonly stand: Vector3;
  private readonly scratch = new Vector3();
  private player: Player | null = null;
  private server: ChipServer | null = null;
  private turned = 0;
  private handing: { readonly carton: Carton; readonly copy: Group; readonly from: Vector3; readonly then: () => void; time: number } | null = null;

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

    chipItems().forEach((item, i) => this.cartons.push(this.place(item, GOODS_AT[i]!)));
    this.stand = this.group.localToWorld(new Vector3(STAND.x, 0, STAND.z));

    const notScenery = (): readonly Object3D[] => [this.goods, this.keeper.root, this.bubble.sprite, ...(this.among?.ignore ?? [])];
    this.view = new StallView<Carton>({
      group: this.group,
      basis: screenBasis3D(this.facing, 0),
      margin: 0.11,
      pickRadius: 0.08,
      holding: 'the chips stall',
      closeLabel: 'Close the chips stall',
      verb: 'Collect',
      showFacing: this.facing,
      hello: { words: 'Hello! Lovely hot chips!', bubble: this.bubble, over: () => this.scratch.copy(this.keeper.root.position).setY(CHIP_KEEPER.y + this.keeper.seen.to) },
      looks: {
        yawDegrees: this.facing / DEG,
        key: (look) => (look === 'hello' ? '' : herSize(this.player)),
        parts: (look) => this.parts(look),
        // A park stall has more near it than its own roof: a bridge, trees.
        scenery: () => this.among?.scene ?? this.group,
        reach: 9,
        get notScenery() {
          return notScenery();
        },
      },
      actions: ({ item }) => this.server?.(this, item) ?? [],
      onClose: () => this.finish(),
    });
    this.view.compose(this.cartons, this.stand, TALLEST_CHILD_HEIGHT, this.group.localToWorld(new Vector3(0, 1, 1.5)));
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
    const [item] = chipItems();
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
        actions: () => (!this.player || this.player.riding ? [] : pressAction('Get some chips!', () => this.open(), 'chips', item ? { kind: 'item', item } : null)),
      },
    ];
  }

  /** `/chips`: at the counter. */
  requestOpen(): boolean {
    if (!this.player || this.player.riding) return false;
    this.open();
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

  /** It hops over the counter to her, and `then` she has it. */
  handOver(item: ShopItem, then: () => void): void {
    const carton = this.cartons.find((one) => one.item === item);
    if (!carton || this.handing) return;
    const copy = carton.drawn.clone();
    copy.rotation.set(0, 0, 0);
    copy.position.add(carton.root.position);
    this.goods.add(copy);
    carton.root.visible = false;
    this.handing = { carton, copy, from: copy.position.clone(), then, time: 0 };
    this.view.give();
  }

  update({ dt, elapsed }: FrameContext): void {
    this.view.update({ dt, elapsed });
    this.keeper.setWalkPhase((elapsed * 0.35) % 1, 0.5);
    if (!this.view.isOpen) return;
    this.turned += (this.towardsCamera * 0.85 - this.turned) * Math.min(1, dt * 5);
    this.cartons.forEach(({ drawn }, i) => (drawn.rotation.y = this.turned + Math.sin(elapsed * 0.9 + i * 1.3) * 0.18));
    const one = this.handing;
    if (!one) return;
    one.time += dt;
    const t = Math.min(1, one.time / HAND_OVER_SECONDS);
    const eased = t * t * (3 - 2 * t);
    if (this.player) this.group.worldToLocal(this.player.model.holdAnchor.getWorldPosition(this.scratch));
    one.copy.position.lerpVectors(one.from, this.scratch, eased);
    one.copy.position.y += Math.sin(t * Math.PI) * HAND_OVER_HOP;
    one.copy.scale.setScalar(SHOWN + (one.carton.item.heldScale - SHOWN) * eased);
    if (t >= 1) this.finish();
  }

  /** It is hers now: it got there, or she left before it did. */
  private finish(): void {
    const one = this.handing;
    this.handing = null;
    if (!one) return;
    one.copy.removeFromParent();
    one.carton.root.visible = true;
    one.then();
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
    const goods = this.cartons.map(({ what, root, ownBox: { min, max } }) => boxPart(what, root.matrixWorld, min.clone().setZ(min.x), max.clone().setZ(max.x), GOOD_SEEN, true));
    return [...goods, this.keeperPart(), ...(player ? herParts(player, this.stand, 'choosing') : [])];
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

  private keeperPart(): ShotPart {
    const { from, to, half } = this.keeper.seen;
    return boxPart('the shopkeeper', this.keeper.root.matrixWorld, new Vector3(-half, from, -half * 0.6), new Vector3(half, to, half * 0.6), 0.9, false);
  }

  private place(item: ShopItem, x: number): Carton {
    const drawn = new Group();
    for (const mesh of [...item.model().root.children]) drawn.add(mesh as Mesh);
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
    const at = root.getWorldPosition(new Vector3());
    const front = this.group.localToWorld(new Vector3(x, 0, CHIP_COUNTER.front + 1));
    return { item, drawn, root, ownBox, zoneId: `stall-chips:${item.id}`, what: item.displayName, x: at.x, y: at.y, z: at.z, standX: front.x, standZ: front.z };
  }
}
