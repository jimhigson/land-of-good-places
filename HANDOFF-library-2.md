# The library: books you can see, the older readers' room, the owl's real book

Three PRs, in order, each from main: A big books (this branch), B the older readers' room, C the owl reads a real book.

- A: `displayBook.ts` draws a readable book (Sculta shape + one cover sheet in `displayBook.glb`, `pnpm run sculpt:display-book`). Read = `isBookRead`; no save field. Slots in `layout.ts`. Left: `check:library`, quieter background books, ASSET_MANIFEST/ART_DIRECTION, pictures, preview.
- B: chapter books leave west-4/5 for the new room.
- C: the owl's book draws its pages with the reader's own painting.
