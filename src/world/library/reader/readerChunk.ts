/**
 * **The one lazy chunk of everything that draws a book's pages**: the reader she
 * opens, and the book the owl holds. One, because they share their painting: as
 * two they would both import a third, and if that ever failed to fetch neither
 * could be loaded again that session (`lazyChunks.ts`).
 */
export { BookReader } from './BookReader';
export { OwlBook } from './owlBook';
