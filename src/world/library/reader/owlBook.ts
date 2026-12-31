import type { PictureModels } from './pagePictures';
import { BufferGeometry, Group, Mesh, PlaneGeometry, type BufferAttribute, type MeshToonMaterial, type Camera, type Scene, type Texture, type WebGLRenderer } from 'three';
import { bakeModel, bakedBodyMaterial } from '../../../art/style/bake';
import { ViewWarmup } from '../../../core/viewWarmup';
import { PALETTE } from '../../../core/palette';
import { gameStore } from '../../../state';
import type { LibraryBook } from '../books';
import { LEAF_GRID, pageMaterial, readerLookFromPlayer } from './BookReader';
import { spreadCount, spreadOfLine } from './owlBookPages';
import { TURN_SECONDS, writeLeaf } from './pageCurl';
import { bookFaces, PageArtist } from './pageFaces';
import { createReaderCover, READER_BLOCK_THICKNESS, READER_PAGE_HEIGHT, READER_PAGE_WIDTH } from './readerAssets';

/**
 * **The book the owl reads from at story time** — Jim, 26 December 2026:
 * *"when the owl is reading they need to actually hold an open book and change
 * the pages, and the camera should sometimes pan to show the pages of the book
 * with the right page open"*.
 *
 * It is the very book a child takes off the shelf: the reader's own cover
 * (`readerAssets.ts`), its pages painted by the reader's own `PageArtist`, its
 * page turning on the reader's own curl (`pageCurl.ts`). What differs is only
 * that it lies in the room, so it is four draws: the cover baked into one, the
 * two pages it lies open at, and the page that is turning.
 *
 * **Nothing here is done all at once.** The pictures are the park's own models
 * drawn to a texture, and each is a frame's work, so the reader's shaders are
 * warmed a step a frame and then one page is painted every {@link PAINT_EVERY}
 * seconds, while the children are still walking to their cushions. A page not
 * painted yet is blank paper.
 */

/** Seconds between one page painted and the next. */
const PAINT_EVERY = 0.25;
/** Milliseconds a frame the finished book's shaders and pictures may take to be made ready. */
const WARM_BUDGET_MS = 2;
/** The least its words are painted at, canvas pixels: the TEXT RULE's floor on a phone held upright with the camera close on the pages. */
const MIN_FONT_PX = 78;
/** The story corner is dim, and the pages are what she came to see: they take this many times the light
 * other things do, and most of its blue, so white paper by lamplight is nearly white. */
const PAPER_BRIGHT = [4.2, 5, 6.6] as const;
/** The pages lie this much over the paper they lie on, and the turning one over them. */
const LIFT = 0.0008;

export class OwlBook {
  /** The reader's book frame: the spine's foot at the origin, x across, y up the page, z out of the paper. */
  readonly root = new Group();
  private readonly artist: PageArtist;
  private readonly textures: (Texture | null)[];
  private readonly blank: Texture | null;
  private readonly left: Mesh<PlaneGeometry, MeshToonMaterial>;
  private readonly right: Mesh<PlaneGeometry, MeshToonMaterial>;
  private readonly front: Mesh<PlaneGeometry, MeshToonMaterial>;
  private readonly back: Mesh<BufferGeometry, MeshToonMaterial>;
  private spread = 0;
  /** How far the page turning now has gone, 0 to 1, or null. */
  private turn: number | null = null;
  private warming = true;
  private paintIn = 0;
  private painted = 0;
  private disposed = false;
  private drawing = false;
  private drawn = false;
  private readonly renderer: WebGLRenderer;
  private readonly warmup: ViewWarmup;
  private readonly scene: Scene;
  private readonly camera: () => Camera;
  private inked = false;
  private inkReady = false;
  private readonly book: LibraryBook;
  private readonly warm: () => boolean;

  constructor(renderer: WebGLRenderer, models: PictureModels, book: LibraryBook, warm: () => boolean, scene: Scene, camera: () => Camera) {
    this.renderer = renderer;
    this.warmup = new ViewWarmup(renderer);
    this.scene = scene;
    this.camera = camera;
    this.book = book;
    this.warm = warm;
    this.artist = new PageArtist(renderer, models);
    this.textures = bookFaces(book).map(() => null);

    const cover = createReaderCover(PALETTE[book.cover]).root;
    // The paper block has a paint for each of its sides; baked, it is all paper.
    cover.traverse((part) => {
      if (part instanceof Mesh && Array.isArray(part.material)) part.material = part.material[4];
    });
    const body = new Mesh(bakeModel(cover).body, bakedBodyMaterial());
    body.name = 'library.owlBook.cover';

    const flat = (side: -1 | 1): Mesh<PlaneGeometry, MeshToonMaterial> => {
      const mesh = new Mesh(new PlaneGeometry(READER_PAGE_WIDTH, READER_PAGE_HEIGHT), pageMaterial());
      mesh.position.set((side * READER_PAGE_WIDTH) / 2, READER_PAGE_HEIGHT / 2, READER_BLOCK_THICKNESS + LIFT);
      mesh.name = `library.owlBook.${side < 0 ? 'left' : 'right'}`;
      return mesh;
    };
    this.left = flat(-1);
    this.right = flat(1);
    this.blank = this.left.material.map;

    const paper = new PlaneGeometry(LEAF_GRID.width, LEAF_GRID.height, LEAF_GRID.columns, LEAF_GRID.rows);
    this.front = new Mesh(paper, pageMaterial());
    // The page's other side: the same points wound the other way and its picture the other way round, so both
    // sides are the one ordinary front-side material the room already draws, and no shader is made for them.
    const other = new BufferGeometry();
    other.setAttribute('position', paper.getAttribute('position'));
    other.setAttribute('normal', paper.getAttribute('normal').clone());
    const uv = paper.getAttribute('uv').clone() as BufferAttribute;
    for (let i = 0; i < uv.count; i += 1) uv.setX(i, 1 - uv.getX(i));
    other.setAttribute('uv', uv);
    other.setIndex([...paper.getIndex()!.array].reverse());
    this.back = new Mesh(other, pageMaterial());
    for (const side of [this.front, this.back]) {
      side.name = 'library.owlBook.turning';
      side.frustumCulled = false;
    }
    for (const side of [this.left, this.right, this.front, this.back]) side.material.color.setRGB(...PAPER_BRIGHT);
    this.root.name = 'library.owlBook';
    this.root.add(body, this.left, this.right, this.front, this.back);
    this.show();
  }

  /** The spread it is open at. */
  get openAt(): number {
    return this.spread;
  }

  /** A page is turning. */
  get turning(): boolean {
    return this.turn !== null;
  }

  /** Every page has its picture, and the book can be drawn without a hitch. */
  get ready(): boolean {
    return this.inkReady;
  }

  /** One frame, the owl on line `line` of the reading (−1: not begun). */
  update(dt: number, line: number): void {
    if (this.disposed) return;
    this.paintNext(dt);
    if (this.turn === null) {
      const wanted = Math.min(spreadOfLine(this.book.pages.length, line), spreadCount(this.book.pages.length) - 1);
      if (this.spread < wanted) this.turn = 0;
      else return;
    }
    this.turn += dt / TURN_SECONDS;
    if (this.turn >= 1) {
      this.spread += 1;
      this.turn = null;
    }
    this.show();
  }

  dispose(): void {
    this.disposed = true;
    this.root.removeFromParent();
    this.artist.clear();
    for (const texture of this.textures) texture?.dispose();
    this.root.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      part.geometry.dispose();
      part.material.dispose();
    });
  }

  private paintNext(dt: number): void {
    if (this.warming) {
      this.warming = this.warm();
      return;
    }
    if (this.inkReady) return;
    // Its shaders are made side by side by the GPU: nothing is drawn with one until they are done.
    if (this.painted === 0 && !this.drawing && this.renderer.info.programs?.some((program) => !(program as unknown as { isReady(): boolean }).isReady())) return;
    if (this.painted >= this.textures.length) {
      // Last, the book itself, lit as the room is: made ready out of sight, so it can be taken up in one frame.
      if (!this.inked) {
        this.warmup.begin();
        this.warmup.addRoots([this.root], this.scene, this.camera());
        this.inked = true;
      } else if (this.warmup.step(WARM_BUDGET_MS)) this.inkReady = true;
      return;
    }
    const look = readerLookFromPlayer(gameStore.get());
    if (!this.drawn) {
      // The picture first, and its page when the GPU has finished it.
      this.paintIn -= dt;
      if (this.drawing || this.paintIn > 0) return;
      this.drawing = true;
      this.artist.prepare(this.book, this.painted, look).catch(() => undefined).then(() => {
        this.drawing = false;
        this.drawn = true;
      });
      return;
    }
    this.drawn = false;
    this.paintIn = PAINT_EVERY;
    this.textures[this.painted] = this.artist.paint({ book: this.book, faceIndex: this.painted, look, minFontPx: MIN_FONT_PX, numbered: false }).texture;
    this.painted += 1;
    this.show();
  }

  /** Hangs the faces on the paper: the two it is open at, and while a page turns, its two sides and what it uncovers. */
  private show(): void {
    const turning = this.turn !== null;
    const first = this.spread * 2;
    this.hang(this.left, first);
    this.hang(this.right, turning ? first + 3 : first + 1);
    this.front.visible = turning;
    this.back.visible = turning;
    if (this.turn === null) return;
    this.hang(this.front, first + 1);
    this.hang(this.back, first + 2);
    const position = this.front.geometry.getAttribute('position') as BufferAttribute;
    const height = READER_BLOCK_THICKNESS + 2 * LIFT;
    writeLeaf(this.turn, LEAF_GRID, { z: height }, { z: height }, position.array as Float32Array);
    position.needsUpdate = true;
    this.front.geometry.computeVertexNormals();
    this.back.geometry.computeVertexNormals();
  }

  private hang(mesh: Mesh<BufferGeometry, MeshToonMaterial>, face: number): void {
    mesh.material.map = this.textures[face] ?? this.blank;
  }
}
