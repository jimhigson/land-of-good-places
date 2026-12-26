/**
 * **How his plain text is set out on our pages**: which lines are the troll's
 * rhymes, and which paragraph each drawing follows, as on his own web pages
 * (looked at 26 Dec 2026). Ours, not his: it changes no word of the story.
 */

/**
 * The troll's rhymes in chapters 6 and 10, as line numbers of `story.txt`,
 * first to last. His first five chapters mark their own (one blank line
 * between the lines of a rhyme, two between paragraphs); from chapter 6 the
 * file has one blank line everywhere.
 */
export const VERSE_LINES: readonly (readonly [number, number])[] = [
  [1551, 1557], [1561, 1567], [1571, 1577], [1585, 1589], [1595, 1597], [1605, 1607], [1611, 1619], [1623, 1631],
  [1637, 1639], [1643, 1645], [1651, 1653], [1657, 1661],
  [2219, 2221], [2229, 2231], [2235, 2243], [2251, 2257], [2339, 2345], [2351, 2353], [2357, 2367],
].map(([from, to]) => [from! - 162, to! - 162] as const);

export interface DrawingSpot {
  /** Its file in the book's own folder, without the ending. */
  readonly file: string;
  /** The chapter, counted from 0. */
  readonly chapter: number;
  /** The last words of the paragraph it follows. */
  readonly after: string;
  /** The file's pixels, across and down. */
  readonly size: readonly [number, number];
}

export const DRAWINGS: readonly DrawingSpot[] = [
  { file: 'ch1-shocked', chapter: 0, after: 'revealed anything more about itself.', size: [800, 488] },
  { file: 'ch1-sign', chapter: 0, after: 'What good will feeding it do anyway?”', size: [900, 550] },
  { file: 'ch1-troll', chapter: 0, after: 'change slightly as it moved.', size: [579, 300] },
  { file: 'ch5-kitchen', chapter: 4, after: '“What the..?” I stuttered.', size: [800, 554] },
  { file: 'ch6-garden', chapter: 5, after: 'started muttering to himself.', size: [900, 739] },
  { file: 'ch8-messy', chapter: 7, after: 'pretty much like mine – a mess.', size: [800, 546] },
  { file: 'ch10-trollwool', chapter: 9, after: 'I cannot afford to be late.”', size: [900, 779] },
  { file: 'ch11-trapped', chapter: 10, after: 'asteroid just past Saturn.', size: [800, 582] },
  { file: 'ch11-roboteers', chapter: 10, after: 'finding lost dogs and cats.', size: [800, 538] },
];

export const COVER_DRAWING = { file: 'cover', size: [671, 1050] } as const;
