import { Box3, Matrix4, Vector3 } from 'three';
import { KID_HEAD_HEIGHT } from '../art/models/kid';
import { ANIMAL_BALLOON } from '../art/models/balloonShape';
import type { Player } from '../entities/Player';
import { HELD_STRING, STRING_VARIES } from '../entities/heldString';
import { PLAYER_RADIUS } from '../core/constants';
import { ballAt, type ShotPart } from './stallShot';
import { upFor } from './up';

/**
 * **Which of her has to be seen, and when** (`stallShot.ts`): choosing, and by
 * what she has just been given. Jim, 27 December 2026: *"awareness of which
 * parts of the player's body need to be visible after they purchase something,
 * for example, the balloons, a hat, their face, et cetera"*.
 */
export type SheHas =
  /** Nothing yet: her face and as far down as the counter. */
  | 'choosing'
  /** In her hand, or being eaten out of it: it, her hand and her face. */
  | 'inHand'
  /** On its string: the balloon, the string, her hand and her face. */
  | 'onString'
  /** On her head: all of it, and all of her face. */
  | 'onHead'
  /** On her back, turned to be seen. */
  | 'onBack';

/**
 * Where she stands to choose, at every stall: before the middle of its counter,
 * this far out from the front of it, metres. Jim, 27 December 2026: *"make the
 * player stand at the middle of the counter of the stall, not at the side near
 * the shopkeeper"*. The camera goes where she hides nothing.
 */
export const COUNTER_STAND_OFF = PLAYER_RADIUS + 0.16;

/** As much of a good as has to be seen: her shoulder or the next good may cover an edge of it. */
export const GOOD_SEEN = 0.93;

/** Half across her head with its hair, metres. */
const HEAD_WIDE = 0.74;
/** How far a hand, and candy floss held out in it, reaches to either side, and in front, metres. */
const HAND_REACH = 1.15;
const HAND_AHEAD = 0.45;
/** From the middle of her to the far side of a balloon over her hand, whichever that is. */
const BALLOON_ASIDE = 1.35;
/** The top of a balloon over its knot, metres: its ears and hat too. */
const BALLOON_HIGH = ANIMAL_BALLOON.neck + ANIMAL_BALLOON.radius * 1.3;
/** The hand a string is in, over her feet. */
const STRING_HAND = 1.05;

const _up = /* @__PURE__ */ new Vector3();
const _box = /* @__PURE__ */ new Box3();
const _corner = /* @__PURE__ */ new Vector3();
const _in = /* @__PURE__ */ new Matrix4();

/** How far her hat reaches round her head, metres: a sun hat is wider than her hair. */
function headWide(player: Player): number {
  const hat = player.hatShape;
  if (!hat) return HEAD_WIDE;
  // It pops up from nothing as it goes on, which is just when this is asked: measured at its full size.
  const now = hat.scale.x;
  hat.scale.setScalar(1);
  _box.setFromObject(hat);
  hat.scale.setScalar(now);
  hat.updateMatrixWorld(true);
  _in.copy(player.group.matrixWorld).invert();
  let wide = HEAD_WIDE;
  for (const x of [_box.min.x, _box.max.x]) {
    for (const z of [_box.min.z, _box.max.z]) {
      _corner.set(x, _box.min.y, z).applyMatrix4(_in); // flat-ok: a corner of a box
      wide = Math.max(wide, Math.abs(_corner.x), Math.abs(_corner.z));
    }
  }
  return Math.min(wide, 1.3);
}

/** Her, stood at `feet`, to be seen past: a picture that is not of her. */
export function pastHer(player: Player, feet: Readonly<Vector3>): ShotPart[] {
  return herParts(player, feet, 'choosing').map((part) => ({ ...part, frame: [], sight: [] }));
}

/** She changes size when this does. */
export function herSize(player: Player | null): string {
  return player ? `${player.topHeight.toFixed(2)} ${player.hatShape?.uuid ?? ''}` : '';
}

/** Her, stood at `feet`. `out`: the way she will be looking, or null for any. */
export function herParts(player: Player, feet: Readonly<Vector3>, has: SheHas): ShotPart[] {
  const up = upFor(feet.x, feet.y, feet.z, _up).clone();
  const at = (x: number, y: number, z: number): Vector3 => feet.clone().addScaledVector(up, y).add(_corner.set(x, 0, z)); // flat-ok: measured from her feet, along her own up
  const top = player.topHeight + 0.06;
  const wide = has === 'inHand' ? Math.max(headWide(player), HAND_REACH) : headWide(player);
  const round = (y: number, reach: number): Vector3[] => [at(reach, y, 0), at(-reach, y, 0), at(0, y, reach), at(0, y, -reach)];
  const face = [at(0, KID_HEAD_HEIGHT + 0.1, 0), at(0, KID_HEAD_HEIGHT - 0.2, 0), at(0, KID_HEAD_HEIGHT + 0.45, 0), ...round(KID_HEAD_HEIGHT + 0.15, 0.4)];
  const parts: ShotPart[] = [
    {
      what: 'the child',
      frame:
        has === 'choosing'
          ? // Her face, the way she looks at the counter: she may stand partly out of the picture, and the goods be bigger for it.
            [...round(KID_HEAD_HEIGHT - 0.2, 0.25), ...round(KID_HEAD_HEIGHT + 0.4, 0.25)]
          : [...round(0, 0.4), ...round(KID_HEAD_HEIGHT, wide), ...round(top, has === 'onHead' ? wide : 0.3)],
      sight: has === 'onBack' ? [at(0, 0.7, 0), at(0, 1, 0), ...round(0.85, 0.3)] : has === 'choosing' ? face : [...face, at(0, 0.6, 0)],
      seen: 0.99,
      bulks: [ballAt(at(0, KID_HEAD_HEIGHT + 0.12, 0), HEAD_WIDE, 0.74), ballAt(at(0, (KID_HEAD_HEIGHT + 0.3 + top) / 2, 0), wide * 0.75, Math.max(0.3, (top - KID_HEAD_HEIGHT - 0.3) / 2)), ballAt(at(0, 0.65, 0), 0.42, 0.6)],
    },
  ];
  if (has === 'inHand') parts.push({ what: 'what is in her hand', frame: [...round(1.35, HAND_AHEAD)], sight: round(0.85, 0.72), seen: 0.7, bulks: [] });
  if (has === 'onString') {
    const knot = STRING_HAND + HELD_STRING;
    parts.push({
      what: 'the balloon',
      frame: [knot, knot + STRING_VARIES + BALLOON_HIGH].flatMap((y) => round(y, BALLOON_ASIDE)),
      sight: [at(0, knot + ANIMAL_BALLOON.neck, 0), ...round(knot + ANIMAL_BALLOON.neck, ANIMAL_BALLOON.radius), ...[2.4, 3.1].filter((y) => y > top + 0.1).map((y) => at(0, y, 0))],
      seen: 0.99,
      bulks: [],
    });
  }
  return parts;
}
