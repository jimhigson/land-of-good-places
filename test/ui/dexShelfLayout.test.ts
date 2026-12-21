import { describe, expect, it } from 'vitest';
import {
  cubbyAbove,
  cubbyAt,
  layoutShelf,
  starAt,
  type LayoutSectionInput,
  type ShelfMetrics,
} from '../../src/ui/dexShelfLayout.ts';

/**
 * `dexShelfLayout.ts` — where every heading, bookcase, cubby and plate of the
 * 3D Cute-o-dex shelf goes. The 3D shelf stands its front one CSS pixel to one
 * world unit on this, and picks a tap with `cubbyAt`, so these are the
 * promises a tap and a crisp plate rest on.
 */

/** A wrap that counts characters: 10 px each, broken between words. */
function wrap(text: string, maxWidth: number): string[] {
  const perLine = Math.max(1, Math.floor(maxWidth / 10));
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const tried = line ? `${line} ${word}` : word;
    if (tried.length <= perLine) line = tried;
    else {
      if (line) lines.push(line);
      line = word;
    }
  }
  lines.push(line);
  return lines;
}

const metrics = (width: number, dpr = 2): ShelfMetrics => ({ unit: 20, width, dpr, wrap });

function sections(): LayoutSectionInput[] {
  return [
    {
      key: 'toy',
      star: false,
      cubbies: [
        { id: 'a', label: 'Biscuit' },
        { id: 'b', label: 'A very long name indeed for a toy' },
        { id: 'c', label: 'Star' },
      ],
    },
    { key: 'book', star: true, cubbies: [{ id: 'd', label: 'Book' }, { id: 'e', label: 'Book two' }] },
  ];
}

describe('layoutShelf', () => {
  it('gives every cubby a square opening, a plate under it, and keeps them all inside the width', () => {
    const layout = layoutShelf(sections(), metrics(366));
    expect(layout.cubbies.map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    for (const cubby of layout.cubbies) {
      expect(cubby.opening.w).toBe(cubby.opening.h);
      expect(cubby.opening.w).toBe(layout.opening);
      expect(cubby.plate.y).toBe(cubby.opening.y + cubby.opening.h);
      expect(cubby.cell.x).toBeGreaterThanOrEqual(0);
      expect(cubby.cell.x + cubby.cell.w).toBeLessThanOrEqual(366);
    }
  });

  it('fits as many 6.5-unit cubbies across as the width holds', () => {
    // 366 less 2 x 15 padding and 2 x 5 edge = 326: two 130-px cubbies, not three.
    expect(layoutShelf(sections(), metrics(366)).sections[0]?.columns).toBe(2);
    expect(layoutShelf(sections(), metrics(820)).sections[0]?.columns).toBe(6);
  });

  it('never lets two cubbies overlap, and never lets a section start before the last one ends', () => {
    const layout = layoutShelf(sections(), metrics(366));
    for (const a of layout.cubbies) {
      for (const b of layout.cubbies) {
        if (a === b) continue;
        const apart =
          a.cell.x + a.cell.w <= b.cell.x || b.cell.x + b.cell.w <= a.cell.x || a.cell.y + a.cell.h <= b.cell.y || b.cell.y + b.cell.h <= a.cell.y;
        expect(apart, `${a.id} and ${b.id}`).toBe(true);
      }
    }
    const [first, second] = layout.sections;
    expect(second!.top).toBeGreaterThan(first!.bottom);
    expect(layout.height).toBeGreaterThan(second!.bottom);
  });

  it('lands every edge on a whole device pixel, so a painted plate is drawn texel for pixel', () => {
    for (const dpr of [1, 2, 3]) {
      const layout = layoutShelf(sections(), metrics(371.5, dpr));
      for (const cubby of layout.cubbies) {
        for (const value of [cubby.opening.x, cubby.opening.y, cubby.opening.w, cubby.plate.y, cubby.plate.h]) {
          expect(Math.abs(value * dpr - Math.round(value * dpr)), `${cubby.id} at dpr ${dpr}: ${value}`).toBeLessThan(1e-6);
        }
      }
    }
  });

  it('makes a row of plates as tall as its longest name, so a short name leaves no gap under it', () => {
    const layout = layoutShelf(sections(), metrics(366));
    const [a, b] = layout.cubbies;
    expect(b!.lines.length).toBeGreaterThan(1);
    expect(a!.plate.h).toBe(b!.plate.h);
    // The next row, with a one-line name only, is shorter.
    expect(layout.cubbies[2]!.plate.h).toBeLessThan(a!.plate.h);
  });

  it('fills the end of a short last row with wood, and leaves a full one alone', () => {
    const layout = layoutShelf(sections(), metrics(366));
    expect(layout.sections[0]?.filler).not.toBeNull();
    expect(layout.sections[1]?.filler).toBeNull();
  });
});

describe('cubbyAt — what a tap lands on', () => {
  it('finds each cubby from anywhere on it: its opening, its plate and its frame', () => {
    const layout = layoutShelf(sections(), metrics(366));
    for (const cubby of layout.cubbies) {
      const { opening, plate, cell } = cubby;
      expect(cubbyAt(layout, opening.x + opening.w / 2, opening.y + opening.h / 2)?.id).toBe(cubby.id);
      expect(cubbyAt(layout, plate.x + plate.w / 2, plate.y + plate.h / 2)?.id).toBe(cubby.id);
      expect(cubbyAt(layout, cell.x + 1, cell.y + 1)?.id).toBe(cubby.id);
    }
  });

  it('finds nothing on a heading, in the gap between sections, or beside the bookcase', () => {
    const layout = layoutShelf(sections(), metrics(366));
    const [first, second] = layout.sections;
    expect(cubbyAt(layout, first!.heading.x + 30, first!.heading.y + 5)).toBeNull();
    expect(cubbyAt(layout, 100, (first!.bottom + second!.top) / 2)).toBeNull();
    expect(cubbyAt(layout, 2, layout.cubbies[0]!.opening.y + 10)).toBeNull();
    // The filler at the end of the first section's last row is wood, not a cubby.
    const filler = first!.filler!;
    expect(cubbyAt(layout, filler.x + filler.w / 2, filler.y + filler.h / 2)).toBeNull();
  });
});

describe('cubbyAbove — the arrow keys and the stick', () => {
  it('goes up and down a shelf by where cubbies stand, across into the next bookcase', () => {
    const layout = layoutShelf(sections(), metrics(366));
    const byId = (id: string) => layout.cubbies.find((c) => c.id === id)!;
    expect(cubbyAbove(layout, byId('c'), -1)?.id).toBe('a');
    expect(cubbyAbove(layout, byId('a'), 1)?.id).toBe('c');
    // Down out of the toys' last row: into the books, the one nearest across.
    expect(cubbyAbove(layout, byId('c'), 1)?.id).toBe('d');
    expect(cubbyAbove(layout, byId('e'), -1)?.id).toBe('c');
    expect(cubbyAbove(layout, byId('a'), -1)).toBeNull();
    expect(cubbyAbove(layout, byId('d'), 1)).toBeNull();
  });
});

describe('the heading ⭐', () => {
  it('stands at the right of a heading that asks for one, and is found by a tap on it', () => {
    const layout = layoutShelf(sections(), metrics(366));
    const [toys, books] = layout.sections;
    expect(toys!.star).toBeNull();
    const star = books!.star!;
    expect(star.x + star.w).toBeCloseTo(books!.heading.x + books!.heading.w);
    expect(starAt(layout, star.x + star.w / 2, star.y + star.h / 2)?.key).toBe('book');
    // Control: the same point on the toys' heading finds nothing.
    expect(starAt(layout, star.x + star.w / 2, toys!.heading.y + star.h / 2)).toBeNull();
  });
});
