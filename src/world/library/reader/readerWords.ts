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

/** The long book's own page of buttons. */
export const LONG_BOOK_CHIPS = {
  contents: 'Chapters',
  bookmark: 'Back to my bookmark',
} as const;

/**
 * **Who made the long book, on its title page and its last page.** Each line is
 * a statement we owe the author under Creative Commons BY-SA 4.0
 * (`longBooks/doNotFeedTheTroll/ATTRIBUTION.md`), so it is held to a written
 * page's limits rather than a chip's. Everything else in that book is his.
 */
export const LONG_BOOK_WORDS = {
  by: 'by Ryan Cartwright',
  drawingsBy: 'Drawings by Yagoo876 and Ryan Cartwright',
  credits: [
    'Do Not Feed The Troll! is by Ryan Cartwright.',
    '(c) Copyright 2014 Ryan P Cartwright',
    'Drawings by Yagoo876 and Ryan Cartwright, © Ryan Cartwright.',
    'It is free to share under Creative Commons BY-SA 4.0.',
    'creativecommons.org/licenses/by-sa/4.0',
    'Find this book, and more of his stories, at:',
    'www.crimperbooks.co.uk/books/troll',
    'It was very slightly changed for this game.',
    'One phrase in chapter 7 is ours, and one drawing and his extra pages are left out.',
  ],
} as const;
