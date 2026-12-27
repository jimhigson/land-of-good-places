import { Group } from 'three';
import { createDragonsBook, createStoryThing, STORY_THINGS } from '../../art/models/dragonsBook';
import { saveFlags } from '../../state/flags';
import type { SavedLongBook } from '../../state/save';
import { measureTop } from '../measuredTop';
import { LIBRARY_DRAGONS_BOOK, LIBRARY_STORY_THINGS } from './layout';
import { posedFootprint, type LibraryProps } from './props';

/**
 * **The long book the dragon guards, on its stand in the den** (Jim, 26 Dec
 * 2026), and what has come out of it: each chapter she reads to its end leaves
 * one small thing from the story round the nest, and it is there on every visit
 * after. All of it is solid as it is drawn.
 */
export class DragonsBook {
  /** The book itself: what the rainbow hugs. */
  readonly book: Group;
  private readonly props: LibraryProps;
  private readonly denRoot: Group;
  private readonly out = new Set<number>();
  private seen: SavedLongBook | null = null;

  constructor(denRoot: Group, props: LibraryProps) {
    this.denRoot = denRoot;
    this.props = props;
    const { stand, book } = createDragonsBook();
    this.book = book;
    const whole = new Group();
    whole.name = 'library.den.dragonsBook';
    whole.add(stand, book);
    const spot = LIBRARY_DRAGONS_BOOK;
    const { top, topHalf } = measureTop(whole);
    props.box("the dragon's long book", posedFootprint(whole, [], spot, spot.facing), top, topHalf);
    this.put(whole, spot);
    // Its post and its sloping desk are two solids: one hull would fill the air under the desk.
    props.drawn("the long book's stand", stand.children[0]!, 'hull');
    props.drawn("the dragon's long book", [stand.children[1]!, book], 'hull');
    this.gather();
  }

  /** Puts out the thing from every chapter she has finished and not yet found here. True if there was one. */
  gather(): boolean {
    const saved = saveFlags.longBook;
    if (saved === this.seen) return false;
    this.seen = saved;
    let fresh = false;
    for (const chapter of saved.done) {
      const spot = LIBRARY_STORY_THINGS[chapter];
      if (!spot || this.out.has(chapter)) continue;
      this.out.add(chapter);
      const thing = createStoryThing(chapter);
      this.put(thing, spot);
      this.props.drawn(`the story's ${STORY_THINGS[chapter]!}`, thing, 'hull');
      fresh = true;
    }
    return fresh;
  }

  private put(thing: Group, spot: { readonly x: number; readonly z: number; readonly facing: number }): void {
    thing.position.set(spot.x, 0, spot.z);
    thing.rotation.y = (spot.facing * Math.PI) / 180; // flat-ok: room-local yaw in the library's own flat space, off the sphere
    this.denRoot.add(thing);
    thing.updateWorldMatrix(true, true);
  }
}
