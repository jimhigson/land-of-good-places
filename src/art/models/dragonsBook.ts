import { Group } from 'three';
import { modelBytes } from '../../core/modelFile';
import dragonsBookUrl from '../assets/dragonsBook.glb?url';
import { readGlbParts } from '../style/glb';
import { markShared } from '../style/materials';
import { DRAGONS_BOOK_STYLES } from './dragonsBookParts';
import { dressGlbPart } from './libraryAssets';

/**
 * **The long book on its stand in the dragon's den, and the small things from
 * its story**, one for each chapter she finishes (`art/sculta/dragons_book.sculta`,
 * `pnpm run sculpt:dragons-book`). Each stands on y 0 at its own origin, its
 * front to +Z.
 */
const parts = readGlbParts(modelBytes(dragonsBookUrl));
for (const part of parts.values()) markShared(part.geometry);

function piece(name: string): Group {
  const root = new Group();
  root.name = `dragonsBook.${name}`;
  for (const [node, style] of Object.entries(DRAGONS_BOOK_STYLES)) {
    if (!node.startsWith(`${name}_`)) continue;
    const part = parts.get(node);
    if (!part) throw new Error(`dragonsBook: '${node}' is not in dragonsBook.glb: run \`pnpm run sculpt:dragons-book\``);
    root.add(dressGlbPart(part, style));
  }
  if (root.children.length === 0) throw new Error(`dragonsBook: no part of dragonsBook.glb is called '${name}_…'`);
  return root;
}

/** What each chapter leaves in the den, in the book's order. */
export const STORY_THINGS = ['sign', 'roll', 'wool', 'lunch', 'beans', 'phone', 'bale', 'glider', 'plan', 'chips', 'ship'] as const;

export const createStoryThing = (chapter: number): Group => piece(STORY_THINGS[chapter]!);

/** The stand, and the book on it: apart, so the rainbow can hug the book alone. */
export function createDragonsBook(): { readonly stand: Group; readonly book: Group } {
  return { stand: piece('stand'), book: piece('book') };
}
