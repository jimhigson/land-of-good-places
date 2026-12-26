# The library: books you can see, the older readers' room, the owl's real book

Three PRs, in order, each from main: A big books (this branch), B the older readers' room, C the owl reads a real book.

- A: `displayBook.ts` draws a readable book (Sculta shape + one cover sheet in `displayBook.glb`, `pnpm run sculpt:display-book`). Read = `isBookRead`; no save field. Slots in `layout.ts`. Left: `check:library`, quieter background books, ASSET_MANIFEST/ART_DIRECTION, pictures, preview.
- B: `olderRoom.ts` builds the room off the east wall; the chapter books stand there. The lamps along the bookcases (`shelfLamps.ts`) are one light picture shown by `BulbLight.rest(room)`; a lamp more is one entry in `shelfLamps()`. The den has none on purpose: its reading-stand light (feat/dragons-long-book) is its main light; whoever merges second looks at it with both in. Left: `check:library`, its mutations `seal-older` and `east-wall-stays`, preview.
- C: the owl's book draws its pages with the reader's own painting.
