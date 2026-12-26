import { describe, expect, it } from 'vitest';
import { BOOKS } from '../../src/world/library/books.ts';
import { closeAtLine, spreadCount, spreadOfLine } from '../../src/world/library/reader/owlBookPages.ts';

/** The faces of a book of `n` pages, as the reader lays them out; `check:library`'s THE OWL'S BOOK asks the reader's own. */
const facesOf = (n: number): number[] => [...(n % 2 ? [-1] : []), -1, ...Array.from({ length: n }, (_, page) => page), -1];

describe("the owl's open book", () => {
  it('is open at the page she is reading, in every book there is', () => {
    for (const book of BOOKS) {
      const faces = facesOf(book.pages.length);
      const n = book.pages.length;
      expect(spreadCount(n) * 2, book.id).toBe(faces.length);
      for (let line = 0; line <= n + 3; line += 1) {
        const face = (n % 2) + Math.min(line, n + 1);
        expect(spreadOfLine(n, line), `${book.id} line ${line}`).toBe(Math.floor(face / 2));
        expect(spreadOfLine(n, line)).toBeLessThan(spreadCount(n));
      }
      // What it lies open at has her page on it: page `line` is the reader's own face for it.
      for (let line = 1; line <= n; line += 1) {
        const first = spreadOfLine(n, line) * 2;
        const open = [faces[first], faces[first + 1]];
        expect(open.includes(line - 1), `${book.id} page ${line}`).toBe(true);
      }
    }
  });

  it('turns forward only, a page at a time, and is looked at now and then, never throughout', () => {
    for (const book of BOOKS) {
      const n = book.pages.length;
      const lines = Array.from({ length: n + 4 }, (_, line) => line);
      for (const line of lines.slice(1)) expect(spreadOfLine(n, line) - spreadOfLine(n, line - 1)).toBeOneOf([0, 1]);
      const close = lines.filter((line) => closeAtLine(n, line));
      expect(close.length, book.id).toBeGreaterThan(0);
      expect(close.length, book.id).toBeLessThan(n);
      expect(closeAtLine(n, 0)).toBe(false);
    }
  });
});
