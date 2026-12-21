/**
 * **Where everything on the Cute-o-dex shelf goes** — one pure function from
 * the shelf's sections and the screen to a rectangle for every heading,
 * bookcase, cubby, opening and name plate.
 *
 * Measured in CSS pixels down the shelf from its top left, so the 3D shelf
 * (`DexShelfView`) can stand its front face exactly one CSS pixel to one world
 * unit: the name plates are then painted at exactly the size the TEXT RULE
 * asks for, and a finger dragging the shelf moves it exactly as far as it
 * moved. Every size is a multiple of the root scale (`uiUnitPx`), as the
 * stylesheet's are — these are the sizes `.dex-shelf` and `.dex-cubby` had when
 * the shelf was DOM — and every edge is snapped to a whole device pixel, so a
 * painted plate lands texel for pixel and stays crisp.
 *
 * Pure, so it is tested without a browser (`test/ui/dexShelfLayout.test.ts`).
 */

/** Sizes, in multiples of the root scale. */
const PAD_TOP = 0.625;
const PAD_X = 0.75;
const PAD_BOTTOM = 0.75;
/** A section's heading row, and the gap under it. */
const HEADING_HEIGHT = 1.75;
/** A heading with a ⭐ to press is as tall as the star — `.dex-star`'s size. */
const STAR_SIZE = 2.75;
const HEADING_GAP = 0.375;
/** Between one bookcase and the next section's heading. */
const SECTION_GAP = 0.875;
/** The bookcase's own wooden edge, round all its cubbies. */
const CASE_EDGE = 0.25;
/** The narrowest a cubby may be; the row fills the width with as many as fit. */
const CUBBY_MIN = 6.5;
/** Each cubby's frame, round its opening and its plate. */
const FRAME = 0.25;
/** The name plate: never shorter than this, and its padding. */
const PLATE_MIN = 2.5;
const PLATE_PAD_X = 0.25;
const PLATE_PAD_Y = 0.3125;
/** Lines on a plate, as a multiple of the text size. */
export const PLATE_LINE = 1.1;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** What the layout needs to know about one cubby. */
export interface LayoutCubbyInput {
  readonly id: string;
  /** The words on its plate. */
  readonly label: string;
}

export interface LayoutSectionInput {
  readonly key: string;
  /** The heading carries a ⭐ to press. */
  readonly star: boolean;
  readonly cubbies: readonly LayoutCubbyInput[];
}

export interface ShelfMetrics {
  /** One root-scale unit (`1rem`) in CSS pixels — also the minimum text size. */
  readonly unit: number;
  /** The shelf's width on screen, CSS pixels. */
  readonly width: number;
  /** Device pixels per CSS pixel: every edge is snapped to one of these. */
  readonly dpr: number;
  /** Breaks a plate's words into lines no wider than `maxWidth` CSS pixels. */
  readonly wrap: (text: string, maxWidth: number) => readonly string[];
}

export interface LayoutCubby {
  readonly id: string;
  /** Index along the whole shelf, in shelf order. */
  readonly index: number;
  readonly section: number;
  readonly row: number;
  readonly column: number;
  /** The whole space — frame, opening and plate: what a tap anywhere on picks. */
  readonly cell: Rect;
  /** The square opening. */
  readonly opening: Rect;
  /** The name plate under it, inside the frame. */
  readonly plate: Rect;
  readonly lines: readonly string[];
}

export interface LayoutSection {
  readonly key: string;
  /** The whole section, heading to the bottom of its bookcase. */
  readonly top: number;
  readonly bottom: number;
  readonly heading: Rect;
  /** The heading's ⭐, at its right-hand end, or `null`. */
  readonly star: Rect | null;
  /** The bookcase: its wooden edge and every cubby inside it. */
  readonly bookcase: Rect;
  readonly columns: number;
  readonly cubbies: readonly LayoutCubby[];
  /** The end of a last row with fewer things than spaces: plain wood. */
  readonly filler: Rect | null;
}

export interface ShelfLayout {
  readonly width: number;
  readonly height: number;
  readonly unit: number;
  readonly dpr: number;
  /** Every cubby's opening is this square. */
  readonly opening: number;
  /** Each cubby's frame width. */
  readonly frame: number;
  /** The bookcase's own edge. */
  readonly caseEdge: number;
  readonly sections: readonly LayoutSection[];
  /** Every cubby, in shelf order. */
  readonly cubbies: readonly LayoutCubby[];
}

export function layoutShelf(sections: readonly LayoutSectionInput[], metrics: ShelfMetrics): ShelfLayout {
  const { unit, width, dpr, wrap } = metrics;
  const snap = (value: number): number => Math.round(value * dpr) / dpr;
  const floorSnap = (value: number): number => Math.floor(value * dpr) / dpr;

  const padX = snap(PAD_X * unit);
  const edge = snap(CASE_EDGE * unit);
  const frame = snap(FRAME * unit);
  const inner = Math.max(1, width - padX * 2 - edge * 2);
  const columns = Math.max(1, Math.floor(inner / (CUBBY_MIN * unit)));
  // Every cubby the same whole number of device pixels wide; the few left
  // over are shared out either side, so the bookcase stays in the middle.
  const cellWidth = Math.max(frame * 2 + 1 / dpr, floorSnap(inner / columns));
  const opening = cellWidth - frame * 2;
  const caseWidth = cellWidth * columns + edge * 2;
  const caseX = snap((width - caseWidth) / 2);
  const plateMin = snap(PLATE_MIN * unit);
  const plateTextWidth = Math.max(1, opening - PLATE_PAD_X * unit * 2);
  const lineHeight = PLATE_LINE * unit;

  const out: LayoutSection[] = [];
  const all: LayoutCubby[] = [];
  let y = snap(PAD_TOP * unit);
  sections.forEach((input, sectionIndex) => {
    if (sectionIndex > 0) y += snap(SECTION_GAP * unit);
    const top = y;
    const heading: Rect = { x: caseX, y, w: caseWidth, h: snap((input.star ? STAR_SIZE : HEADING_HEIGHT) * unit) };
    const star: Rect | null = input.star ? { x: heading.x + heading.w - heading.h, y: heading.y, w: heading.h, h: heading.h } : null;
    y += heading.h + snap(HEADING_GAP * unit);
    const caseTop = y;
    y += edge;

    const wrapped = input.cubbies.map((cubby) => wrap(cubby.label, plateTextWidth));
    const rows = Math.ceil(input.cubbies.length / columns);
    const cubbies: LayoutCubby[] = [];
    let filler: Rect | null = null;
    for (let row = 0; row < rows; row += 1) {
      const first = row * columns;
      const inRow = Math.min(columns, input.cubbies.length - first);
      let lines = 1;
      for (let i = 0; i < inRow; i += 1) lines = Math.max(lines, wrapped[first + i]?.length ?? 1);
      // A plate fills its row's height, so a long name beside it leaves no gap under a short one.
      const plateHeight = Math.max(plateMin, snap(lines * lineHeight + PLATE_PAD_Y * unit));
      const rowHeight = frame + opening + plateHeight + frame;
      for (let column = 0; column < inRow; column += 1) {
        const index = first + column;
        const cubby = input.cubbies[index];
        if (!cubby) continue;
        const x = caseX + edge + column * cellWidth;
        const laid: LayoutCubby = {
          id: cubby.id,
          index: all.length,
          section: sectionIndex,
          row,
          column,
          cell: { x, y, w: cellWidth, h: rowHeight },
          opening: { x: x + frame, y: y + frame, w: opening, h: opening },
          plate: { x: x + frame, y: y + frame + opening, w: opening, h: plateHeight },
          lines: wrapped[index] ?? [cubby.label],
        };
        cubbies.push(laid);
        all.push(laid);
      }
      if (inRow < columns) {
        const x = caseX + edge + inRow * cellWidth;
        filler = { x, y, w: (columns - inRow) * cellWidth, h: rowHeight };
      }
      y += rowHeight;
    }
    y += edge;
    out.push({
      key: input.key,
      top,
      bottom: y,
      heading,
      star,
      bookcase: { x: caseX, y: caseTop, w: caseWidth, h: y - caseTop },
      columns,
      cubbies,
      filler,
    });
  });
  y += snap(PAD_BOTTOM * unit);
  return { width, height: y, unit, dpr, opening, frame, caseEdge: edge, sections: out, cubbies: all };
}

/** The section whose heading ⭐ a point on the shelf's front is on, or `null`. */
export function starAt(layout: ShelfLayout, x: number, y: number): LayoutSection | null {
  for (const section of layout.sections) {
    const star = section.star;
    if (!star) continue;
    const r = star.w / 2;
    if (Math.hypot(x - (star.x + r), y - (star.y + r)) <= r) return section;
  }
  return null;
}

/**
 * The cubby a point on the shelf's front is part of, or `null` for the gaps,
 * the headings and the wood round the edge.
 */
export function cubbyAt(layout: ShelfLayout, x: number, y: number): LayoutCubby | null {
  for (const section of layout.sections) {
    if (y < section.bookcase.y || y >= section.bookcase.y + section.bookcase.h) continue;
    for (const cubby of section.cubbies) {
      const { cell } = cubby;
      if (x >= cell.x && x < cell.x + cell.w && y >= cell.y && y < cell.y + cell.h) return cubby;
    }
    return null;
  }
  return null;
}

/**
 * The cubby one shelf up (`dy` = -1) or down (+1) from `from`: in the next row
 * — across into the next section's bookcase at either end — the one nearest it
 * across. `null` at the very top or bottom.
 */
export function cubbyAbove(layout: ShelfLayout, from: LayoutCubby, dy: number): LayoutCubby | null {
  const centre = from.cell.x + from.cell.w / 2;
  const fromRowY = from.cell.y;
  let bestRowY: number | null = null;
  let best: LayoutCubby | null = null;
  let bestDistance = Infinity;
  for (const cubby of layout.cubbies) {
    const rowY = cubby.cell.y;
    if (dy > 0 ? rowY <= fromRowY : rowY >= fromRowY) continue;
    // Only the nearest row that way counts.
    if (bestRowY !== null && (dy > 0 ? rowY > bestRowY : rowY < bestRowY)) continue;
    const distance = Math.abs(cubby.cell.x + cubby.cell.w / 2 - centre);
    if (bestRowY === null || rowY !== bestRowY || distance < bestDistance) {
      bestRowY = rowY;
      best = cubby;
      bestDistance = distance;
    }
  }
  return best;
}
