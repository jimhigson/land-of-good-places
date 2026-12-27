/**
 * **Which pages the owl's book is open at** while she reads a story aloud, and
 * when the camera comes in to look at them. Plain arithmetic, no imports, so
 * `test/library/owlBook.test.ts` can hold it to every length of book.
 *
 * She says the title, then each page, then goodbye (`storyTime.ts`'s `read`);
 * the book's faces are the reader's own (`pageFaces.ts`'s `bookFaces`): an
 * endpaper first if the count would be odd, the title, the pages, "The End".
 */

/** How many two-page spreads a book of `pages` pages has. */
export function spreadCount(pages: number): number {
  return Math.ceil((pages + 2) / 2);
}

/** The spread open while she says line `line` of the reading of a book of `pages` pages. */
export function spreadOfLine(pages: number, line: number): number {
  const face = (pages % 2) + Math.min(Math.max(line, 0), pages + 1);
  return Math.floor(face / 2);
}

/**
 * **Now and then the camera comes in to the pages** (Jim, 26 December 2026:
 * *"the camera should sometimes pan to show the pages of the book"*): on every
 * other spread, from its first page to its last, so it comes in as the page
 * turns and stays while both pictures are read out; the last spread's with
 * "The End" on it, while she says the first goodbye.
 */
export function closeAtLine(pages: number, line: number): boolean {
  return line >= 1 && line <= pages + 1 && spreadOfLine(pages, line) % 2 === 1;
}
