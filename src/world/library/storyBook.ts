import { Group, Vector3, type Object3D } from 'three';
import type { Mover, Physics } from '../../physics/Physics';
import type { LibraryBook } from './books';
import type { LibraryOwl, OpenBookInHand } from './LibraryOwl';
import type { OwlBook } from './reader/owlBook';
import { closeAtLine } from './reader/owlBookPages';
import type { StoryTime } from './storyTime';

/**
 * **The open book in the owl's hands** while she reads at story time: fetched
 * and painted while the children gather (`reader/owlBook.ts`), in her hands
 * from the moment she lands on the chair to the moment she flies off again,
 * its pages turned as she comes to them.
 *
 * She holds it as a librarian does, its pages to the children, and looks down
 * at it over the top. `storyCamera.ts` asks this where the pages are and
 * whether to go and look at them; {@link close} is how far it has gone, which
 * moves her bubble with it.
 *
 * With no book to be had (a check without a screen, a first visit with no
 * network) she reads as she did before, the red book under her wing.
 */

/** Where the foot of its spine is, from her feet on the chair: up, and out in front of her. */
const UP = 0.12;
const OUT = 0.86;
/** How far it leans back towards her, radians. */
export const STORY_BOOK_LEAN = 0.42;
/** The open pages: across, and up the spine, metres (`readerAssets.ts`'s, boards and all). */
export const STORY_BOOK_WIDTH = 0.95;
export const STORY_BOOK_HEIGHT = 0.65;
/** Her bubble's tail, over the top of the pages, while the camera is close on them. */
const BUBBLE_OVER = 0.08;

/** What {@link StoryBook} fetches a book with — `LibraryBookOpener` is this shape. */
export interface OwlBookSource {
  owlBook?(book: LibraryBook): Promise<OwlBook>;
}

export class StoryBook implements OpenBookInHand {
  /** How close on the pages the camera is, 0 to 1 — `storyCamera.ts` writes it. */
  close = 0;
  readonly bubbleAt = new Vector3();
  /** The middle of the open pages, in the world. */
  readonly middle = new Vector3();
  /** The way the pages face: the owl's own facing, degrees. */
  readonly facing: number;
  /** Its place in her hands, room-local. */
  private readonly hands = new Group();
  private readonly owl: LibraryOwl;
  private readonly physics: Physics;
  private book: OwlBook | null = null;
  private solid: Mover | null = null;
  /** The book fetched for, so one story asks once. */
  private asked: LibraryBook | null = null;
  private line = -1;
  private pages = 0;

  constructor(roomRoot: Object3D, owl: LibraryOwl, physics: Physics) {
    this.owl = owl;
    this.physics = physics;
    const { x, y, z, facing } = owl.perch;
    this.facing = facing;
    const yaw = (facing * Math.PI) / 180;
    this.hands.name = 'library.storyBook';
    this.hands.rotation.order = 'YXZ';
    this.hands.rotation.set(-STORY_BOOK_LEAN, yaw, 0);
    this.hands.position.set(x + Math.sin(yaw) * OUT, y + UP, z + Math.cos(yaw) * OUT); // flat-ok: room-local, in the reading room's own flat space off the sphere
    this.hands.visible = false;
    roomRoot.add(this.hands);
    this.hands.updateWorldMatrix(true, false);
    this.hands.localToWorld(this.middle.set(0, STORY_BOOK_HEIGHT / 2, 0));
    this.bubbleAt.set(0, STORY_BOOK_HEIGHT + BUBBLE_OVER, 0).applyMatrix4(this.hands.matrix);
  }

  /** It is open in her hands. */
  get showing(): boolean {
    return this.hands.visible;
  }

  /** What is drawn, for the camera to leave out of what stands in its way. */
  get drawn(): Object3D {
    return this.hands;
  }

  /** The camera is wanted at the pages: she is reading one of those it looks at, and its picture is there. */
  get wantsLook(): boolean {
    return this.showing && closeAtLine(this.pages, this.line);
  }

  /** The book itself, for the checks. */
  get open(): OwlBook | null {
    return this.book;
  }

  update(dt: number, story: StoryTime, source: OwlBookSource | null): void {
    const telling = story.phase === 'gathering' || story.phase === 'reading';
    if (!telling) {
      this.putAway();
      return;
    }
    if (story.book && this.asked !== story.book && source?.owlBook) this.fetch(story.book, source.owlBook(story.book));
    const book = this.book;
    if (!book) return;
    this.line = story.phase === 'reading' ? this.owl.scriptLine : -1;
    book.update(dt, this.line);
    // Hung in her hands only then: until it is ready it is nowhere, and drawing it would cost a hitch.
    if (this.owl.perched && book.ready && !this.hands.visible) this.takeUp(book);
  }

  /** Out of her hands: the story is over, or she who was listening has gone. */
  putAway(): void {
    if (this.asked === null) return;
    this.asked = null;
    this.line = -1;
    this.close = 0;
    this.hands.visible = false;
    if (this.solid) this.physics.setMoverEnabled(this.solid, false);
    this.owl.holdOpenBook(null);
    this.book?.dispose();
    this.book = null;
  }

  private takeUp(book: OwlBook): void {
    this.hands.visible = true;
    this.owl.holdOpenBook(this);
    // Solid as drawn, open in her hands: made of the first one, and every book is the one size.
    if (this.solid) this.physics.setMoverEnabled(this.solid, true);
    else this.solid = this.physics.movingSolid(this.hands, 'box', "the owl's book", book.root.children[0]!);
  }

  private fetch(asked: LibraryBook, coming: Promise<OwlBook>): void {
    this.asked = asked;
    coming.then(
      (book) => {
        if (this.asked !== asked) {
          book.dispose();
          return;
        }
        this.book = book;
        this.pages = asked.pages.length;
        this.hands.add(book.root);
      },
      (error: unknown) => console.error("Land of Good Places: the owl's book did not come; she reads without it", error),
    );
  }
}
