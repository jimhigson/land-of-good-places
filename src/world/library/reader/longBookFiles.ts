import type { LibraryBook } from '../books';
import { LongBookVolume, type MeasureWords } from './longBook';

/**
 * **The long book's own files, fetched when it is opened**: its words, then
 * each drawing as a page near it is reached. Each is a small chunk of its own,
 * so the boot never carries them and the service worker keeps them for a visit
 * with no internet, as it does every room.
 */
const DRAWINGS = import.meta.glob<string>('../longBooks/doNotFeedTheTroll/drawings/*.webp', { query: '?inline', import: 'default' });

let words: Promise<string> | null = null;

export async function openLongBook(book: LibraryBook, measure: MeasureWords): Promise<LongBookVolume> {
  words ??= import('../longBooks/doNotFeedTheTroll/story.txt?raw').then((file) => file.default);
  try {
    return new LongBookVolume(book, await words, measure);
  } catch (error) {
    words = null;
    throw error;
  }
}

/** His drawings, each kept once it has come until the book is shut. */
export class LongBookDrawings {
  private readonly have = new Map<string, HTMLImageElement | null>();
  private readonly arrived: (file: string) => void;

  /** `arrived` is told of each one as it comes, to paint its page again. */
  constructor(arrived: (file: string) => void) {
    this.arrived = arrived;
  }

  /** The drawing, or null while it is on its way. */
  get(file: string): HTMLImageElement | null {
    const known = this.have.get(file);
    if (known !== undefined) return known;
    void this.load(file);
    return null;
  }

  /** Fetches the drawing now; it is there when this is done, or could not be had. */
  async load(file: string): Promise<void> {
    if (this.have.has(file)) return;
    this.have.set(file, null);
    await this.fetch(file);
  }

  clear(): void {
    this.have.clear();
  }

  private async fetch(file: string): Promise<void> {
    const load = DRAWINGS[`../longBooks/doNotFeedTheTroll/drawings/${file}.webp`];
    if (!load) throw new Error(`long book: no drawing called ${file}`);
    try {
      const image = new Image();
      image.src = await load();
      await image.decode();
      if (!this.have.has(file)) return;
      this.have.set(file, image);
      this.arrived(file);
    } catch (error) {
      // Asked for again the next time its page is painted.
      this.have.delete(file);
      console.warn(`Land of Good Places: the drawing ${file} did not load`, error);
    }
  }
}
