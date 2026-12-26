import type { LibraryBook } from '../books';

/**
 * **The long book the baby dragon guards** (Jim, 26 Dec 2026: *"maybe it is
 * where one very long chapter book is stored, for older children"*): somebody
 * else's whole novel, read in the library's own reader with a ribbon at her
 * place.
 *
 * Only what the park needs before the book is opened is here. Its words and
 * drawings are the author's, under his own licence, in a folder of their own
 * (`doNotFeedTheTroll/`, with its ATTRIBUTION.md) and are fetched when she
 * opens it (`reader/longBookFiles.ts`). It is not in `BOOKS`: those are the
 * library's own books, one to a shelf slot.
 */
export const DRAGONS_BOOK: LibraryBook = {
  id: 'doNotFeedTheTroll',
  kind: 'chapter',
  title: 'Do Not Feed The Troll!',
  hint: 'The dragon is guarding a very long book.',
  cover: 'leafDeep',
  titlePicture: { cast: [], sky: 'skyDayBottom' },
  pages: [],
  long: true,
};

export const LONG_BOOKS: readonly LibraryBook[] = [DRAGONS_BOOK];

/** His ten numbered chapters and the epilogue. The parser holds the text to it. */
export const DRAGONS_BOOK_CHAPTERS = 11;
