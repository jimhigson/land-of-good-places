import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRAGONS_BOOK } from '../../src/world/library/longBooks/index.ts';
import { DRAWINGS } from '../../src/world/library/longBooks/trollLayout.ts';
import { LongBookVolume, wordsOf, type LongPage } from '../../src/world/library/reader/longBook.ts';
import { PAGE_CANVAS_HEIGHT, PAGE_CANVAS_WIDTH, PAGE_MARGIN_BOTTOM, PAGE_MARGIN_X } from '../../src/world/library/reader/pageGeometry.ts';

/**
 * **The dragon's long book, laid out.** The words are Ryan Cartwright's, so
 * what is held here is that she is shown all of them, once, in his order; that
 * they differ from his own file only where ATTRIBUTION.md says; and that her
 * bookmark is a place in the story, whatever size the pages are.
 */

const FOLDER = new URL('../../src/world/library/longBooks/doNotFeedTheTroll/', import.meta.url);
const story = readFileSync(new URL('story.txt', FOLDER), 'utf8');
/** Letters a little over half as wide as they are tall. */
const measure = (text: string, px: number): number => [...text].reduce((sum, letter) => sum + ('iljt.,’‘ '.includes(letter) ? 0.3 : 0.6), 0) * px;

function volume(floor: number): LongBookVolume {
  const book = new LongBookVolume(DRAGONS_BOOK, story, measure);
  book.setFloor(floor);
  return book;
}
const storyPages = (book: LongBookVolume): LongPage[] => book.chapters.flatMap((_, chapter) => [...book.pages(chapter + 1)]);
/** A laptop, a phone upright, a phone on its side: the least letters each needs, in canvas pixels. */
const FLOORS = [30, 45, 62];

describe('the long book', () => {
  it.each(FLOORS)('shows every word of the story once and in order (letters of %i)', (floor) => {
    const shown = storyPages(volume(floor)).flatMap((page) => page.lines.map((line) => line.text)).join(' ');
    // A long dashed word may be carried over a line's end on the biggest letters.
    expect(wordsOf(shown.replace(/(–\S*–) (?=purple)/g, '$1'))).toEqual(wordsOf(story));
  });

  /** The digest is of lines 163 to 2420 of the author's own file, fetched 26 Dec 2026. */
  it('differs from his file only where CORRECTIONS.md says, each place put back', () => {
    const rows = readFileSync(new URL('CORRECTIONS.md', FOLDER), 'utf8')
      .split('\n')
      .map((line) => line.split('|').map((cell) => cell.trim()))
      .filter(([, chapter]) => /^(\d+|Epilogue)$/.test(chapter ?? ''));
    expect(rows).toHaveLength(71);
    let his = story;
    for (const [, , theirs, now] of rows) {
      expect(his.split(now!), `“${now}”, once`).toHaveLength(2);
      his = his.replace(now!, () => theirs!);
    }
    expect(createHash('sha256').update(his).digest('hex')).toBe('729be97c9655640890910bd542943c2417fc3f3a22ae86f5e119108afe6a9ef3');
    const listed = readFileSync(new URL('ATTRIBUTION.md', FOLDER), 'utf8');
    for (const each of ['chapter 7', 'were on drugs', 'were completely bonkers', 'CORRECTIONS.md', 'Spelling corrected', 'Every school has FOTS', 'by-sa/4.0', 'by-sa/3.0']) expect(listed).toContain(each);
  });

  it.each(FLOORS)('keeps every page in its margins, and every section on whole spreads (letters of %i)', (floor) => {
    const book = volume(floor);
    for (let section = 0; section < book.sections; section += 1) {
      const pages = book.pages(section);
      expect(pages.length % 2).toBe(0);
      for (const page of pages) {
        for (const line of page.lines) {
          expect(line.px).toBeGreaterThanOrEqual(floor);
          expect(line.x + measure(line.text, line.px)).toBeLessThanOrEqual(PAGE_CANVAS_WIDTH - PAGE_MARGIN_X + 1);
          expect(line.y + (line.px * 1.2) / 2).toBeLessThanOrEqual(PAGE_CANVAS_HEIGHT - PAGE_MARGIN_BOTTOM + 1);
        }
        for (const drawing of page.drawings) expect(drawing.y + drawing.h).toBeLessThanOrEqual(PAGE_CANVAS_HEIGHT - PAGE_MARGIN_BOTTOM + 1);
      }
    }
  });

  it('puts each drawing in once, straight after the words he put it after', () => {
    const book = volume(30);
    const files = storyPages(book).flatMap((page) => page.drawings.map((drawing) => drawing.file));
    expect(files).toEqual(DRAWINGS.map((spot) => spot.file));
  });

  it('finds the same words again on a screen of any size', () => {
    const [laptop, upright, sideways] = FLOORS.map(volume);
    for (const from of storyPages(upright!).flatMap((page) => (page.from ? [page.from] : []))) {
      for (const book of [laptop!, sideways!]) {
        const page = book.pageAt(from);
        const next = book.pages(page.section)[page.index + 1]?.from;
        const starts = page.from!;
        expect(starts.paragraph < from.paragraph || (starts.paragraph === from.paragraph && starts.word <= from.word)).toBe(true);
        if (next) expect(next.paragraph > from.paragraph || (next.paragraph === from.paragraph && next.word > from.word)).toBe(true);
      }
    }
  });

  it('lays out only the chapters near her', () => {
    const book = volume(45);
    const page = book.pageAt({ chapter: 5, paragraph: 40, word: 3 });
    book.near(page, 2);
    expect(book.laidOut).toBe(1);
  });

  it('credits the author on the first page and the last', () => {
    const book = volume(45);
    const words = (section: number): string => book.pages(section).flatMap((page) => page.lines.map((line) => line.text)).join(' ');
    expect(words(0)).toContain('by Ryan Cartwright');
    expect(words(0)).toContain('Drawings by Yagoo876');
    const last = words(book.sections - 1);
    for (const each of ['Ryan P Cartwright', 'Yagoo876', 'Creative Commons BY-SA 4.0', 'spelling was corrected', 'one phrase in chapter 7 was changed']) expect(last).toContain(each);
    expect(last.replaceAll(' ', '')).toContain('www.crimperbooks.co.uk/books/troll');
  });
});
