import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRAGONS_BOOK } from '../../src/world/library/longBooks/index.ts';
import { DRAWINGS } from '../../src/world/library/longBooks/trollLayout.ts';
import { saveFlags } from '../../src/state/flags.ts';
import { gameStore } from '../../src/state/index.ts';
import { loadSave, SAVE_VERSION, writeSave, type SavedFlags, type SavedLongBook } from '../../src/state/save.ts';
import { isBookRead, markBookRead } from '../../src/world/library/readBooks.ts';
import { LIBRARY_ARRIVAL, libraryDenContains } from '../../src/world/library/layout.ts';
import { readingSpot, SHELF_BOOKS } from '../../src/world/library/shelfBooks.ts';
import { LongBookmark } from '../../src/world/library/reader/longBookmark.ts';
import { curly, LongBookVolume, wordsOf, type LongPage, type LongPlace } from '../../src/world/library/reader/longBook.ts';
import { PAGE_CANVAS_HEIGHT, PAGE_CANVAS_WIDTH } from '../../src/world/library/reader/pageGeometry.ts';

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
const storyPages = (book: LongBookVolume): LongPage[] => book.pages.filter((page) => page.kind === 'story');
const wordsOn = (pages: readonly LongPage[]): string => pages.flatMap((page) => page.lines.map((line) => line.text)).join(' ');
/** A laptop, a phone upright, a phone on its side: the least letters each needs, in canvas pixels. */
const FLOORS = [30, 45, 62];

/** Where the page after `page` starts, if it is of the same chapter. */
const nextWords = (book: LongBookVolume, page: LongPage): LongPlace | null => {
  const next = book.pages[page.index + 1];
  return next?.chapter === page.chapter ? next.from : null;
};

describe('the long book', () => {
  it.each(FLOORS)('shows every word of the story once and in order (letters of %i)', (floor) => {
    const shown = storyPages(volume(floor)).flatMap((page) => page.lines.map((line, at) => (page.opener && at === 0 ? line.text.replace('Chapter ', '') : line.text))).join(' ');
    // A long dashed word may be carried over a line's end on the biggest letters.
    expect(wordsOf(shown.replace(/(–\S*–) (?=purple)/g, '$1'))).toEqual(wordsOf(story.split('\n').map(curly).join('\n')));
    expect(shown).not.toMatch(/['"]/);
    expect(shown).toContain('‘Do not feed the troll’');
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

  /** The least of a page left white: down its sides together, and at its head and foot together. A laptop's, a phone's upright, one's on its side. */
  const WHITE = [[0.2, 0.3], [0.14, 0.29], [0.12, 0.25]] as const;
  it.each(FLOORS.map((floor, at) => [floor, ...WHITE[at]!] as const))('keeps every page in a printed book\'s margins (letters of %i)', (floor, sides, ends) => {
    const book = volume(floor);
    expect(book.pages.length % 2).toBe(0);
    for (const page of book.pages) {
      const { left, right, top, bottom } = page.margins;
      const [inner, outer] = page.side === 'left' ? [right, left] : [left, right];
      expect(outer, 'the outside is wider than the spine').toBeGreaterThan(inner);
      expect(bottom, 'the foot is wider than the head').toBeGreaterThan(top);
      expect((left + right) / PAGE_CANVAS_WIDTH).toBeGreaterThanOrEqual(sides);
      expect((top + bottom) / PAGE_CANVAS_HEIGHT).toBeGreaterThanOrEqual(ends);
      for (const line of page.lines) {
        if (page.kind !== 'imprint') expect(line.px).toBeGreaterThanOrEqual(floor);
        expect(line.x).toBeGreaterThanOrEqual(left);
        expect(line.x + measure(line.text, line.px)).toBeLessThanOrEqual(PAGE_CANVAS_WIDTH - right + 1);
        expect(line.y + (line.px * 1.15) / 2).toBeLessThanOrEqual(PAGE_CANVAS_HEIGHT - bottom + 1);
      }
      for (const drawing of page.drawings) expect(drawing.y + drawing.h).toBeLessThanOrEqual(PAGE_CANVAS_HEIGHT - bottom + 1);
    }
  });

  it.each(FLOORS)('numbers every page, left even and right odd, and heads all but a chapter\'s first: the book on the left, the chapter on the right (letters of %i)', (floor) => {
    const book = volume(floor);
    expect(book.pages.map((page) => page.number)).toEqual(book.pages.map((_, index) => index + 2));
    for (const page of book.pages) expect(page.number % 2 === 0).toBe(page.side === 'left');
    const names = [...Array.from({ length: 10 }, (_, chapter) => `Chapter ${chapter + 1}`), 'Epilogue'];
    names.forEach((name, chapter) => {
      const [first, ...rest] = storyPages(book).filter((page) => page.chapter === chapter);
      expect([first!.opener, first!.head, first!.lines[0]!.text]).toEqual([true, null, name]);
      expect(rest.map((page) => page.head)).toEqual(rest.map((page) => (page.side === 'left' ? 'Do Not Feed The Troll!' : name)));
      expect(new Set(rest.map((page) => page.side)).size).toBe(2);
    });
  });

  it.each(FLOORS)('opens every chapter on a right-hand page, with nothing at all on the one facing it (letters of %i)', (floor) => {
    const { pages } = volume(floor);
    const openers = pages.filter((page) => page.opener);
    expect(openers).toHaveLength(11);
    for (const opener of openers) {
      expect(opener.side).toBe('right');
      const facing = pages[opener.index - 1]!;
      expect([facing.kind, facing.blank, facing.head, facing.lines, facing.drawings, facing.rows]).toEqual(['blank', true, null, [], [], []]);
      // The last words before it are at most a page further back.
      expect([pages[opener.index - 2]!, pages[opener.index - 3]!].some((page) => !page.blank)).toBe(true);
    }
    expect(pages.filter((page) => page.blank && page.index < openers.at(-1)!.index).length).toBeLessThanOrEqual(22);
  });

  it.each(FLOORS)('leaves a clear gap between paragraphs, and no line of one alone on a page (letters of %i)', (floor) => {
    const pages = storyPages(volume(floor));
    let gaps = 0;
    for (const page of pages) {
      const body = page.opener ? page.lines.slice(1) : page.lines;
      const steps = body.slice(1).map((line, at) => line.y - body[at]!.y); // flat-ok: canvas pixels down a page
      const step = Math.min(...steps);
      for (const each of steps) {
        if (each < step + 1) continue;
        gaps += 1;
        expect(each).toBeGreaterThanOrEqual(step * 1.75);
      }
    }
    expect(gaps).toBeGreaterThan(400);
    // What stands on a page of the paragraph running on from the one before, in lines.
    pages.forEach((page, at) => {
      if (page.opener || !page.from || page.from.word === 0) return;
      const whole = page.lines.findIndex((line, i) => i > 0 && line.y - page.lines[i - 1]!.y > (page.lines[1]!.y - page.lines[0]!.y) * 1.5 - 1); // flat-ok: canvas pixels down a page
      if (page.lines.length > 1) expect(whole, `page ${page.number}: “${page.lines[0]!.text}”`).not.toBe(1);
      expect(pages[at - 1]!.lines.length).toBeGreaterThan(1);
    });
  });

  it.each(FLOORS)('lists every chapter in the contents with the number of the page it opens on (letters of %i)', (floor) => {
    const book = volume(floor);
    const rows = book.pages.filter((page) => page.kind === 'contents').flatMap((page) => page.rows);
    expect(rows.map((row) => row.chapter)).toEqual([...book.chapters.keys(), 'bookmark']);
    for (const row of rows) {
      expect(row.h, 'tall enough for a finger').toBeGreaterThanOrEqual(floor * 1.85);
      if (row.chapter !== 'bookmark') expect(row.number).toBe(storyPages(book).find((page) => page.opener && page.chapter === row.chapter)!.number);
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
        const next = nextWords(book, page);
        const starts = page.from!;
        expect(starts.paragraph < from.paragraph || (starts.paragraph === from.paragraph && starts.word <= from.word)).toBe(true);
        if (next) expect(next.paragraph > from.paragraph || (next.paragraph === from.paragraph && next.word > from.word)).toBe(true);
      }
    }
  });

  it.each(FLOORS)('faces the title page with the whole of the notice he is owed (letters of %i)', (floor) => {
    const book = volume(floor);
    const title = book.first('title');
    expect(title.side).toBe('right');
    expect(wordsOn([title])).toContain('by Ryan Cartwright');
    const notice = book.pages.filter((page) => page.kind === 'imprint');
    expect(notice.map((page) => page.index), 'one page, the one facing it').toEqual([title.index - 1]);
    // Set smaller than the rest of the book only where it has to be, and no smaller than half.
    const sizes = new Set(notice[0]!.lines.map((line) => line.px));
    expect(sizes.size).toBe(1);
    expect([...sizes][0]!).toBeGreaterThan(floor * 0.45);
    if (floor === FLOORS[0]) expect([...sizes][0]!).toBe(floor);
    const words = wordsOn(notice);
    for (const each of ['Do Not Feed The Troll! by Ryan Cartwright', 'Copyright © 2014 Ryan P Cartwright', 'Drawings by Yagoo876', 'Creative Commons BY-SA 4.0', 'Changed here: spelling, a phrase in chapter 7', 'extra pages left out']) expect(words).toContain(each);
    for (const each of ['www.crimperbooks.co.uk/books/troll', 'creativecommons.org/licenses/by-sa/4.0']) expect(words.replaceAll(' ', '')).toContain(each);
    expect(notice.filter((page) => page.marks)).toHaveLength(1);
  });
});

const kept = new Map<string, string>();
const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) };
(globalThis as { window?: unknown }).window = { localStorage: storage, sessionStorage: storage };

describe('where /book stands her', () => {
  it("is at that book's place on its shelf, and in the secret den only once she has found it", () => {
    for (const { book, slot } of SHELF_BOOKS) expect(readingSpot(book.id, false)).toEqual(slot.stand);
    expect(readingSpot(DRAGONS_BOOK.id, false)).toEqual(LIBRARY_ARRIVAL);
    expect(readingSpot(null, true)).toEqual(LIBRARY_ARRIVAL);
    const den = readingSpot(DRAGONS_BOOK.id, true);
    expect(libraryDenContains(den.x, den.z)).toBe(true);
  });
});

describe("her ribbon in the long book", () => {
  const start = (): LongBookmark => {
    saveFlags.hydrate({});
    return new LongBookmark();
  };
  /** Out to the save's own text and back, as a reload does. */
  const reload = (): void => {
    expect(writeSave({ v: SAVE_VERSION, at: 1, purchases: 0, game: {}, flags: saveFlags.snapshot() })).toBe(true);
    saveFlags.hydrate(loadSave()!.flags);
  };
  /** What a save with this in it reads as. */
  const read = (longBook?: unknown): SavedLongBook | undefined => {
    expect(writeSave({ v: SAVE_VERSION, at: 1, purchases: 0, game: {}, flags: { longBook } as SavedFlags })).toBe(true);
    return loadSave()!.flags.longBook;
  };
  const place = (chapter: number, paragraph: number, word = 0): LongPlace => ({ chapter, paragraph, word });

  it('is at the same words after a reload, on a phone turned on its side', () => {
    const ribbon = start();
    const upright = volume(45);
    const page = storyPages(upright).filter((each) => each.chapter === 5)[9]!;
    ribbon.turnedTo(page.from!);
    reload();
    const at = new LongBookmark().at!;
    expect(at).toEqual(page.from);
    const sideways = volume(62).pageAt(at);
    const next = nextWords(volume(62), sideways)!;
    expect(sideways.chapter).toBe(5);
    expect(sideways.from!.paragraph).toBeLessThanOrEqual(at.paragraph);
    expect(next.paragraph * 1e4 + next.word).toBeGreaterThan(at.paragraph * 1e4 + at.word);
  });

  it('stays put while she looks at other chapters, and keeps the place she left when she reads on', () => {
    const ribbon = start();
    ribbon.turnedTo(place(4, 10, 3));
    expect(ribbon.back).toBeNull();
    ribbon.lookAt();
    expect(ribbon.at).toEqual(place(4, 10, 3));
    expect(ribbon.back).toEqual(place(4, 10, 3));
    ribbon.turnedTo(place(1, 5));
    expect(ribbon.at).toEqual(place(1, 5));
    reload();
    const again = new LongBookmark();
    expect(again.goBack()).toEqual(place(4, 10, 3));
    expect(again.at).toEqual(place(4, 10, 3));
  });

  it('counts each chapter once, and the book when all eleven are done', () => {
    const ribbon = start();
    for (const chapter of [3, 0, 3]) ribbon.finish(chapter);
    expect(ribbon.done).toEqual([0, 3]);
    for (let chapter = 0; chapter < 10; chapter += 1) ribbon.finish(chapter);
    expect(ribbon.allDone).toBe(false);
    ribbon.finish(10);
    expect(ribbon.allDone).toBe(true);
  });

  it('is nowhere in an old save, and reads nothing it does not know', () => {
    start();
    expect(saveFlags.snapshot().longBook).toBeUndefined();
    expect(read()).toBeUndefined();
    expect(read({ v: 9, at: [1, 2, 3], done: [1] })).toBeUndefined();
    expect(read({ v: 1, at: ['x', 2, 3], done: [1, 'no'] })).toEqual({ v: 1, done: [1] });
  });

  it('files the book as read, with no part in Big reader', () => {
    gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: {}, flags: {} });
    markBookRead(DRAGONS_BOOK);
    expect(isBookRead(gameStore.get(), DRAGONS_BOOK.id)).toBe(true);
  });
});
