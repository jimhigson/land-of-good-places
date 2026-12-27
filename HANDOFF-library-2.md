# The library: books you can see, the older readers' room, the owl's real book

Three PRs, in order, each from main: A big books (this branch), B the older readers' room, C the owl reads a real book.

- A: `displayBook.ts` draws a readable book (Sculta shape + one cover sheet in `displayBook.glb`, `pnpm run sculpt:display-book`). Read = `isBookRead`; no save field. Slots in `layout.ts`. Left: `check:library`, quieter background books, ASSET_MANIFEST/ART_DIRECTION, pictures, preview.
- B: `olderRoom.ts` builds the room off the east wall; the chapter books stand there. The lamps along the bookcases (`shelfLamps.ts`) are one light picture shown by `BulbLight.rest(room)`; a lamp more is one entry in `shelfLamps()`. The den's bookcases have them too (`roomShell.ts`), and floor lamps stand about (`LIBRARY_STANDING_LAMPS` in `layout.ts`, one draw); a floor lamp must stay out of the children's way to the story rug and the check's stand spots. Left: preview.
- C: the owl's book draws its pages with the reader's own painting.
