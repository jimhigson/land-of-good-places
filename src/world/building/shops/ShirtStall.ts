import { Group, Vector3 } from 'three';
import { createKeeper, type KeeperHandle } from '../../../art/models/keeper';
import { KEEPER_LOOKS } from '../../../art/models/keeperLooks';
import type { IsoCamera } from '../../../core/IsoCamera';
import type { Player } from '../../../entities/Player';
import { gameStore } from '../../../state';
import type { SpeechBubble } from '../../../ui/SpeechBubble';
import { KeeperFace } from '../../KeeperFaces';
import { deckY, SHIRT_STALL, SHOP_SCALE, SHOP_STAND_Z, shopLocalToBuilding, worldX, worldZ } from '../layout';
import type { ShopUnits } from '../ShopUnits';
import type { buildKiosk } from './kiosk';
import { keeperAt, KEEPER_TURN } from './MallStall';
import { leaveTheShadowPass, SHOP_REACH } from './Shops';
import type { ShirtsOnShow } from './shirtsOnShow';
import { signFaces } from './signFaces';
import { COUNTER_FRONT_Z, FOOTPRINT_HALF } from './stallSizes';

/** Short, and so narrow: it is not to cover her. The chip says what is done here. */
const GREETING = 'Welcome!';
const PRAISE = 'I love your T-shirt!';
/** How long each is said for, seconds. */
const WORDS_SECONDS = 4;
/** She turns about first, and nothing is said over the top of that (`Player.turnAbout`). */
const PRAISE_AFTER = 1.5;

/**
 * **The mall's T-shirt stall** (`layout.ts`' `SHIRT_STALL`): T-shirts somebody
 * has drawn on its rail, hers on the easel, and a keeper who says hello as she
 * comes up. There is nothing to choose on its counter, so pressing it opens the
 * drawing screen (`Game.openShirtDrawing`), not a view of its goods as
 * `MallStall.ts`' do.
 */
export class ShirtStall {
  /** Where she stands to be served, in the world. */
  readonly stand: { readonly deck: number; readonly x: number; readonly y: number; readonly z: number };
  readonly face: KeeperFace;
  readonly keeper: KeeperHandle;
  private readonly detail = new Group();
  private readonly faces = signFaces(SHIRT_STALL);
  private readonly bubble: SpeechBubble;
  private show: ShirtsOnShow | null = null;
  private shown = '';
  /** She is at the counter, and has been welcomed. */
  private greeted = false;
  private saying = 0;
  private praiseIn = 0;
  private readonly at = new Vector3();

  constructor(units: ShopUnits, bubble: SpeechBubble) {
    this.bubble = bubble;
    this.detail.name = `shop-detail:${SHIRT_STALL.id}`;
    this.keeper = createKeeper({ look: KEEPER_LOOKS.shirt, leftHandUp: false });
    const at = keeperAt(SHIRT_STALL.id);
    this.keeper.root.position.copy(at);
    this.keeper.root.scale.setScalar(at.tall / SHOP_SCALE);
    this.detail.add(this.keeper.root);
    leaveTheShadowPass(this.detail);
    units.getGroup(SHIRT_STALL.id).add(this.detail);
    this.face = new KeeperFace({
      ...this.keeper,
      front: (COUNTER_FRONT_Z - at.z) * SHOP_SCALE,
      turn: KEEPER_TURN,
      helloAge: () => (this.saying > 0 ? WORDS_SECONDS - this.saying : null),
    });
    const [x, z] = shopLocalToBuilding(SHIRT_STALL, 0, SHOP_STAND_Z);
    this.stand = { deck: SHIRT_STALL.deck, x: worldX(x), y: deckY(SHIRT_STALL.deck), z: worldZ(z) };
  }

  /** The stall itself and what is on show, with the castle's interior. */
  furnish(build: typeof buildKiosk, shirtsOnShow: () => ShirtsOnShow): void {
    const kiosk = build(SHIRT_STALL, this.faces);
    leaveTheShadowPass(kiosk);
    this.detail.parent!.add(kiosk);
    this.show = shirtsOnShow();
    leaveTheShadowPass(this.show.group);
    this.detail.add(this.show.group);
  }

  /** Is this inside it? In the world. */
  standsOn(place: Vector3): boolean {
    const { x, y, z } = this.detail.worldToLocal(place);
    return Math.abs(x) < FOOTPRINT_HALF && z > -0.6 && z < FOOTPRINT_HALF && Math.abs(y) < 1; // flat-ok: in the stall's own frame
  }

  /** What the keeper says of the one she has just drawn, if she drew it here. */
  praise(player: Player): void {
    if (this.near(player)) this.praiseIn = PRAISE_AFTER;
  }

  /** While it is drawn. `player` is null while somebody else in the mall is talking to her. */
  update(dt: number, elapsed: number, player: Player | null, camera: IsoCamera): void {
    const t = elapsed + 11.9;
    this.keeper.body.rotation.z = Math.sin(t * 1.1) * 0.03;
    this.keeper.head.rotation.z = Math.sin(t * 1.4) * 0.05;
    this.keeper.setWalkPhase((t * 0.35) % 1, 0.5);

    if (this.show) {
      const { shirtDesigns, shirtDesign, outfitColour } = gameStore.get().player;
      const hers = shirtDesigns[shirtDesign] ?? '';
      const now = `${outfitColour}:${hers}`;
      if (now !== this.shown) {
        this.shown = now;
        this.show.setHers(hers, outfitColour);
      }
    }

    if (!player) {
      // The bubble is theirs now.
      this.saying = 0;
      return;
    }
    const near = this.near(player);
    if (near && !this.greeted) this.say(GREETING);
    this.greeted = near;
    if (this.praiseIn > 0 && (this.praiseIn -= dt) <= 0 && near) this.say(PRAISE);
    if (this.saying <= 0) return;
    this.saying -= dt;
    if (this.saying <= 0 || !near) {
      this.saying = 0;
      this.bubble.setText(null);
      return;
    }
    const floor = this.detail.parent!.parent!.parent!;
    if (this.bubble.sprite.parent !== floor) floor.add(this.bubble.sprite);
    const over = floor.worldToLocal(this.keeper.root.localToWorld(this.at.set(0, this.keeper.seen.to, 0)));
    this.bubble.anchorAt(over.x, over.y, over.z);
    this.bubble.updateScreenSize(camera);
  }

  private say(words: string): void {
    this.saying = WORDS_SECONDS;
    this.bubble.setText(words);
  }

  private near({ position }: Player): boolean {
    return Math.abs(position.y - this.stand.y) < 1.6 && Math.hypot(position.x - this.stand.x, position.z - this.stand.z) < SHOP_REACH;
  }
}
