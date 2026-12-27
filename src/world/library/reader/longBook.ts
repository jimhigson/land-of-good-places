import type { LibraryBook } from '../books';
import { DRAGONS_BOOK_CHAPTERS } from '../longBooks';
import { COVER_DRAWING, DRAWINGS, VERSE_LINES } from '../longBooks/trollLayout';
import { CHAPTER_DESIGN_SCALE, PAGE_CANVAS_HEIGHT, PAGE_CANVAS_WIDTH, pageMargins, pageNumber, type PageMargins, type PageSide } from './pageGeometry';
import { LONG_BOOK_CHIPS, LONG_BOOK_WORDS } from './readerWords';

/**
 * **A whole novel, set on the reader's pages the way a publisher sets one.**
 *
 * The notice of who made it, facing the title page; the contents; then the
 * chapters, each opening on a right-hand page with its heading low down and
 * white above it, and the page facing it bare. Every other left page carries the book's name at its head, every
 * other right page its chapter's, and
 * every page its number at the foot. A paragraph never leaves its first line
 * alone at the foot of a page, nor its last alone at the top of the next; and
 * where a gap between paragraphs is a whole line, the lines of two facing pages
 * are level.
 *
 * It is all laid out at once, since the contents page must know where each
 * chapter falls. A page number means nothing from one screen to the next, so a
 * place in the book is a {@link LongPlace}, in the text.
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
}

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

/** One line of the contents page: a chapter, or the way back to her bookmark. */
export interface ContentsRow {
  readonly chapter: number | 'bookmark';
  readonly text: string;
  /** The number of the page it goes to; the bookmark's is known only when it is painted. */
  readonly number: number;
  /** The top of the row and its height, canvas pixels. */
  readonly y: number;
  readonly h: number;
}

export type LongPageKind = 'blank' | 'imprint' | 'title' | 'contents' | 'story';

/** One page, laid out. */
export interface LongPage {
  /** Its place in the whole book, from 0; even is a left-hand page. */
  readonly index: number;
  /** What is printed at its foot. */
  readonly number: number;
  readonly kind: LongPageKind;
  readonly side: PageSide;
  readonly margins: PageMargins;
  /** How tall the page is, canvas pixels. */
  readonly height: number;
  /** The least letters on it: the running head's and the number's. */
  readonly small: number;
  /** Its chapter, from 0, or null for a page before the story. */
  readonly chapter: number | null;
  /** Its chapter's first page. */
  readonly opener: boolean;
  /** The running head, or null for a page with none. */
  readonly head: string | null;
  readonly lines: readonly LongLine[];
  readonly drawings: readonly LongDrawing[];
  readonly rows: readonly ContentsRow[];
  /** Where the licence's marks are drawn, or null. */
  readonly marks: { readonly y: number; readonly h: number } | null;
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
      chapters.push([{ text: line, verse: false, tight: false, centred: true }]);
      wasVerse = false;
    } else {
      const verse = marksItsRhymes() ? gapBefore === 1 || after === 1 : inVerse(at + 1);
      const tight = verse && wasVerse && gapBefore === 1;
      chapters.at(-1)?.push({ text: line, verse, tight, centred: line === 'The End' });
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

/** His typewriter's quotation marks and apostrophes, as a printer sets them. */
export function curly(text: string): string {
  return text
    .replace(/(^|[\s(–—“‘-])"/g, '$1“')
    .replace(/"/g, '”')
    .replace(/(^|[\s(–—“-])'/g, '$1‘')
    .replace(/'/g, '’');
}

/** What a chapter goes by: he gave them numbers and no names, all but the epilogue. */
export function chapterName(heading: string): string {
  return /^\d+$/.test(heading) ? `${LONG_BOOK_CHIPS.chapter} ${heading}` : heading;
}

/** How far a rhyme is set in, in letters' heights. */
const VERSE_IN = 0.9;
/** A drawing goes to the next page rather than be drawn narrower than this share of the page's width. */
const LEAST_DRAWING = 0.62;
/** Letters no bigger than this for comfort's sake alone: only the TEXT RULE's floor takes them over it. */
const COMFORTABLE_PX = 46;
/** The heading's letters, and how far down the page a chapter opens. */
const HEADING_SCALE = 1.5;
const HEADING_SINK = 0.2;
const CONTENTS_HEADING = 1.2;
/** A line of the contents, in the least letters' heights: enough for a finger, and at most. */
const ROW_LEAST = 1.6;
const ROW_MOST = 2.5;

/** How wide `text` is at `px`, in the page's own letters. */
export type MeasureWords = (text: string, px: number) => number;

interface SetLine {
  readonly text: string;
  readonly paragraph: number;
  readonly word: number;
  readonly indent: number;
  readonly centred: boolean;
}

/** A page while it is being filled: `x` from the text's own left edge. */
interface Sheet {
  lines: { text: string; x: number; centred: boolean; y: number; px: number }[];
  drawings: { file: string; x: number; y: number; w: number; h: number }[];
  rows: ContentsRow[];
  marks: { y: number; h: number } | null;
  from: LongPlace | null;
}

const emptySheet = (): Sheet => ({ lines: [], drawings: [], rows: [], marks: null, from: null });

export class LongBookVolume {
  readonly book: LibraryBook;
  readonly chapters: readonly (readonly LongParagraph[])[];
  private readonly measure: MeasureWords;
  private readonly widths = new Map<string, number>();
  private laid: LongPage[] = [];
  private floor = 0;
  private height = PAGE_CANVAS_HEIGHT;
  private px = 0;

  constructor(book: LibraryBook, text: string, measure: MeasureWords) {
    this.book = book;
    this.measure = measure;
    this.chapters = readChapters(text);
    for (const spot of DRAWINGS) {
      if (!this.chapters[spot.chapter]?.some((each) => each.text.endsWith(spot.after))) throw new Error(`long book: nothing in chapter ${spot.chapter + 1} ends “${spot.after}”`);
    }
  }

  /** Every page of the book, in order: an even number of them. */
  get pages(): readonly LongPage[] {
    return this.laid;
  }

  get spreads(): number {
    return this.laid.length / 2;
  }

  /** The letters' height, canvas pixels. */
  get fontPx(): number {
    return this.px;
  }

  /** Sets the letters for a screen whose floor is `floor`, on pages `height` tall. True if every page was laid out again. */
  setFloor(floor: number, height = PAGE_CANVAS_HEIGHT): boolean {
    const least = Math.ceil(floor);
    if (least === this.floor && height === this.height) return false;
    this.floor = least;
    this.height = height;
    this.px = Math.max(least, Math.min(COMFORTABLE_PX, Math.round(floor * CHAPTER_DESIGN_SCALE)));
    this.widths.clear();
    this.laid = this.layOut();
    return true;
  }

  /** The page with `place` on it, however the pages fall on this screen. */
  pageAt(place: LongPlace): LongPage {
    const chapter = Math.min(this.chapters.length - 1, Math.max(0, place.chapter));
    let found: LongPage | null = null;
    for (const page of this.laid) {
      if (page.chapter !== chapter) continue;
      found ??= page;
      if (page.from && (page.from.paragraph < place.paragraph || (page.from.paragraph === place.paragraph && page.from.word <= place.word))) found = page;
    }
    return found!;
  }

  /** The page nearest what `old` showed, `old` being from before the pages were laid out again. */
  same(old: LongPage): LongPage {
    if (old.from) return this.pageAt(old.from);
    // A page of our own, or one with only a drawing on it.
    const file = old.drawings[0]?.file;
    return this.laid.find((page) => file !== undefined && page.drawings.some((each) => each.file === file)) ?? this.first(old.kind);
  }

  /** The first page of its kind: where the contents button goes, and where the book opens the first time. */
  first(kind: LongPageKind): LongPage {
    return this.laid.find((page) => page.kind === kind) ?? this.laid.find((page) => !page.blank)!;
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
    const after = (marks: readonly string[]): number => Math.max(...marks.map((mark) => word.lastIndexOf(mark, cut - 1))) + 1;
    const tidy = after(['/']) > cut / 2 ? after(['/']) : after(['–', '-', '.']);
    if (tidy > 1) cut = tidy;
    return [word.slice(0, cut), ...this.pieces(word.slice(cut), px, room)];
  }

  /** `text` broken into lines no wider than `room`, each with the number of its first word. */
  private wrap(text: string, px: number, room: number): { text: string; word: number }[] {
    const space = this.width(' ', px);
    const lines: { text: string; word: number }[] = [];
    let line = '';
    let width = 0;
    let first = 0;
    wordsOf(text).forEach((word, index) => {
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

  private layOut(): LongPage[] {
    const { floor } = this;
    const out: Omit<LongPage, 'index' | 'number' | 'side' | 'margins' | 'height'>[] = [];
    const add = (sheet: Sheet, more: Partial<LongPage> & { kind: LongPageKind }): void => {
      out.push({ small: floor, chapter: null, opener: false, head: null, endsChapter: false, blank: more.kind === 'blank', ...sheet, ...more });
    };
    // The title is a right-hand page with the notice facing it.
    add(this.setNotice(), { kind: 'imprint' });
    add(this.setTitle(), { kind: 'title' });
    const story = this.chapters.map((paragraphs, chapter) => this.setChapter(paragraphs, chapter));
    const rows = this.contentsPages();
    // A chapter opens on a right-hand page, with nothing at all on the one facing it.
    const bare = (before: number): number => (before % 2 === 0 ? 1 : 2);
    let at = out.length + rows.length;
    const starts = story.map((sheets) => {
      at += bare(at);
      const start = pageNumber(at);
      at += sheets.length;
      return start;
    });
    for (const sheet of this.setContents(rows, starts)) add(sheet, { kind: 'contents' });
    story.forEach((sheets, chapter) => {
      for (let more = bare(out.length); more > 0; more -= 1) add(emptySheet(), { kind: 'blank' });
      sheets.forEach((sheet, index) => {
        const opener = index === 0;
        add(sheet, { kind: 'story', chapter, opener, head: opener ? null : out.length % 2 === 0 ? this.book.title : this.nameOf(chapter), endsChapter: index === sheets.length - 1 });
      });
    });
    if (out.length % 2 === 1) add(emptySheet(), { kind: 'blank' });
    return out.map((page, index): LongPage => {
      const side: PageSide = index % 2 === 0 ? 'left' : 'right';
      const margins = this.margins('long', side);
      return {
        ...page,
        index,
        number: pageNumber(index),
        side,
        margins,
        height: this.height,
        lines: page.lines.map((line) => ({ ...line, x: line.x + margins.left })),
        drawings: page.drawings.map((each) => ({ ...each, x: each.x + margins.left })),
      };
    });
  }

  private nameOf(chapter: number): string {
    return chapterName(this.chapters[chapter]?.[0]?.text ?? '');
  }

  /** The room for words: how wide, and from where to where down the page. */
  private get room(): { width: number; top: number; bottom: number } {
    const { left, right, top, bottom } = this.margins('long', 'left');
    return { width: PAGE_CANVAS_WIDTH - left - right, top, bottom: this.height - bottom };
  }

  /** `chapter`'s are the same but for the room a running head takes. */
  private margins(kind: 'chapter' | 'long', side: PageSide): PageMargins {
    return pageMargins(kind, side, this.floor, this.height);
  }

  /** A chapter, opened a little way down a fresh page. */
  private setChapter(paragraphs: readonly LongParagraph[], chapter: number): Sheet[] {
    const { px } = this;
    const { width, top, bottom } = this.room;
    // Open lines and a whole line between paragraphs where there is room for them.
    const roomy = this.floor <= 54;
    const step = Math.round(px * (this.floor <= 38 ? 1.34 : roomy ? 1.3 : 1.24));
    const gap = roomy ? step : step * 0.8;
    const sheets: Sheet[] = [];
    let sheet = emptySheet();
    let y = top;
    const rowsLeft = (from: number): number => Math.floor((bottom - from) / step + 0.02);
    const turn = (): void => {
      sheets.push(sheet);
      sheet = emptySheet();
      y = top;
    };
    const fresh = (): boolean => sheet.lines.length === 0 && sheet.drawings.length === 0;

    const big = Math.round(px * HEADING_SCALE);
    y += Math.round(((bottom - top) * HEADING_SINK) / step) * step;
    sheet.lines.push({ text: this.nameOf(chapter), x: 0, centred: true, y: y + step, px: big });
    sheet.from = { chapter, paragraph: 0, word: 0 };
    y += step * 3 - gap;

    const place = (lines: readonly SetLine[]): void => {
      for (const line of lines) {
        sheet.lines.push({ text: line.text, x: line.indent, centred: line.centred, y: y + step / 2, px });
        sheet.from ??= { chapter, paragraph: line.paragraph, word: line.word };
        y += step;
      }
    };
    for (let at = 1; at < paragraphs.length; at += 1) {
      const first = at;
      // The lines of one rhyme are kept together as one paragraph's are.
      let lines: SetLine[] = [];
      for (;;) {
        const { text, verse, centred } = paragraphs[at]!;
        const indent = verse ? px * VERSE_IN : 0;
        const paragraph = at;
        lines.push(...this.wrap(curly(text), px, width - indent - 1).map((line) => ({ ...line, paragraph, indent, centred })));
        if (!paragraphs[at + 1]?.tight) break;
        at += 1;
      }
      if (!fresh()) y += gap;
      while (lines.length > 0) {
        const room = Math.max(0, rowsLeft(y));
        let take = Math.min(lines.length, room);
        // Never one line of it alone, at the foot or over the page.
        if (take < lines.length && lines.length - take === 1) take -= 1;
        if (take < lines.length && take < 2) take = 0;
        if (take === 0 && fresh()) take = Math.max(1, room);
        place(lines.slice(0, take));
        lines = lines.slice(take);
        if (lines.length > 0) turn();
      }
      for (const spot of DRAWINGS) {
        if (spot.chapter !== chapter) continue;
        const last = paragraphs.slice(first, at + 1).some((each) => each.text.endsWith(spot.after));
        if (!last) continue;
        const [w, h] = spot.size;
        // Half a line of air above it and below, over whatever is left of its last line.
        const air = step;
        const full = Math.min(width / w, (bottom - top - air) / h);
        let scale = Math.min(full, (rowsLeft(y) * step - air) / h);
        if (scale < Math.min(full, (width * LEAST_DRAWING) / w)) {
          turn();
          scale = full;
        }
        const slot = Math.ceil((h * scale + air) / step - 0.01) * step;
        sheet.drawings.push({ file: spot.file, x: (width - w * scale) / 2, y: y + (slot - h * scale) / 2, w: w * scale, h: h * scale });
        y += slot - gap;
      }
    }
    if (!fresh()) turn();
    return sheets;
  }

  private setTitle(): Sheet {
    const { width, bottom } = this.room;
    const top = this.margins('chapter', 'right').top;
    const sheet = emptySheet();
    const line = (text: string, scale: number, y: number): number => {
      const px = Math.round(this.px * scale);
      for (const each of this.wrap(text, px, width - 1)) {
        sheet.lines.push({ text: each.text, x: 0, centred: true, y: y + px * 0.6, px });
        y += px * 1.2;
      }
      return y;
    };
    let y = line(this.book.title, HEADING_SCALE, top);
    y = line(LONG_BOOK_WORDS.by, 1, y + this.px * 0.3) + this.px * 0.5;
    const [w, h] = COVER_DRAWING.size;
    const scale = Math.min(width / w, (bottom - y) / h);
    sheet.drawings.push({ file: COVER_DRAWING.file, x: (width - w * scale) / 2, y, w: w * scale, h: h * scale });
    return sheet;
  }

  /**
   * The notice of who made it: as a printed one is, small, at the foot of its
   * page. All of it is on the one page that faces the title, so where that is
   * too much for the TEXT RULE's letters it is the one thing in the book set
   * smaller, by as little as will do.
   */
  private setNotice(): Sheet {
    const least = 10;
    let px = this.floor;
    let sheet = this.noticeIn(px);
    while (!sheet && px > least) sheet = this.noticeIn(--px);
    if (px < this.floor) {
      // Small already, it goes a little smaller still if that keeps its addresses whole.
      const { width } = this.room;
      const words = LONG_BOOK_WORDS.licence.flatMap(wordsOf);
      let whole = px;
      while (whole > px * 0.85 && words.some((word) => this.width(word, whole) > width - 1)) whole -= 1;
      if (whole > px * 0.85) sheet = this.noticeIn(whole) ?? sheet;
    }
    return sheet ?? emptySheet();
  }

  /** The notice in letters `px` tall, or null if it takes more than a page. */
  private noticeIn(px: number): Sheet | null {
    const { width, bottom } = this.room;
    const top = this.margins('chapter', 'left').top;
    const step = Math.round(px * 1.16);
    const gap = px * 0.42;
    const sheet = emptySheet();
    let y = top;
    const say = (text: string): void => {
      for (const line of this.wrap(text, px, width - 1)) {
        sheet.lines.push({ text: line.text, x: 0, centred: false, y: y + step / 2, px });
        y += step;
      }
      y += gap;
    };
    LONG_BOOK_WORDS.made.forEach(say);
    const marks = Math.round(px * 1.9);
    sheet.marks = { y: y + gap / 2, h: marks };
    y += marks + gap * 1.5;
    LONG_BOOK_WORDS.licence.forEach(say);
    const down = bottom - (y - gap);
    if (down < 0) return null;
    sheet.lines = sheet.lines.map((line) => ({ ...line, y: line.y + down }));
    sheet.marks = { ...sheet.marks, y: sheet.marks.y + down };
    return sheet;
  }

  /** How the contents fall on their pages: how many rows each takes, and how tall a row is. */
  private contentsPages(): { count: number; h: number }[] {
    const rows = this.chapters.length + 1;
    const { floor } = this;
    const bottom = this.height - this.margins('chapter', 'left').bottom;
    const { top, head } = this.contentsTop;
    const first = Math.floor((bottom - top - head) / (floor * ROW_LEAST));
    if (first >= rows) return [{ count: rows, h: Math.min(floor * ROW_MOST, (bottom - top - head) / rows) }];
    // On two pages or more they are shared out evenly, so each has room to spare.
    const count = Math.ceil(rows / Math.ceil(rows / first));
    const h = Math.min(floor * ROW_MOST, (bottom - top - head) / count);
    return Array.from({ length: Math.ceil(rows / count) }, (_, page) => ({ count: Math.min(count, rows - page * count), h }));
  }

  private get contentsTop(): { top: number; head: number } {
    return { top: this.margins('chapter', 'left').top, head: Math.round(this.px * CONTENTS_HEADING * 1.25) };
  }

  private setContents(pages: readonly { count: number; h: number }[], starts: readonly number[]): Sheet[] {
    const { top, head } = this.contentsTop;
    const entries: { chapter: ContentsRow['chapter']; text: string; number: number }[] = this.chapters.map((_, chapter) => ({ chapter, text: this.nameOf(chapter), number: starts[chapter]! }));
    entries.push({ chapter: 'bookmark', text: LONG_BOOK_CHIPS.bookmark, number: 0 });
    return pages.map(({ count, h }, index) => {
      const sheet = emptySheet();
      let y = top;
      if (index === 0) {
        const px = Math.round(this.px * CONTENTS_HEADING);
        sheet.lines.push({ text: LONG_BOOK_CHIPS.contents, x: 0, centred: true, y: y + px * 0.6, px });
      }
      if (index === 0 || pages.length % 2 === 0) y += head;
      for (const entry of entries.splice(0, count)) {
        sheet.rows.push({ ...entry, y, h });
        y += h;
      }
      return sheet;
    });
  }
}
