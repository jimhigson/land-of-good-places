# Handoff: the dragon's long book

"Do Not Feed The Troll!" by Ryan Cartwright, in the library's secret den. Branch
`feat/dragons-long-book`.

- His files: `src/world/library/longBooks/doNotFeedTheTroll/` (text, drawings,
  ATTRIBUTION.md, CORRECTIONS.md, corrections.diff). Any change to `story.txt`
  needs its row in CORRECTIONS.md: `test/library/long-book.test.ts` puts every
  row back and compares with a digest of his file.
- Layout: `reader/longBook.ts` (no DOM). A chapter is laid out when somebody
  comes near it. Rhymes and drawings are placed by `longBooks/trollLayout.ts`.
- Reader: the ordinary `BookReader`. Its `faces` are a window of a few spreads,
  moved along after each turn (`hang`, `settleLong`).
- Ribbon: `reader/longBookmark.ts`, saved as `flags.longBook` (`v: 1`), a place
  in the text. A link that starts in the den does not save (the den's old rule),
  so test the ribbon from `/library`.
- Den: `DragonsBook.ts`, places in `layout.ts`, model `art/sculta/dragons_book.sculta`.
