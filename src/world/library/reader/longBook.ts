import type { LibraryBook } from '../books';
import { DRAGONS_BOOK_CHAPTERS } from '../longBooks';
import { COVER_DRAWING, DRAWINGS, VERSE_LINES } from '../longBooks/trollLayout';
import { CHAPTER_DESIGN_SCALE, CHAPTER_LINE_HEIGHT, PAGE_CANVAS_HEIGHT, PAGE_CANVAS_WIDTH, PAGE_GAP, PAGE_MARGIN_BOTTOM, PAGE_MARGIN_TOP, PAGE_MARGIN_X } from './pageGeometry';
import { LONG_BOOK_WORDS } from './readerWords';

/**
 * **A whole novel, laid out on the reader's pages a chapter at a time.**
 *
 * The book is a row of sections: its title page, the chapters, and the credit
 * page. A section is laid out the first time somebody comes near it, on whole
 * spreads (its last page blank if it must be), so any chapter can be opened
 * without laying out the ones before it. No page has a number that means
 * anything: a place in the book is a {@link LongPlace}, in the text.
 *
 * No drawing here and no DOM, so Node can lay the book out and count its words.
 */

/** A place in the story: a chapter (from 0), a paragraph of it, a word of that. */
export interface LongPlace {
  readonly chapter: number;
  readonly paragraph: number;
  readonly word: number;
}

export interface LongParagraph {
  readonly text: string;
  /** A line of a rhyme, or of a text message: set in from the margin. */
  readonly verse: boolean;
  /** Follows the line above with no gap: the same rhyme. */
  readonly tight: boolean;
  /** Set in the middle of the page. */
  readonly centred: boolean;
  /** Times the page's letters. */
  readonly scale: number;
}

type Block = LongParagraph | { readonly drawing: string; readonly size: readonly [number, number] };

export interface LongLine {
  readonly text: string;
  readonly x: number;
  readonly centred: boolean;
  /** The line's middle, canvas pixels down the page. */
  readonly y: number;
  readonly px: number;
}

export interface LongDrawing {
  readonly file: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** One page, laid out. */
export interface LongPage {
  /** Its section and its place in it: 0 the title page, then the chapters, then the credits. */
  readonly section: number;
  readonly index: number;
  readonly lines: readonly LongLine[];
  readonly drawings: readonly LongDrawing[];
  /** The first word on it, or null for a page with none of the story on it. */
  readonly from: LongPlace | null;
  /** The last page of its chapter with anything on it. */
  readonly endsChapter: boolean;
  readonly blank: boolean;
}

/** Splits his file into chapters, held to the number the game counts on. */
export function readChapters(text: string): LongParagraph[][] {
  const lines = text.split('\n').map((line) => line.trim());
  const chapters: LongParagraph[][] = [];
  const inVerse = (line: number): boolean => VERSE_LINES.some(([from, to]) => line >= from && line <= to);
  /** His first five chapters: two blank lines between paragraphs, one between the lines of a rhyme. */
  const marksItsRhymes = (): boolean => chapters.length <= 5;
  const nextGap = (at: number): number => {
    let gap = 1;
    while (at + gap < lines.length && lines[at + gap] === '') gap += 1;
    return gap - 1;
  };
  let gapBefore = 99;
  let wasVerse = false;
  lines.forEach((line, at) => {
    if (line === '') return;
    const after = nextGap(at);
    if (/^(\d+|Epilogue)$/.test(line)) {
      chapters.push([{ text: line, verse: false, tight: false, centred: true, scale: 1.4 }]);
      wasVerse = false;
    } else {
      const verse = marksItsRhymes() ? gapBefore === 1 || after === 1 : inVerse(at + 1);
      const tight = verse && wasVerse && gapBefore === 1;
      chapters.at(-1)?.push({ text: line, verse, tight, centred: line === 'The End', scale: 1 });
      wasVerse = verse;
    }
    gapBefore = after;
  });
  if (chapters.length !== DRAGONS_BOOK_CHAPTERS) throw new Error(`long book: ${chapters.length} chapters read, ${DRAGONS_BOOK_CHAPTERS} expected`);
  return chapters;
}

export function wordsOf(text: string): string[] {
  return text.split(/\s+/).filter((word) => word.length > 0);
}

const isDrawing = (block: Block): block is Extract<Block, { drawing: string }> => 'drawing' in block;

const WIDTH = PAGE_CANVAS_WIDTH - PAGE_MARGIN_X * 2;
const BOTTOM = PAGE_CANVAS_HEIGHT - PAGE_MARGIN_BOTTOM;
/** How far a rhyme is set in, and the gap between paragraphs, in letters' heights. */
const VERSE_IN = 0.9;
const PARAGRAPH_GAP = 0.45;
/** A drawing goes to the next page rather than be drawn narrower than this share of the page's width. */
const LEAST_DRAWING = 0.62;
/** Letters no bigger than this for comfort's sake alone: only the TEXT RULE's floor takes them over it. */
const COMFORTABLE_PX = 46;

/** How wide `text` is at `px`, in the page's own letters. */
export type MeasureWords = (text: string, px: number) => number;

export class LongBookVolume {
  readonly book: LibraryBook;
  readonly chapters: readonly (readonly LongParagraph[])[];
  private readonly measure: MeasureWords;
  private readonly blocks: readonly (readonly Block[])[];
  private readonly laid = new Map<number, readonly LongPage[]>();
  private readonly widths = new Map<string, number>();
  private px = 0;

  constructor(book: LibraryBook, text: string, measure: MeasureWords) {
    this.book = book;
    this.measure = measure;
    this.chapters = readChapters(text);
    const ours = (line: string, scale = 1): LongParagraph => ({ text: line, verse: false, tight: false, centred: true, scale });
    const cover: Block = { drawing: COVER_DRAWING.file, size: COVER_DRAWING.size };
    this.blocks = [
      [ours(book.title, 1.3), ours(LONG_BOOK_WORDS.by), cover, ours(LONG_BOOK_WORDS.drawingsBy)],
      ...this.chapters.map((paragraphs, chapter) => {
        const blocks: Block[] = [...paragraphs];
        for (const spot of DRAWINGS) {
          if (spot.chapter !== chapter) continue;
          const at = blocks.findIndex((block) => !isDrawing(block) && block.text.endsWith(spot.after));
          if (at < 0) throw new Error(`long book: nothing in chapter ${chapter + 1} ends “${spot.after}”`);
          blocks.splice(at + 1, 0, { drawing: spot.file, size: spot.size });
        }
        return blocks;
      }),
      LONG_BOOK_WORDS.credits.map((line) => ({ ...ours(line), centred: false })),
    ];
  }

  get sections(): number {
    return this.blocks.length;
  }

  /** The letters' height, canvas pixels. */
  get fontPx(): number {
    return this.px;
  }

  /** Sets the letters for a screen whose floor is `floor`. True if every page must be laid out again. */
  setFloor(floor: number): boolean {
    const px = Math.max(Math.ceil(floor), Math.min(COMFORTABLE_PX, Math.round(floor * CHAPTER_DESIGN_SCALE)));
    if (px === this.px) return false;
    this.px = px;
    this.laid.clear();
    this.widths.clear();
    return true;
  }

  /** How many sections have been laid out so far. */
  get laidOut(): number {
    return this.laid.size;
  }

  /** Section `section`'s pages: an even number of them, laid out now if they were not. */
  pages(section: number): readonly LongPage[] {
    const known = this.laid.get(section);
    if (known) return known;
    const pages = this.layOut(section);
    this.laid.set(section, pages);
    return pages;
  }

  /** The page with `place` on it, however the pages fall on this screen. */
  pageAt(place: LongPlace): LongPage {
    const chapter = Math.min(this.chapters.length - 1, Math.max(0, place.chapter));
    const pages = this.pages(chapter + 1);
    let found = pages[0]!;
    for (const page of pages) {
      if (page.from && (page.from.paragraph < place.paragraph || (page.from.paragraph === place.paragraph && page.from.word <= place.word))) found = page;
    }
    return found;
  }

  /** The page nearest what `old` showed, `old` being from before the pages were laid out again. */
  same(old: LongPage): LongPage {
    const pages = this.pages(old.section);
    if (old.from) return this.pageAt(old.from);
    // A page of our own, or one with only a drawing on it.
    const file = old.drawings[0]?.file;
    return pages.find((page) => file !== undefined && page.drawings.some((each) => each.file === file)) ?? pages.find((page) => !page.blank) ?? pages[0]!;
  }

  /**
   * The pages from `around` spreads before `page`'s spread to as many after it,
   * fewer at the covers, and which of them is `page`.
   */
  near(page: LongPage, around: number): { readonly pages: readonly LongPage[]; readonly at: number } {
    const out: LongPage[] = [];
    let section = page.section;
    let spread = Math.floor(page.index / 2);
    for (let back = 0; back < around; back += 1) {
      if (spread > 0) spread -= 1;
      else if (section > 0) {
        section -= 1;
        spread = this.pages(section).length / 2 - 1;
      } else break;
    }
    let after = -1;
    while (after < around && section < this.sections) {
      const pages = this.pages(section);
      const left = pages[spread * 2];
      const right = pages[spread * 2 + 1];
      if (!left || !right) {
        section += 1;
        spread = 0;
        continue;
      }
      out.push(left, right);
      if (after >= 0 || (section === page.section && spread === Math.floor(page.index / 2))) after += 1;
      spread += 1;
    }
    return { pages: out, at: out.findIndex((each) => each.section === page.section && each.index === page.index) };
  }

  private width(word: string, px: number): number {
    const key = `${px}|${word}`;
    let width = this.widths.get(key);
    if (width === undefined) {
      width = this.measure(word, px);
      this.widths.set(key, width);
    }
    return width;
  }

  /** A word wider than a line (a web address), cut after a dash, a stop or a slash, else anywhere. */
  private pieces(word: string, px: number, room: number): string[] {
    if (this.width(word, px) <= room) return [word];
    let cut = word.length - 1;
    while (cut > 1 && this.measure(word.slice(0, cut), px) > room) cut -= 1;
    const tidy = Math.max(...['–', '-', '/', '.'].map((mark) => word.lastIndexOf(mark, cut - 1))) + 1;
    if (tidy > 1) cut = tidy;
    return [word.slice(0, cut), ...this.pieces(word.slice(cut), px, room)];
  }

  private layOut(section: number): LongPage[] {
    const story = section > 0 && section <= this.chapters.length;
    const chapter = section - 1;
    const pages: { lines: LongLine[]; drawings: LongDrawing[]; from: LongPlace | null }[] = [];
    let page = { lines: [] as LongLine[], drawings: [] as LongDrawing[], from: null as LongPlace | null };
    let y = PAGE_MARGIN_TOP;
    const empty = (): boolean => page.lines.length === 0 && page.drawings.length === 0;
    const turn = (): void => {
      if (empty()) return;
      pages.push(page);
      page = { lines: [], drawings: [], from: null };
      y = PAGE_MARGIN_TOP;
    };
    let paragraph = -1;
    const blocks = this.blocks[section] ?? [];
    blocks.forEach((block, at) => {
      if (isDrawing(block)) {
        const [w, h] = block.size;
        // Room kept under it for the lines that must share its page (the title page's last).
        const under = story ? 0 : blocks.slice(at + 1).reduce((sum, each) => sum + (isDrawing(each) ? 0 : (this.linesOf(each).length + PARAGRAPH_GAP) * this.px * each.scale * CHAPTER_LINE_HEIGHT), PAGE_GAP);
        const gap = empty() ? 0 : PAGE_GAP;
        const full = Math.min(WIDTH / w, (BOTTOM - PAGE_MARGIN_TOP) / h);
        let scale = Math.min(full, (BOTTOM - y - gap - under) / h);
        const least = story ? Math.min(full, (WIDTH * LEAST_DRAWING) / w) : full * 0.3;
        if (scale < least) {
          turn();
          scale = full;
        }
        const top = empty() ? PAGE_MARGIN_TOP : y + gap;
        page.drawings.push({ file: block.drawing, x: (PAGE_CANVAS_WIDTH - w * scale) / 2, y: top, w: w * scale, h: h * scale });
        y = top + h * scale + PAGE_GAP;
        return;
      }
      paragraph += 1;
      const px = Math.round(this.px * block.scale);
      const step = px * CHAPTER_LINE_HEIGHT;
      if (!empty() && !block.tight) y += px * PARAGRAPH_GAP;
      for (const line of this.linesOf(block)) {
        if (y + step > BOTTOM + 0.5) turn();
        page.lines.push({ text: line.text, x: PAGE_MARGIN_X + (block.verse ? px * VERSE_IN : 0), centred: block.centred, y: y + step / 2, px });
        if (story && !page.from) page.from = { chapter, paragraph, word: line.word };
        y += step;
      }
    });
    turn();
    const last = pages.length - 1;
    const out = pages.map((each, index): LongPage => ({ ...each, section, index, endsChapter: story && index === last, blank: false }));
    if (out.length % 2 === 1) {
      const blank: LongPage = { section, index: 0, lines: [], drawings: [], from: null, endsChapter: false, blank: true };
      // The title page is a right-hand page, as a printed book's is.
      if (section === 0) return [blank, ...out.map((each) => ({ ...each, index: each.index + 1 }))];
      out.push({ ...blank, index: out.length });
    }
    return out;
  }

  /** A paragraph's lines, each with the number of its first word. */
  private linesOf(block: LongParagraph): { text: string; word: number }[] {
    const px = Math.round(this.px * block.scale);
    const room = WIDTH - (block.verse ? px * VERSE_IN : 0) - 1;
    const space = this.width(' ', px);
    const lines: { text: string; word: number }[] = [];
    let line = '';
    let width = 0;
    let first = 0;
    wordsOf(block.text).forEach((word, index) => {
      this.pieces(word, px, room).forEach((piece, part) => {
        const wide = this.width(piece, px);
        if (line !== '' && (part > 0 || width + space + wide > room)) {
          lines.push({ text: line, word: first });
          line = '';
        }
        if (line === '') {
          line = piece;
          width = wide;
          first = index;
        } else {
          line += ` ${piece}`;
          width += space + wide;
        }
      });
    });
    if (line !== '') lines.push({ text: line, word: first });
    return lines;
  }
}
