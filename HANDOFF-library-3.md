# The owl reads a real book (branch `feat/owl-reads-a-real-book`)

- `src/world/library/storyBook.ts`: the book in her hands; which line she is on; put away at the end.
- `src/world/library/reader/owlBook.ts` (its own chunk): the drawn book, painted by the reader's own `PageArtist` a page at a time while the children gather, then made ready with `ViewWarmup`.
- `src/world/library/reader/owlBookPages.ts`: which pages are open for a line, and when the camera comes close.
- `src/world/library/storyCamera.ts` `lookAtPages`: the close view, laid over the shoulder shot.
- `check:library`, "THE OWL'S BOOK" (mutation `owl-book-late`); `test/library/owlBook.test.ts`.
- See it: `/library?sit=1&story=now`.
- The clashes with `feat/library-older-readers` and the long book are all "keep both".
