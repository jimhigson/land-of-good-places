/**
 * **The reader's own words** — the only copy in the book reader that is not
 * in a book (`books.ts`, `chapterBooks/`). One table, so `check:brevity` can
 * walk it (`scripts/check-copy-brevity.mts`) like every other line a child
 * reads.
 *
 * - `theEnd` is painted on every book's last page.
 * - `turnUpright` is shown over a chapter book on a screen too short to lay
 *   its pages out legibly — a phone held on its side (`BookReader`'s "A
 *   chapter book on a short screen"). Held upright, the page fits.
 */
export const READER_WORDS = {
  theEnd: 'The End',
  turnUpright: 'Turn your phone upright to read!',
} as const;

/** The long book's contents page, and the names its numbered chapters go by at the head of a page. */
export const LONG_BOOK_CHIPS = {
  contents: 'Contents',
  chapter: 'Chapter',
  bookmark: 'Back to my bookmark',
} as const;

/**
 * **Who made the long book, on its title page and on the page facing it.**
 * Each line is a statement we owe the author under Creative Commons BY-SA 4.0
 * (`longBooks/doNotFeedTheTroll/ATTRIBUTION.md`), so it is held to a
 * `credit`'s limits by `check:brevity`, not a chip's. Everything else in that
 * book is his. The licence's own marks are drawn between `made` and `licence`.
 */
export const LONG_BOOK_WORDS = {
  by: 'by Ryan Cartwright',
  made: [
    'Do Not Feed The Troll!',
    'by Ryan Cartwright',
    'Copyright © 2014 Ryan P Cartwright',
    'Drawings by Yagoo876 and Ryan Cartwright, © Ryan Cartwright',
  ],
  licence: [
    'Free to share under Creative Commons BY-SA 4.0:',
    'creativecommons.org/licenses/by-sa/4.0',
    'This book, and more of his stories:',
    'www.crimperbooks.co.uk/books/troll',
    'Changed for this game: spelling corrected, and one phrase in chapter 7.',
    'One drawing and his extra pages are left out.',
  ],
} as const;
