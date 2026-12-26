import { Color, DataUtils } from 'three';
import { libraryBookcaseSize } from '../../art/models/libraryAssets';
import { SHELF_LAMP_LENGTH, SHELF_LAMP_OUT } from '../../art/models/shelfLampPlan';
import { clamp, lerp, smoothstep } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import type { BulbPicture } from '../BulbLight';
import type { DenLamp } from './roomShell';
import {
  LIBRARY_BOOKCASES,
  LIBRARY_DEN_INNER,
  LIBRARY_DOOR_X,
  LIBRARY_FLOOR_Y,
  LIBRARY_FURNITURE,
  LIBRARY_HALF_X,
  LIBRARY_HALF_Z,
  LIBRARY_OLDER_INNER,
  LIBRARY_ORIGIN_X,
  LIBRARY_ORIGIN_Z,
  LIBRARY_STANDING_LAMPS,
  libraryDenContains,
  libraryOlderContains,
} from './layout';

/**
 * **The light of the lamps along the bookcases** (Jim, 26 December 2026: *"add
 * more lamps as the solution, on the bookcases to illuminate them from the
 * top"*): each shines down over its case's books, brightest at the top shelf,
 * and spills a little on the floor in front.
 *
 * The room's point lights are spent, and three charges every pixel for every
 * one. So these are not lights: all of them are one small picture of the light
 * that falls on the library from above, worked out once, exactly as the fairy
 * lights light the park (`BulbLight.ts`, `core/bulbLightShader.ts`), whose
 * place it takes while she is in here. Every lit material reads that picture
 * already, so a lamp more costs nothing, no shader is made for it, and she is
 * lit by it as she walks past.
 */

/** Where one lamp hangs: over the books at `x`, `z` (the middle of its case's front, room-local), facing `facing`, `half` its glass's half length. */
interface ShelfLamp {
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  readonly half: number;
  /** Its glass, over the floor. */
  readonly y: number;
  /** How far behind its case's front its light goes: to the case's back, or halfway through a stack. */
  readonly behind: number;
  /** How far out from the case's front its light goes, and past the glass's ends. */
  readonly reach: number;
  readonly past: number;
  /** How bright it is in front of the case. */
  readonly aisle: number;
  readonly space: Space;
  /** A floor lamp: its light is a round pool about it, not a strip along a shelf. */
  readonly round?: true;
}

/** Light goes through no wall: a lamp lights its own space alone. */
type Space = 'room' | 'den' | 'older';
const spaceAt = (x: number, z: number): Space => (libraryDenContains(x, z) ? 'den' : libraryOlderContains(x, z) ? 'older' : 'room');

/** How bright its light is on the books, and on what stands in front of them: her, and the floor. */
const ON_THE_BOOKS = 1.9;
const IN_THE_AISLE = 1.2;
/** It is all on the books this far out from the case's front, past the big readable ones; on the aisle's by the next, and gone by the last. */
const BOOKS_TO = 0.3;
const AISLE_FROM = 0.65;
const AISLE_TO = 3.2;
/** A knee-high case has the open floor by the way in before it, not an aisle: its light goes further, and falls as from this height, so it is not all lost along the boards. */
const LOW_REACH = 7.5;
const LOW_FROM = 2.6;
/** And it is brighter there, on her face as she comes in. */
const LOW_AISLE = 1.8;
/** And gone this far past the glass's ends. */
const PAST_THE_END = 2.6;
/** How much of it is lost with each metre it falls, so the top shelf is the brightest and the floor has only a little. */
const LOST_A_METRE = 0.13;
/** Its glass is this far under its case's top, for the light: it shines down on the books and none of it on the wood it stands on. */
const UNDER_THE_TOP = 0.05;

/** How far from the glass's own warm yellow to white its light is: as warm as the glass, every book on a shelf is the same tan. */
const PALE = 0.4;
/** On the floor it is warmer. */
const PALE_FLOOR = 0.12;

/** A floor lamp's: how bright, how far it goes, and the height it falls from, over her head so it lights her from above. */
const FLOOR_LAMP = 1.2;
const FLOOR_LAMP_REACH = 5;
const FLOOR_LAMP_FROM = 2.4;
/** Over the den's books, and before them: cosier in there. */
const DEN_AISLE = 1;
/** What all the lamps together leave everywhere, falling straight down: no floor is dark between two of them. */
const EVERYWHERE = 0.75;
/** Away from the books, how much the light comes from overhead instead of from the nearest lamp: else the floor is in waves, bright and dark, as the nearest lamp changes. */
const FROM_OVERHEAD = 0.8;
/** No light in the picture is brighter than this, however many lamps meet. */
const BRIGHTEST = 1.9;

/** Metres to a texel. */
const TEXEL = 0.25;

/** The lamp over the way out (`roomShell.ts`), on the floor she first walks in on. */
const EXIT_LAMP: ShelfLamp = { x: LIBRARY_DOOR_X, z: LIBRARY_HALF_Z, facing: 180, half: SHELF_LAMP_LENGTH / 2, y: LOW_FROM, behind: 0.5, reach: LOW_REACH, past: LOW_REACH / 2, aisle: LOW_AISLE, space: 'room' };

/** Every lamp: one over each face of books of every case, and the one over the way out. */
function shelfLamps(den: readonly DenLamp[]): ShelfLamp[] {
  const cases = LIBRARY_BOOKCASES.flatMap((spec) => {
    const { depth, height } = libraryBookcaseSize(spec.kind);
    const stack = spec.kind === 'stack';
    const low = spec.kind === 'low';
    return (stack ? [spec.facing, spec.facing + 180] : [spec.facing]).map((facing): ShelfLamp => {
      const yaw = (facing * Math.PI) / 180;
      // A wall case's place is its back, a stack's its middle.
      const out = stack ? depth / 2 : depth;
      const x = spec.at.x + Math.sin(yaw) * out;
      const z = spec.at.z + Math.cos(yaw) * out;
      return { x, z, facing, half: SHELF_LAMP_LENGTH / 2, y: low ? LOW_FROM : height - UNDER_THE_TOP, behind: out, reach: low ? LOW_REACH : AISLE_TO, past: low ? LOW_REACH / 2 : PAST_THE_END, aisle: low ? LOW_AISLE : IN_THE_AISLE, space: spaceAt(x, z) };
    });
  });
  const denCases = den.map(({ x, z, facing, half, y }): ShelfLamp => ({ x, z, facing, half, y: y - UNDER_THE_TOP, behind: 0.6, reach: AISLE_TO, past: PAST_THE_END, aisle: DEN_AISLE, space: 'den' }));
  // The lamps that stand about, and those of the furniture with no point light of their own.
  const unlit = LIBRARY_FURNITURE.filter((piece) => (piece.kind === 'floorLamp' || piece.kind === 'readingLamp') && !piece.pool).map((piece) => piece.at);
  const standing = [...LIBRARY_STANDING_LAMPS, ...unlit].map(({ x, z }): ShelfLamp => ({ x, z, facing: 0, half: 0, y: FLOOR_LAMP_FROM, behind: FLOOR_LAMP_REACH, reach: FLOOR_LAMP_REACH, past: 1, aisle: FLOOR_LAMP, space: spaceAt(x, z), round: true }));
  return [...cases, EXIT_LAMP, ...denCases, ...standing];
}

/** The picture of them all, in world metres. */
export function shelfLightPicture(den: readonly DenLamp[]): BulbPicture {
  const x0 = LIBRARY_DEN_INNER.west - 1;
  const z0 = -LIBRARY_HALF_Z - 1;
  const wide = Math.ceil((LIBRARY_OLDER_INNER.east + 1 - x0) / TEXEL);
  const deep = Math.ceil((LIBRARY_HALF_Z + 1 - z0) / TEXEL);
  const midX = x0 + (wide * TEXEL) / 2;
  const midZ = z0 + (deep * TEXEL) / 2;
  const paleAt = (share: number): Color => new Color(PALETTE.fairyWarm).lerp(new Color(PALETTE.snow), share);
  const onBooks = paleAt(PALE);
  const onFloor = paleAt(PALE_FLOOR);
  const colour = new Color();
  const lamps = shelfLamps(den).map((lamp) => ({ ...lamp, sin: Math.sin((lamp.facing * Math.PI) / 180), cos: Math.cos((lamp.facing * Math.PI) / 180) }));
  const data = new Uint16Array(wide * deep * 2 * 4);
  for (let j = 0; j < deep; j += 1) {
    for (let i = 0; i < wide; i += 1) {
      const x = x0 + (i + 0.5) * TEXEL;
      const z = z0 + (j + 0.5) * TEXEL;
      const space = Math.abs(x) < LIBRARY_HALF_X ? 'room' : spaceAt(x, z);
      const inside = space !== 'room' || Math.abs(z) < LIBRARY_HALF_Z;
      let most = inside ? EVERYWHERE * EVERYWHERE : 0;
      let books = 0;
      const down = inside ? Math.pow(EVERYWHERE, 4) : 0;
      let all = down;
      let fromX = x * down;
      let fromY = FLOOR_LAMP_FROM * down;
      let fromZ = z * down;
      for (const lamp of lamps) {
        if (lamp.space !== space) continue;
        const dx = x - lamp.x;
        const dz = z - lamp.z;
        const along = dx * lamp.cos - dz * lamp.sin;
        const out = dx * lamp.sin + dz * lamp.cos;
        if (out < -lamp.behind || out > lamp.reach) continue;
        const past = Math.max(0, Math.abs(along) - lamp.half) / lamp.past;
        const much = lamp.round
          ? lamp.aisle * (1 - smoothstep(0.4, lamp.reach, Math.hypot(dx, dz)))
          : lerp(ON_THE_BOOKS, lamp.aisle, smoothstep(BOOKS_TO, AISLE_FROM, out)) * (1 - smoothstep(AISLE_FROM, lamp.reach, out)) * (1 - smoothstep(0, 1, past));
        if (much <= 0) continue;
        // The nearest part of the nearest lamp: to the fourth, so between two shelves it swings over from one to the other.
        if (!lamp.round) books = Math.max(books, (1 - smoothstep(BOOKS_TO, AISLE_FROM, out)) * (1 - smoothstep(0, 0.4, past)));
        const w = Math.pow(much, 4);
        const at = clamp(along, -lamp.half, lamp.half);
        most += much * much;
        all += w;
        fromX += (lamp.x + at * lamp.cos + (lamp.round ? 0 : SHELF_LAMP_OUT) * lamp.sin) * w;
        fromY += lamp.y * w;
        fromZ += (lamp.z - at * lamp.sin + (lamp.round ? 0 : SHELF_LAMP_OUT) * lamp.cos) * w;
      }
      if (all <= 0) continue;
      // Where lamps meet it is brighter, but not twice as bright.
      most = Math.min(BRIGHTEST, Math.sqrt(most));
      colour.copy(onFloor).lerp(onBooks, books);
      const overhead = FROM_OVERHEAD * (1 - books);
      const o = (j * wide + i) * 4;
      const up = o + wide * deep * 4;
      data[o] = DataUtils.toHalfFloat(colour.r * most);
      data[o + 1] = DataUtils.toHalfFloat(colour.g * most);
      data[o + 2] = DataUtils.toHalfFloat(colour.b * most);
      data[up] = DataUtils.toHalfFloat(lerp(fromX / all, x, overhead) - midX);
      data[up + 1] = DataUtils.toHalfFloat(LIBRARY_FLOOR_Y + lerp(fromY / all, FLOOR_LAMP_FROM, overhead));
      data[up + 2] = DataUtils.toHalfFloat(lerp(fromZ / all, z, overhead) - midZ);
      data[up + 3] = DataUtils.toHalfFloat(1);
    }
  }
  return { data, wide, deep, x0: LIBRARY_ORIGIN_X + x0, z0: LIBRARY_ORIGIN_Z + z0, texel: TEXEL, fades: LOST_A_METRE };
}
