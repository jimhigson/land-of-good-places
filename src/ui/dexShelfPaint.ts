import type { LayoutSection, Rect } from './dexShelfLayout';
import { PLATE_LINE } from './dexShelfLayout';
import { iconImage, type IconName } from '../core/icons';

/** The size the shelf's drawings are decoded at: a heading or a cubby, at a phone's pixel ratio. */
export const SHELF_ICON_PX = 128;

/**
 * **The Cute-o-dex shelf's words, painted** — each section's heading, every
 * name plate and every "×2" badge, onto one canvas per section that the 3D
 * shelf (`DexShelfView`) wears as a texture.
 *
 * Painted at the screen's own pixel density, the same size in CSS pixels as
 * the plate it goes on, so the shelf draws it texel for pixel: as crisp as
 * page text, and at exactly the TEXT RULE's sizes — the plate's words at the
 * root scale (`minTextPx`), the heading's picture at `--lgp-text-lg`. The
 * colours are the ones the DOM shelf had (`.dex-cubby-label` and friends).
 *
 * Only the painted strips are stored — the heading, then each row's plates,
 * then the badges — never the open cubbies between them, so a shelf of a
 * hundred things costs a few megabytes of texture rather than a screenful per
 * row.
 */

export const SHELF_COLOURS = {
  /** `.dex-shelf`'s border: the bookcase's own wood. */
  caseWood: 0xb37f4f,
  /** `.dex-cubby`'s border: the front edge round each space. */
  frame: 0xd2a06a,
  /** …pink while the thing in it is in use. */
  frameInUse: 0xff7fb6,
  /** `.dex-cubby-label`: the name plate. */
  plate: 0xe6bd8c,
  plateInUse: 0xffd3e7,
  ink: 0x4a3a52,
  badge: 0xff7fb6,
} as const;

/** `.dex-cubby[data-found='false'] .dex-cubby-label`: a missing thing's plate is faded. */
export const MISSING_PLATE_ALPHA = 0.55;
/** `.dex-tally`. */
const TALLY_ALPHA = 0.6;

export interface PaintCubby {
  readonly id: string;
  readonly found: boolean;
  readonly inUse: boolean;
  /** How many she has; a badge shows when it is more than one. */
  readonly count: number;
}

export interface PaintSection {
  readonly title: string;
  /** The heading's picture, drawn (a thing's own icon) — or `null` for {@link glyph}. */
  readonly picture: CanvasImageSource | null;
  readonly glyph: IconName;
  readonly tally: string | null;
  readonly cubbies: readonly PaintCubby[];
}

/** `.dex-star`: a white-ringed button with a ⭐ on it. */
const STAR_RING = 0.1875;
const STAR_TOP = 0xffffff;
const STAR_BOTTOM = 0xffe9a8;

export interface PaintStyle {
  /** The root scale, CSS px: the size of a plate's words. */
  readonly unit: number;
  readonly dpr: number;
  /** The page's own font, `--lgp-font`. */
  readonly family: string;
}

/** One painted rectangle: where it goes on the shelf, and where it is on the canvas — both CSS px. */
export interface PaintedQuad {
  readonly at: Rect;
  readonly from: Rect;
  /** Drawn in front of the shelf's face by this much — badges stand over the openings. */
  readonly lift: number;
}

export interface PaintedSection {
  readonly canvas: HTMLCanvasElement;
  /** CSS pixels; the canvas is this times the device pixel ratio. */
  readonly width: number;
  readonly height: number;
  readonly quads: readonly PaintedQuad[];
  /** Where each plate was painted, and its words — read back by the checks, never by the game. */
  readonly plates: ReadonlyMap<string, PaintedPlate>;
}

export interface PaintedPlate {
  readonly words: string;
  readonly inUse: boolean;
  /** Where on the canvas, CSS px. */
  readonly from: Rect;
}

/**
 * A painted font, `rem` times the root scale — and never under 1: the TEXT
 * RULE's minimum, which `check:text` holds the stylesheet to and cannot see
 * in a canvas. Every word on the shelf is sized through this.
 */
function textFont(style: Pick<PaintStyle, 'unit' | 'family'>, rem: number, weight = ''): string {
  return `${weight ? `${weight} ` : ''}${Math.max(1, rem) * style.unit}px ${style.family}`;
}

/** The plate font at the root scale. */
export function plateFont(style: Pick<PaintStyle, 'unit' | 'family'>): string {
  return textFont(style, 1, '800');
}

/**
 * A wrapper for {@link layoutShelf}'s `wrap`: breaks words onto lines no wider
 * than `maxWidth`, and a word too long for a line by its letters, as
 * `overflow-wrap: anywhere` did.
 */
export function plateWrapper(style: Pick<PaintStyle, 'unit' | 'family'>): (text: string, maxWidth: number) => string[] {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return (text) => [text];
  ctx.font = plateFont(style);
  const fits = (text: string, maxWidth: number): boolean => ctx.measureText(text).width <= maxWidth;
  return (text, maxWidth) => {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const tried = line ? `${line} ${word}` : word;
      if (fits(tried, maxWidth)) {
        line = tried;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      // A word wider than the plate on its own breaks between letters.
      let rest = word;
      while (!fits(rest, maxWidth) && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && !fits(rest.slice(0, cut), maxWidth)) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    if (line || lines.length === 0) lines.push(line);
    return lines;
  };
}

/** A badge's size: `.dex-badge`, which held "×2" in the plate's words. */
function badgeSize(ctx: CanvasRenderingContext2D, text: string, unit: number): { w: number; h: number } {
  const h = Math.round(unit * 1.6);
  const w = Math.max(unit * 1.7, ctx.measureText(text).width + unit * 0.625 + unit * 0.25);
  return { w: Math.ceil(w), h };
}

export function paintSection(layout: LayoutSection, section: PaintSection, style: PaintStyle): PaintedSection {
  const { unit, dpr } = style;
  const snap = (value: number): number => Math.ceil(value * dpr) / dpr;
  const originX = layout.bookcase.x;
  const width = layout.bookcase.w;

  // Measure first: the canvas is sized once, before anything is painted.
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) throw new Error('2D canvas unavailable — cannot paint the Cute-o-dex shelf.');
  measure.font = plateFont(style);

  type Job = { at: Rect; from: Rect; lift: number; paint: (ctx: CanvasRenderingContext2D, x: number, y: number) => void };
  const jobs: Job[] = [];
  let cursor = 0;

  // The heading: picture, title, and the tally on the right.
  const heading = layout.heading;
  jobs.push({
    at: heading,
    from: { x: heading.x - originX, y: cursor, w: heading.w, h: heading.h },
    lift: 0,
    paint: (ctx, x, y) => paintHeading(ctx, x, y, heading, layout.star, section, style),
  });
  cursor = snap(cursor + heading.h);

  // The plates, a row at a time: a strip the bookcase's width per row.
  const plates = new Map<string, PaintedPlate>();
  const rows = new Map<number, number>();
  for (const cubby of layout.cubbies) {
    let rowTop = rows.get(cubby.row);
    if (rowTop === undefined) {
      rowTop = cursor;
      rows.set(cubby.row, rowTop);
      cursor = snap(cursor + cubby.plate.h);
    }
    const data = section.cubbies[cubby.index - (layout.cubbies[0]?.index ?? 0)];
    const found = data?.found ?? false;
    const inUse = data?.inUse ?? false;
    const plate = cubby.plate;
    const from: Rect = { x: plate.x - originX, y: rowTop, w: plate.w, h: plate.h };
    plates.set(cubby.id, { words: cubby.lines.join(' '), inUse, from });
    jobs.push({
      at: plate,
      from,
      lift: 0,
      paint: (ctx, x, y) => paintPlate(ctx, x, y, plate, cubby.lines, found, inUse, style),
    });
  }

  // The badges, along the bottom.
  let badgeX = 0;
  let badgeRowHeight = 0;
  for (const cubby of layout.cubbies) {
    const data = section.cubbies[cubby.index - (layout.cubbies[0]?.index ?? 0)];
    if (!data || !data.found || data.count <= 1) continue;
    const text = `×${data.count}`;
    const size = badgeSize(measure, text, unit);
    if (badgeX + size.w > width) {
      badgeX = 0;
      cursor = snap(cursor + badgeRowHeight);
      badgeRowHeight = 0;
    }
    // `.dex-badge`: top right of the opening, a quarter in.
    const inset = Math.round(unit * 0.25 * dpr) / dpr;
    const at: Rect = {
      x: cubby.opening.x + cubby.opening.w - inset - size.w,
      y: cubby.opening.y + inset,
      w: size.w,
      h: size.h,
    };
    jobs.push({
      at,
      from: { x: badgeX, y: cursor, w: size.w, h: size.h },
      lift: 2,
      paint: (ctx, x, y) => paintBadge(ctx, x, y, size, text, style),
    });
    badgeX = snap(badgeX + size.w + 1);
    badgeRowHeight = Math.max(badgeRowHeight, size.h);
  }
  cursor = snap(cursor + badgeRowHeight);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * dpr));
  canvas.height = Math.max(1, Math.ceil(cursor * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable — cannot paint the Cute-o-dex shelf.');
  ctx.scale(dpr, dpr);
  ctx.textBaseline = 'middle';
  for (const job of jobs) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(job.from.x, job.from.y, job.from.w, job.from.h);
    ctx.clip();
    job.paint(ctx, job.from.x, job.from.y);
    ctx.restore();
  }
  return {
    canvas,
    // The canvas's own size, so a painted pixel maps to exactly one texel.
    width: canvas.width / dpr,
    height: canvas.height / dpr,
    quads: jobs.map(({ at, from, lift }) => ({ at, from, lift })),
    plates,
  };
}

function paintHeading(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rect: Rect,
  star: Rect | null,
  section: PaintSection,
  style: PaintStyle,
): void {
  const { unit } = style;
  const middle = y + rect.h / 2;
  let right = x + rect.w - unit * 0.125;
  if (star) {
    // Where it is on the canvas: the heading's own left edge is `x`.
    const cx = x + (star.x - rect.x) + star.w / 2;
    const r = star.w / 2;
    ctx.beginPath();
    ctx.arc(cx, middle, r, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    const fill = ctx.createLinearGradient(0, middle - r, 0, middle + r * 2);
    fill.addColorStop(0, css(STAR_TOP));
    fill.addColorStop(1, css(STAR_BOTTOM));
    ctx.beginPath();
    ctx.arc(cx, middle, r - unit * STAR_RING, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    const starPx = unit * 1.3;
    const starPicture = iconImage('star', SHELF_ICON_PX);
    if (starPicture) ctx.drawImage(starPicture, cx - starPx / 2, middle - starPx / 2, starPx, starPx);
    right = x + (star.x - rect.x) - unit * 0.5;
  }
  const icon = unit * 1.3;
  let left = x + unit * 0.125;
  if (section.picture) {
    ctx.drawImage(section.picture, left, middle - icon / 2, icon, icon);
  } else {
    // The heading's own drawing (`core/icons.ts`); warmed before the shelf opens.
    const drawing = iconImage(section.glyph, SHELF_ICON_PX);
    if (drawing) ctx.drawImage(drawing, left, middle - icon / 2, icon, icon);
  }
  left += icon + unit * 0.5;
  ctx.font = plateFont(style);
  ctx.fillStyle = css(SHELF_COLOURS.ink);
  ctx.textAlign = 'left';
  ctx.fillText(section.title, left, middle);
  if (section.tally) {
    ctx.globalAlpha = TALLY_ALPHA;
    ctx.font = textFont(style, 1, '700');
    ctx.textAlign = 'right';
    ctx.fillText(section.tally, right, middle);
    ctx.globalAlpha = 1;
  }
}

function paintPlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rect: Rect,
  lines: readonly string[],
  found: boolean,
  inUse: boolean,
  style: PaintStyle,
): void {
  const { unit } = style;
  // The DOM faded a missing thing's whole plate over the bookcase's wood;
  // painted here as the colour that made.
  const ground = inUse ? SHELF_COLOURS.plateInUse : SHELF_COLOURS.plate;
  ctx.fillStyle = found ? css(ground) : mix(ground, SHELF_COLOURS.caseWood, 1 - MISSING_PLATE_ALPHA);
  ctx.fillRect(x, y, rect.w, rect.h);
  ctx.font = plateFont(style);
  ctx.fillStyle = css(SHELF_COLOURS.ink);
  ctx.textAlign = 'center';
  if (!found) {
    ctx.globalAlpha = MISSING_PLATE_ALPHA;
    ctx.letterSpacing = `${unit * 0.125}px`;
  }
  const line = PLATE_LINE * unit;
  const top = y + rect.h / 2 - (line * lines.length) / 2;
  lines.forEach((words, index) => ctx.fillText(words, x + rect.w / 2, top + line * (index + 0.5)));
  ctx.globalAlpha = 1;
  ctx.letterSpacing = '0px';
}

function paintBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: { w: number; h: number },
  text: string,
  style: PaintStyle,
): void {
  const { unit } = style;
  const border = unit * 0.125;
  const radius = size.h / 2;
  ctx.beginPath();
  ctx.roundRect(x, y, size.w, size.h, radius);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x + border, y + border, size.w - border * 2, size.h - border * 2, radius - border);
  ctx.fillStyle = css(SHELF_COLOURS.badge);
  ctx.fill();
  ctx.font = plateFont(style);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.fillText(text, x + size.w / 2, y + size.h / 2);
}

/**
 * A secret's drawing, painted for its cubby: the deed has no model, so a drawing
 * stands in the space — as a silhouette until it is done, the drawing with every
 * colour crushed out of it (`.dex-icon--hidden` did this with a CSS filter).
 */
export function paintEmoji(icon: IconName, sizePx: number, dpr: number, hidden: boolean): HTMLCanvasElement {
  const side = Math.ceil(sizePx * 1.3 * dpr);
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const drawing = iconImage(icon, SHELF_ICON_PX);
  if (drawing) {
    const px = sizePx * dpr;
    ctx.drawImage(drawing, (side - px) / 2, (side - px) / 2, px, px);
  }
  if (hidden) {
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
    ctx.fillRect(0, 0, side, side);
  }
  return canvas;
}

/**
 * **For the checks**: how strongly a plate was painted, read back off the
 * painted pixels — 1 for a found thing's plate, {@link MISSING_PLATE_ALPHA}
 * for a missing one's, faded towards the bookcase's wood. Read from the
 * plate's own ground in its top-left corner, clear of its words. `null` for a
 * plate this section did not paint.
 */
export function plateStrength(painted: PaintedSection, id: string): number | null {
  const plate = painted.plates.get(id);
  const ctx = painted.canvas.getContext('2d');
  if (!plate || !ctx) return null;
  const dpr = painted.canvas.width / painted.width;
  const pixel = ctx.getImageData(Math.floor((plate.from.x + 1) * dpr), Math.floor((plate.from.y + 1) * dpr), 1, 1).data;
  const ground = plate.inUse ? SHELF_COLOURS.plateInUse : SHELF_COLOURS.plate;
  const wood = SHELF_COLOURS.caseWood;
  // Along the channel the fade moves furthest: how far from the plate's own colour towards the wood.
  let spread = 0;
  let toward = 0;
  [16, 8, 0].forEach((shift, channel) => {
    const from = (ground >> shift) & 0xff;
    const to = (wood >> shift) & 0xff;
    if (Math.abs(to - from) <= spread) return;
    spread = Math.abs(to - from);
    toward = ((pixel[channel] ?? 0) - from) / (to - from);
  });
  return 1 - toward;
}

function css(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function mix(a: number, b: number, amount: number): string {
  const channel = (shift: number): number => {
    const from = (a >> shift) & 0xff;
    const to = (b >> shift) & 0xff;
    return Math.round(from + (to - from) * amount);
  };
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}
