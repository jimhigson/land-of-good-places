import type { SplitAxis } from './ViewLayout';

/**
 * **The angled split: where the line is, and what each child has of the
 * screen.** Pure arithmetic: no DOM, no camera, nothing of the game's.
 *
 * Jim, 1 Jan 2027: the line between two players' pictures is *"perpendicular
 * to the direction between the players"*, turning as they move. *"Each split
 * I think is guaranteed still to have at least one corner a hud can be put
 * in, in one of the corners of the display."*
 *
 * The line goes through the middle of the screen, so the two parts are the
 * same size whichever way it lies. It is kept as the angle of its **normal**:
 * the way from player one's part to player two's, in the page's own axes
 * (x to the right, y down), so 0 is "player two on the right" and a quarter
 * turn is "player two below". Every length is in page pixels.
 */

/** A rectangle whose numbers are written over: one object a region, for the life of the split. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One child's part of an angled screen. */
export interface Region {
  /** Its outline, x then y for each of {@link count} corners, going round. At most five. */
  readonly points: Float64Array;
  count: number;
  /** The smallest upright rectangle that holds it, in whole pixels. */
  readonly box: Box;
  /** Its middle (the middle of its area): where her camera puts her. */
  readonly middle: { x: number; y: number };
  /** Which corner of the display her pane is in ({@link CORNERS}), or -1 before the first choice. */
  corner: number;
  /** Her pane: the biggest upright rectangle in that corner that is wholly hers. */
  readonly pane: Box;
}

export function newRegion(): Region {
  return { points: new Float64Array(10), count: 0, box: { x: 0, y: 0, width: 1, height: 1 }, middle: { x: 0, y: 0 }, corner: -1, pane: { x: 0, y: 0, width: 1, height: 1 } };
}

/** The display's corners in the order a {@link Region.corner} counts them: top left, top right, bottom right, bottom left. Each is how far across and down, 0 or 1. */
export const CORNERS: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Her pane stays this far from the line, pixels: the line's own two bands are between the children. */
export const LINE_ROOM = 6;
/** A pane's sides are whole multiples of this, pixels, so the page is written to only now and then while the line turns. */
export const PANE_STEP = 8;
/** She keeps the corner she has until another would give her a pane this many times as big. */
export const CORNER_KEEPS = 1.5;

/** Which side of the line a place is on: under nought is player one's, over is player two's. Pixels from the line. */
export function sideOf(x: number, y: number, width: number, height: number, angle: number): number {
  return (x - width / 2) * Math.cos(angle) + (y - height / 2) * Math.sin(angle);
}

/** Whose part of the screen a place is in: 0 or 1. */
export function ownerAt(x: number, y: number, width: number, height: number, angle: number): number {
  return sideOf(x, y, width, height, angle) > 0 ? 1 : 0;
}

/**
 * Player `player`'s part of a screen `width` by `height` cut by the line whose
 * normal is at `angle`: its outline, its box and its middle, into `out`.
 */
export function cutRegion(width: number, height: number, angle: number, player: number, out: Region): Region {
  const sign = player === 0 ? -1 : 1;
  const nx = Math.cos(angle) * sign;
  const ny = Math.sin(angle) * sign;
  const cx = width / 2;
  const cy = height / 2;
  const { points } = out;
  let count = 0;
  // The screen's own four corners, going round, each kept if it is hers; and where the line crosses a side, that place.
  for (let i = 0; i < 4; i += 1) {
    const ax = CORNERS[i]![0] * width;
    const ay = CORNERS[i]![1] * height;
    const next = CORNERS[(i + 1) % 4]!;
    const bx = next[0] * width;
    const by = next[1] * height;
    const a = (ax - cx) * nx + (ay - cy) * ny;
    const b = (bx - cx) * nx + (by - cy) * ny;
    if (a >= 0 && count < 5) {
      points[2 * count] = ax;
      points[2 * count + 1] = ay;
      count += 1;
    }
    if (a >= 0 !== b >= 0 && count < 5) {
      const t = a / (a - b);
      points[2 * count] = ax + (bx - ax) * t;
      points[2 * count + 1] = ay + (by - ay) * t;
      count += 1;
    }
  }
  out.count = count;
  let left = width;
  let top = height;
  let right = 0;
  let bottom = 0;
  let area = 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < count; i += 1) {
    const x = points[2 * i]!;
    const y = points[2 * i + 1]!;
    const j = (i + 1) % count;
    const x2 = points[2 * j]!;
    const y2 = points[2 * j + 1]!;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    const cross = x * y2 - x2 * y;
    area += cross;
    mx += (x + x2) * cross;
    my += (y + y2) * cross;
  }
  const { box, middle } = out;
  box.x = Math.max(0, Math.floor(left));
  box.y = Math.max(0, Math.floor(top));
  box.width = Math.max(1, Math.min(width, Math.ceil(right)) - box.x);
  box.height = Math.max(1, Math.min(height, Math.ceil(bottom)) - box.y);
  if (Math.abs(area) > 1e-6) {
    middle.x = mx / (3 * area);
    middle.y = my / (3 * area);
  } else {
    middle.x = cx;
    middle.y = cy;
  }
  return out;
}

/**
 * **The biggest upright rectangle in one corner of the display that is wholly
 * player `player`'s**, {@link LINE_ROOM} clear of the line, into `out`; its
 * area is the answer, nought if that corner is not hers at all.
 *
 * Her part is everything on her side of one straight line, so a rectangle is
 * hers when its four corners are. For a line straight up the screen that is
 * her whole half, as the straight split's pane is.
 */
export function paneIn(width: number, height: number, angle: number, player: number, corner: number, out: Box): number {
  const sign = player === 0 ? -1 : 1;
  const nx = Math.cos(angle) * sign;
  const ny = Math.sin(angle) * sign;
  const [across, down] = CORNERS[corner]!;
  // How far inside her part the corner is, and what a pixel along each side of the rectangle costs of that.
  const spare = (across * width - width / 2) * nx + (down * height - height / 2) * ny - LINE_ROOM;
  const a = (across === 0 ? 1 : -1) * nx;
  const b = (down === 0 ? 1 : -1) * ny;
  let w = width;
  let h = height;
  if (spare <= 0) {
    w = 0;
    h = 0;
  } else if (a < -1e-9 && b < -1e-9) {
    // Both sides run towards the line: the biggest is half of what there is each way, unless the screen ends first.
    w = spare / (2 * -a);
    h = spare / (2 * -b);
    if (w > width) {
      w = width;
      h = (spare + width * a) / -b;
    } else if (h > height) {
      h = height;
      w = (spare + height * b) / -a;
    }
    // No narrower and no lower than her buttons want, where the screen has that much: a long thin one is no use to her.
    if (w < WIDE_ENOUGH) {
      w = Math.min(WIDE_ENOUGH, width / 2 - LINE_ROOM);
      h = Math.min(height, (spare + w * a) / -b);
    } else if (h < WIDE_ENOUGH) {
      h = Math.min(WIDE_ENOUGH, height / 2 - LINE_ROOM);
      w = Math.min(width, (spare + h * b) / -a);
    }
  } else if (a < -1e-9) w = Math.min(width, spare / -a);
  else if (b < -1e-9) h = Math.min(height, spare / -b);
  w = Math.max(0, Math.min(width, Math.floor(w / PANE_STEP) * PANE_STEP));
  h = Math.max(0, Math.min(height, Math.floor(h / PANE_STEP) * PANE_STEP));
  // A side that reaches the far edge of the screen is all of it, odd pixels and all.
  if (width - w < PANE_STEP && (a >= -1e-9 || spare + width * a + Math.min(0, b) * h >= 0)) w = width;
  if (height - h < PANE_STEP && (b >= -1e-9 || spare + height * b + Math.min(0, a) * w >= 0)) h = height;
  out.width = w;
  out.height = h;
  out.x = across === 0 ? 0 : width - w;
  out.y = down === 0 ? 0 : height - h;
  return w * h;
}

/** A pane is made at least this wide and this tall, pixels, the one at the cost of the other. */
const WIDE_ENOUGH = 200;

const _try: Box = { x: 0, y: 0, width: 0, height: 0 };
/** What {@link _try} is worth as a pane: its area, and much less where it is too narrow or too low for her buttons. */
function worth(area: number): number {
  const fits = Math.min(1, _try.width / FITS) * Math.min(1, _try.height / FITS);
  return area * fits ** 8;
}
/** Her pause button and her hop button one over the other, or her column beside either, want this much, pixels. */
const FITS = 184;

/**
 * **Which corner of the display her pane is in**, and the pane, into
 * `region`. The corner she has is kept until another would give her
 * {@link CORNER_KEEPS} times the room, or hers is no longer hers at all: so
 * the pane does not hop from corner to corner while the line turns about the
 * place where two are as good as each other. True when the corner changed.
 */
export function choosePane(width: number, height: number, angle: number, player: number, region: Region): boolean {
  const had = region.corner;
  let best = -1;
  let bestArea = 0;
  let bestWidth = 0;
  let bestHeight = 0;
  for (let corner = 0; corner < 4; corner += 1) {
    const area = worth(paneIn(width, height, angle, player, corner, _try));
    if (area > bestArea) {
      best = corner;
      bestArea = area;
      bestWidth = _try.width;
      bestHeight = _try.height;
    }
  }
  let corner = best < 0 ? Math.max(0, had) : best;
  if (had >= 0 && had !== best) {
    const kept = worth(paneIn(width, height, angle, player, had, _try));
    // Big enough to hold her buttons, and not so much smaller than the best.
    if (kept * CORNER_KEEPS >= bestArea && _try.width >= Math.min(bestWidth, MIN_WIDE) && _try.height >= Math.min(bestHeight, MIN_TALL)) corner = had;
  }
  paneIn(width, height, angle, player, corner, region.pane);
  region.corner = corner;
  return corner !== had;
}

/** A kept corner's pane is at least this wide and this tall, pixels, or as wide and tall as the better one: under that her buttons do not fit and the better corner is taken at once. */
const MIN_WIDE = 270;
const MIN_TALL = 280;

/**
 * **How many of her buttons go side by side** in a pane this wide, pixels:
 * the row and, beside it, the pause button or the hop button. A phone's pane
 * has room for two or for one, and the rest go under; 0 is not even for one
 * beside her hop button at the foot, so her column is over that.
 */
export function buttonsAcross(width: number, down: boolean): 0 | 1 | 2 | 3 {
  return width >= 380 ? 3 : width >= (down ? 300 : 268) ? 2 : down && width < 200 ? 0 : 1;
}

/**
 * Where her hop button goes, if not the bottom right of her pane: on a small
 * screen the foot of an upper pane is in the middle of the screen, and she is
 * standing there. `up`: straight under her pause button. `left`: the other
 * end of the foot.
 */
export function hopPlace(corner: number, pane: Readonly<Box>): 'foot' | 'left' | 'up' {
  if (corner >= 2) return 'foot';
  if (buttonsAcross(pane.width, false) < 2) return 'up';
  return corner === 0 && pane.width < 380 && pane.height >= 280 ? 'left' : 'foot';
}

// --- the turn ----------------------------------------------------------------

/** `angle` brought into -π..π. */
export function wrapAngle(angle: number): number {
  let a = angle % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  else if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * The straight line nearest a line whose normal is at `angle`: up the screen
 * where it is divided side by side, across it where one is above the other,
 * and player one on whichever side she is nearer to already.
 */
export function straightNear(axis: SplitAxis, angle: number): number {
  if (axis === 'columns') return Math.cos(angle) >= 0 ? 0 : Math.PI;
  return Math.sin(angle) >= 0 ? Math.PI / 2 : -Math.PI / 2;
}

/** The straight split as it has always been: player one on the left, or on top. */
export function straightFirst(axis: SplitAxis): number {
  return axis === 'columns' ? 0 : Math.PI / 2;
}

/** Whether a straight line at `angle` has player one on the right, or underneath: the other way round from {@link straightFirst}. */
export function straightFlipped(axis: SplitAxis, angle: number): boolean {
  return axis === 'columns' ? Math.cos(angle) < 0 : Math.sin(angle) < 0;
}

/** How long the line takes to come most of the way round to where the children have walked, seconds. */
export const TURN_SECONDS = 0.35;
/** The same, turning straight for something that needs a rectangle. */
export const STRAIGHTEN_SECONDS = 0.07;
/** And no faster than this. */
export const STRAIGHTEN_FASTEST = 10;
/** The line never turns faster than this, radians a second, however fast the way between the children does. */
export const TURN_FASTEST = 2.6;
/** Turning straight, it is there when it is this near, radians. */
export const STRAIGHT_WITHIN = 0.006;
/** Children nearer each other than this on the screen's own axes do not turn the line, metres: the way between them swings wildly as they pass. */
export const TURN_APART = 5;

/**
 * **The line a frame later**: `angle` eased towards `target` the short way
 * round, most of the way in `seconds`, never faster than `fastest` radians a
 * second (so two children passing close cannot spin it).
 */
export function turnToward(angle: number, target: number, dt: number, seconds: number, fastest: number): number {
  const apart = wrapAngle(target - angle);
  const most = fastest * dt;
  const step = apart * (1 - Math.exp(-dt / Math.max(1e-6, seconds)));
  return wrapAngle(angle + Math.max(-most, Math.min(most, step)));
}
