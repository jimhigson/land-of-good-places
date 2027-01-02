import { saveFlags, type SaveFlags } from '../../../state/flags';
import type { SavedBookPlace, SavedLongBook } from '../../../state/save';
import { DRAGONS_BOOK_CHAPTERS } from '../longBooks';
import type { LongPlace } from './longBook';

/**
 * **Her ribbon in the long book**, kept in the save as a place in the text.
 *
 * It goes with her as she turns the pages. Going to another chapter from the
 * chapters page leaves it where it is, so she can look about and come back; if
 * she reads on from there it comes along, and the place it left is kept, so
 * "Back to my bookmark" always has somewhere to go.
 */
const toSaved = (place: LongPlace): SavedBookPlace => [place.chapter, place.paragraph, place.word];
const fromSaved = (place: SavedBookPlace | undefined): LongPlace | null => (place ? { chapter: place[0], paragraph: place[1], word: place[2] } : null);
const same = (a: LongPlace | null, b: LongPlace | null): boolean =>
  a !== null && b !== null && a.chapter === b.chapter && a.paragraph === b.paragraph && a.word === b.word;

export class LongBookmark {
  /** Whose ribbon: her own save's flags (`state/profile.ts`' `flagsOf`), player one's where none is given. */
  private readonly flags: SaveFlags;

  constructor(flags: SaveFlags = saveFlags) {
    this.flags = flags;
  }

  /** She has gone somewhere from the chapters page and not turned a page since. */
  private looking = false;

  get at(): LongPlace | null {
    return fromSaved(this.flags.longBook.at);
  }

  get done(): readonly number[] {
    return this.flags.longBook.done;
  }

  get allDone(): boolean {
    return this.done.length >= DRAGONS_BOOK_CHAPTERS;
  }

  /** Where "Back to my bookmark" goes, or null for nowhere but here. */
  get back(): LongPlace | null {
    return this.looking ? this.at : fromSaved(this.flags.longBook.was);
  }

  open(): void {
    this.looking = false;
  }

  /** She has turned to the page that begins at `place`. */
  turnedTo(place: LongPlace): void {
    const left = this.at;
    if (same(left, place)) {
      this.looking = false;
      return;
    }
    this.save({ at: toSaved(place), ...(this.looking && left ? { was: toSaved(left) } : {}) });
    this.looking = false;
  }

  /** She has chosen a chapter. */
  lookAt(): void {
    if (this.at) this.looking = true;
  }

  /** She has gone back to her bookmark: the ribbon is there, and the place she left is the one kept. */
  goBack(): LongPlace | null {
    const back = this.back;
    if (back && !this.looking) {
      const left = this.at;
      const { was: _was, ...rest } = this.flags.longBook;
      this.flags.setLongBook({ ...rest, at: toSaved(back), ...(left ? { was: toSaved(left) } : {}) });
    }
    this.looking = false;
    return back;
  }

  /** She has reached a chapter's last page. True the first time. */
  finish(chapter: number): boolean {
    if (this.done.includes(chapter)) return false;
    this.save({ done: [...this.done, chapter].sort((a, b) => a - b) });
    return true;
  }

  private save(change: Partial<Omit<SavedLongBook, 'v'>>): void {
    this.flags.setLongBook({ ...this.flags.longBook, ...change });
  }
}
