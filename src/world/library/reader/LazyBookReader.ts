import type { Camera, Mesh, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { bookById, type LibraryBook } from '../books';
import type { BookReader, BookReaderOptions, ReaderFraming, ReaderOwner } from './BookReader';
import type * as ReaderChunk from './readerChunk';
import type { PaintedFace } from './pageFaces';
import type { LongPlace } from './longBook';
import type { OwlBook } from './owlBook';
import { chunkPart } from '../../lazyChunks';
import { LIBRARY_ROOM } from '../../interiors';
import { HOTEL_SHARED_GLB } from '../../../art/models/hotelAssets';
import { TOY_BALLOONS_GLB } from '../../../art/models/balloons';
import { REPTILE_CREATURES_GLB } from '../../../art/models/reptileCreaturesAssets';
import { kidLookOf } from '../../../entities/kidLook';
import { loadLook } from '../../../entities/kidDressing';
import { gameStore } from '../../../state';
import { allOf } from '../../LazyPart';
import { SPACE_ALIEN_GLB } from '../../../art/models/spaceAlien';

/** The reader's chunk, the owl's book in it — a `LazyPart` for its timeout, so a hung fetch lets the held park go. */
const READER = chunkPart<typeof ReaderChunk>('the book reader', 'src/world/library/reader/readerChunk.ts', () => import('./readerChunk'));

type LazyReaderOptions = Omit<BookReaderOptions, 'models'>;

/** The reader, the reading room it draws, and what else its pictures are drawn with. */
const READER_PARTS = allOf(READER, LIBRARY_ROOM, TOY_BALLOONS_GLB, REPTILE_CREATURES_GLB, HOTEL_SHARED_GLB);

/**
 * **The book reader, fetched the first time a book is opened** — never at boot.
 *
 * `BookReader` and everything a page is drawn with (`pagePictures.ts`, the
 * story-props kit `storyProps.glb`, `readerAssets.ts`) are a lazy chunk of
 * their own: about 600 KB that a child who never opens a book has no use for,
 * and the thing that, with the rest, pushed the boot chunk past the service
 * worker's precache limit (Jim, 12 Nov 2026: *"all interiors should be loaded
 * on-demand on entering that room, same for all sub-games"*). `check:boot-chunk`
 * fails if anything statically reachable from the boot entry pulls
 * `BookReader.ts` back in.
 *
 * Every road to a book — a shelf's Read chip, a Cute-o-dex bookmark, the
 * `/book?id=` deep link — goes through {@link openBook} here, which answers
 * synchronously (is this a book?) and opens it as soon as the chunk is in.
 * While it is on its way {@link isOpen} is already true, so the park is held
 * exactly as it is under an open book, and a second press cannot start a walk
 * out from under the reader that is about to appear.
 *
 * Once loaded it is a plain pass-through: every member `check:book-reader`
 * reads is forwarded, so the check reads the same object the game does.
 */
export class LazyBookReader {
  private options: LazyReaderOptions;
  private reader: BookReader | null = null;
  private loading: Promise<BookReader> | null = null;
  /** The book asked for while the chunk was loading; opened when it lands. */
  private pendingBook: LibraryBook | null = null;
  private disposed = false;

  constructor(options: LazyReaderOptions) {
    this.options = options;
  }

  /**
   * **With two players it is one child's own**, over her own part of the
   * screen (`container`: her pane) and stopping nobody (`ReaderOwner`). Said
   * once the screen's halves are made and before any book is opened: a
   * reader already built is left as it is.
   */
  inHalf(container: HTMLElement, own: ReaderOwner): void {
    if (this.reader || this.loading) return;
    this.options = { ...this.options, container, own };
  }

  /** Whose pictures: her own store's, player one's with one player. */
  private get store(): typeof gameStore {
    return this.options.own?.store ?? gameStore;
  }

  /** True once the reader's chunk has been fetched and built. */
  get loaded(): boolean {
    return this.reader !== null;
  }

  /** Fetches and builds the reader if nobody has yet. Safe to call repeatedly. */
  load(): Promise<BookReader> {
    if (this.loading) return this.loading;
    // The reading room first: a page that pictures the library draws the
    // room's own owl, desk and shelves, which are its chunk's, not the
    // reader's (`pagePictures.ts`'s `libraryArt`). The hotel's bowls and pet
    // bed, which it draws too. And the alien, who is in one
    // book; that picture does without it if it cannot be had.
    this.loading = Promise.all([READER_PARTS.load(), SPACE_ALIEN_GLB.load().catch(() => null)]).then(([[{ BookReader }, , toys, creatures, hotel]]) => {
      const reader = new BookReader({ ...this.options, models: { toys, creatures, hotel } });
      if (this.disposed) {
        reader.dispose();
      } else {
        this.reader = reader;
      }
      const pending = this.pendingBook;
      this.pendingBook = null;
      if (pending && !this.disposed) this.openNow(reader, pending);
      return reader;
    });
    this.loading.catch((error: unknown) => {
      // Offline on a visit that never fetched it: let the park go again rather
      // than holding it under a book that is not coming.
      console.error('Land of Good Places: the book reader failed to load', error);
      this.pendingBook = null;
      this.loading = null;
    });
    return this.loading;
  }

  get isOpen(): boolean {
    return this.pendingBook !== null || (this.reader?.isOpen ?? false);
  }

  /** The reader's own camera — `check:book-reader` projects the pages through it. Null until loaded. */
  get camera(): PerspectiveCamera | null {
    return this.reader?.camera ?? null;
  }

  get bookId(): string | null {
    return this.reader?.bookId ?? this.pendingBook?.id ?? null;
  }

  get spread(): number {
    return this.reader?.spread ?? 0;
  }

  get spreadCount(): number {
    return this.reader?.spreadCount ?? 0;
  }

  get turning(): boolean {
    return this.reader?.turning ?? false;
  }

  get framing(): ReaderFraming {
    return this.reader?.framing ?? 'spread';
  }

  get pagesFit(): boolean {
    return this.reader?.pagesFit ?? true;
  }

  framedFace(): number | null {
    return this.reader?.framedFace() ?? null;
  }

  facesPainted(): readonly (PaintedFace | null)[] {
    return this.reader?.facesPainted() ?? [];
  }

  faceMesh(index: number): Mesh | null {
    return this.reader?.faceMesh(index) ?? null;
  }

  visibleFaces(): { left: number; right: number } {
    return this.reader?.visibleFaces() ?? { left: 0, right: 1 };
  }

  /** Opens `bookId`; false (and nothing happens) if it is not one of the library's books. */
  openBook(bookId: string): boolean {
    const book = bookById(bookId);
    if (!book) return false;
    return this.openLibraryBook(book);
  }

  /** {@link BookReader.openLibraryBook}, once the reader is in. */
  openLibraryBook(book: LibraryBook): boolean {
    if (this.reader) return this.openNow(this.reader, book);
    this.pendingBook = book;
    void this.load();
    return true;
  }

  /** `book`, for the owl to hold open and turn the pages of — once the reader, whose painting it is, is in. */
  async owlBook(book: LibraryBook, scene: Scene, camera: () => Camera): Promise<OwlBook> {
    const [[{ OwlBook }, , toys, creatures, hotel], reader] = await Promise.all([READER_PARTS.load(), this.load(), loadLook(kidLookOf(this.store.get()))]);
    return new OwlBook(this.options.renderer, { toys, creatures, hotel }, book, () => reader.warmStep(), scene, camera);
  }

  /** Opens it, once all she wears in its pictures is here, and its words if it is the long book. The park is held meanwhile, as for the chunk. */
  private openNow(reader: BookReader, book: LibraryBook): boolean {
    // Every picture of her is drawn once, so all she has on must be here first.
    const dressed = loadLook(kidLookOf(this.store.get()));
    if (!book.long && !dressed) return reader.openLibraryBook(book);
    this.pendingBook = book;
    Promise.all([book.long ? reader.fetchLongBook(book) : null, dressed]).then(
      ([volume]) => {
        if (this.disposed || this.pendingBook !== book) return;
        this.pendingBook = null;
        reader.openLibraryBook(book, volume);
      },
      (error: unknown) => {
        console.error('Land of Good Places: the book did not load', error);
        if (this.pendingBook === book) this.pendingBook = null;
      },
    );
    return true;
  }

  /** The reader itself, once it is in: what the checks ask about its covers, its paper and its ribbon. */
  get inner(): BookReader | null {
    return this.reader;
  }

  get longPlace(): LongPlace | null {
    return this.reader?.longPlace ?? null;
  }

  /** She has done with it: it shuts, and then it goes ({@link BookReader.leave}). */
  leave(): void {
    this.pendingBook = null;
    this.reader?.leave();
  }

  /** Puts it away at once. */
  close(): void {
    this.pendingBook = null;
    this.reader?.close();
  }

  next(): void {
    this.reader?.next();
  }

  previous(): void {
    this.reader?.previous();
  }

  steer(moveX: number, moveY = 0): void {
    this.reader?.steer(moveX, moveY);
  }

  pressFocused(): void {
    this.reader?.pressFocused();
  }

  update(dt: number): void {
    this.reader?.update(dt);
  }

  render(renderer: WebGLRenderer): void {
    this.reader?.render(renderer);
  }

  /**
   * One step of the reader's shader warm-up, once it is loaded — and nothing
   * before then. The bus ride used to warm the reader at boot; it is not
   * fetched at boot any more, so a first book pays its warm-up when it opens
   * (`BookReader.openLibraryBook`'s `ensureWarm`, behind the held park).
   */
  warmStep(): boolean {
    return this.reader?.warmStep() ?? false;
  }

  dispose(): void {
    this.disposed = true;
    this.pendingBook = null;
    this.reader?.dispose();
    this.reader = null;
  }
}
