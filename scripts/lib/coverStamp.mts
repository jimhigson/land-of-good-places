import { createHash } from 'node:crypto';
import { PALETTE } from '../../src/core/palette.ts';
import { BOOKS } from '../../src/world/library/books.ts';

/** What the library's covers are painted from, in shelf order: `displayBook.glb` carries it, and `check:library` compares. */
export function coverStamp(): string {
  const from = BOOKS.map((book) => [book.id, PALETTE[book.cover], book.titlePicture]);
  return createHash('sha256').update(JSON.stringify(from)).digest('hex').slice(0, 16);
}
