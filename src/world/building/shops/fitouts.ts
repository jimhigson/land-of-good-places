import { Group, Mesh } from 'three';
import { stallPaint, stallShape } from '../../../art/models/mallStalls';
import { PALETTE } from '../../../core/palette';
import { MACHINE } from './kiosk';

/** What of a stall moves, but for its shopkeeper: the floss being spun. */
export interface Fitout {
  readonly detail: Group;
  readonly update: (dt: number, elapsed: number) => void;
}

function candyFlossShop(): Fitout {
  const detail = new Group();
  const floss = new Mesh(stallShape(PALETTE.blossomPink, ['floss_wisp']), stallPaint);
  floss.name = 'floss-in-the-bowl';
  floss.position.set(...MACHINE);
  detail.add(floss);
  return {
    detail,
    update: (_dt, elapsed) => {
      floss.rotation.y = elapsed * 1.4;
    },
  };
}

/** One shop's {@link Fitout}: an empty group for one where nothing moves. */
export function buildFitout(shopId: string): Fitout {
  return shopId === 'candyFloss' ? candyFlossShop() : { detail: new Group(), update: () => {} };
}
