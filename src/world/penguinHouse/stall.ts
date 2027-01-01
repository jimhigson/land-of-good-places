import { Group, Mesh, SphereGeometry, type Object3D } from 'three';
import { ART } from '../../art/style/artPalette';
import { createKeeper, type KeeperHandle } from '../../art/models/keeper';
import { warmCoat } from '../../art/models/keeperClothes';
import { KEEPER_LOOKS } from '../../art/models/keeperLooks';
import { KID_FACE } from '../../art/models/kid';
import { createPaintPots, createPenguinStall } from '../../art/models/penguinStall';
import { createBakedFace, facePaintToCome } from '../../art/style/faces';
import { solid } from '../../art/style/materials';
import type { Physics } from '../../physics/Physics';
import { gameStore } from '../../state';
import { shopWords } from '../../state/wording';
import { playOpenChime, playPurchaseChime } from '../../ui/chime';
import { PENGUIN_SUIT_ITEM as SUIT } from '../building/shops/catalogue';
import { highlightObject } from '../highlight';
import { pressAction, type InteractZone, type ZoneAction } from '../interact';
import type { Actor } from '../players';
import { KeeperFace } from '../KeeperFaces';
import { PENGUIN_HOUSE_IN_PARK } from './dimensions';
import { PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, STALL, toRoom, type PenguinSpot, type Spot } from './layout';
import { COUNTER_TOP, PAINT_POTS, PAINT_SPOT, SHOW_HEAD, STALL_KEEPER, stallToPicture, SUIT_SPOT, SUIT_STAND } from './stallPlan';
import { PENGUIN_SUIT } from './suit';

/** Another colour than the zoo keeper's. */
const COAT = 0xe5748f;
/** Everybody behind a counter is a little smaller, as in the castle. */
const KEEPER_SIZE = 0.9;
/** The suit nods from side to side on its stand, radians. */
const NOD = 0.05;

/**
 * **The Penguin House's stall** (Jim, 31 December 2026: *"there's also no stall
 * to buy the penguin costume, or get penguin face paint"*): the penguin suit on
 * a stand of snow, a head with the paint on it and the pots it comes out of, and
 * a keeper in a penguin hat and a warm coat.
 */
export class PenguinStall {
  readonly root = new Group();
  readonly face: KeeperFace;
  readonly zones: readonly InteractZone[];
  private readonly keeper: KeeperHandle;
  private readonly stall = createPenguinStall();
  private readonly paints = new Group();
  private readonly suit: Object3D;

  constructor(paint: (by?: Actor) => void) {
    this.root.name = 'penguin-house-stall';
    this.root.position.set(STALL.x, 0, STALL.z);
    this.root.rotation.y = STALL.turn;

    const { createPenguinHat, createPenguinSuit } = PENGUIN_SUIT.loaded!;
    this.keeper = createKeeper({ look: KEEPER_LOOKS.penguinStall, hat: createPenguinHat(), coat: warmCoat(COAT) });
    this.keeper.root.scale.setScalar(KEEPER_SIZE);
    this.keeper.root.position.set(STALL_KEEPER.x, 0, STALL_KEEPER.z);
    this.face = new KeeperFace({ ...this.keeper, front: 0.8 - STALL_KEEPER.z, counter: 2.8 });

    this.suit = createPenguinSuit().root;
    this.suit.position.set(SUIT_STAND.x, SUIT_STAND.top, SUIT_STAND.z);

    this.paints.name = 'penguin-stall-face-paint';
    const pots = createPaintPots(PAINT_POTS);
    pots.position.y = COUNTER_TOP;
    this.paints.add(pots, showHead());

    this.root.add(this.stall, this.keeper.root, this.suit, this.paints);
    this.zones = [
      zone('penguins:suit', 'The penguin suit', SUIT_STAND, 1.1, SUIT_SPOT, this.suit, suitActions, true),
      zone('penguins:paint', 'Penguin face paint', { x: -0.7, z: SHOW_HEAD.z }, 1.2, PAINT_SPOT, this.paints, () => pressAction('Paint my face!', (by) => paint(by), 'brush', { kind: 'facePaint', design: 'penguin' }), paint.length > 0),
    ];
  }

  /** As drawn, each. */
  makeSolid(physics: Physics): void {
    this.root.updateWorldMatrix(true, true);
    physics.solid(this.stall, 'mesh', 'penguin house stall');
    for (const part of [this.keeper.root, this.suit, this.paints]) physics.solid(part, 'hull', 'penguin house stall');
  }

  update(dt: number, elapsed: number): void {
    this.keeper.setWalkPhase((elapsed * 0.35) % 1, 0.4);
    this.keeper.update?.(dt, elapsed);
    this.suit.rotation.z = Math.sin(elapsed * 1.6) * NOD;
  }
}

/** A head to show the paint on: the very paint, put on as it is on hers. */
function showHead(): Mesh {
  const face = createBakedFace({ ...KID_FACE, size: 256, fill: ART.kidSkin, iris: ART.kidEye, mouth: 'smile', blush: ART.blush, blushStyle: 'soft', blushR: 0.1 });
  const head = solid(new Mesh(new SphereGeometry(SHOW_HEAD.radius, 14, 9), face.material));
  head.name = 'penguin-stall-head';
  head.position.set(SHOW_HEAD.x, COUNTER_TOP + SHOW_HEAD.radius * 0.94, SHOW_HEAD.z);
  // Looking up a little, at the camera.
  head.rotation.x = -0.25;
  face.applyTo(head);
  const painted = (): void => face.setFacePaint('penguin');
  const coming = facePaintToCome('penguin');
  if (coming) coming.load().then(painted, (error: unknown) => console.error('Land of Good Places: the penguin face paint did not load', error));
  else painted();
  return head;
}

function zone(id: string, label: string, at: Spot, pickRadius: number, stand: PenguinSpot, shown: Object3D, actions: (by?: Actor) => readonly ZoneAction[], everyone = false): InteractZone {
  const picture = stallToPicture(at);
  const { x, z } = toRoom(picture.x, picture.z);
  return {
    id,
    label,
    x: PENGUIN_ORIGIN_X + x,
    y: PENGUIN_FLOOR_Y + 1.1,
    z: PENGUIN_ORIGIN_Z + z,
    pickRadius,
    standX: PENGUIN_ORIGIN_X + stand.x,
    standZ: PENGUIN_ORIGIN_Z + stand.z,
    standRadius: 1.1,
    highlight: highlightObject(shown),
    actions,
    ...(everyone ? { everyone: true as const } : {}),
  };
}

/** Collected, it is on her at once; pressed again it comes off, and on, as a hat does at its counter. */
function suitActions(by?: Actor): readonly ZoneAction[] {
  // Her own things and her own money: the child whose chip it is. Player one's where nobody is named.
  const store = by?.store ?? gameStore;
  const { inventory, wornHatUid, moneyIsFinite, money } = store.get();
  const picture = { kind: 'item', item: SUIT } as const;
  const hers = inventory.filter(({ id }) => id === SUIT.id);
  const wear = (uid: string | null): void => {
    store.setWornHat(uid);
    if (uid && PENGUIN_HOUSE_IN_PARK) store.tellAgain(SUIT.id);
    playOpenChime();
  };
  if (hers.some(({ uid }) => uid === wornHatUid)) return pressAction('Take it off!', () => wear(null), 'bag', picture);
  const last = hers.at(-1);
  if (last) return pressAction(`Wear the ${SUIT.displayName}!`, () => wear(last.uid), SUIT.icon, picture);
  const words = shopWords();
  if (moneyIsFinite && money < SUIT.price) return [];
  return pressAction(`${words.verb} the ${SUIT.displayName}!${words.showPrice ? ` ${SUIT.price}` : ''}`, () => {
    const { id, kind, displayName, icon, category, shopId, price, carryable } = SUIT;
    const buy = (): void => {
      const bought = store.buy({ id, kind, displayName, icon, category, shopId, price, carryable });
      if (bought.outcome === 'kept') store.setWornHat(bought.item.uid);
    };
    // Until the house stands in the park, the Cute-o-dex has no space to open at.
    if (PENGUIN_HOUSE_IN_PARK) buy();
    else store.quietly(buy);
    playPurchaseChime();
  }, SUIT.icon, picture);
}
