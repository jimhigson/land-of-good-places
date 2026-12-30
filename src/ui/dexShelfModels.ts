import { Box3, CylinderGeometry, Group, Mesh, SphereGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../core/palette';
import { ART } from '../art/style/artPalette';
import { addOutline, solid, toonMaterial } from '../art/style/materials';
import { AXOLOTL_PINK, createAxolotl } from '../art/models/axolotl';
import type { AssetHandle } from '../art/style/asset';
import { FLOWER_HEX, type FlowerColour, type Secret } from '../state';
import { modelReady, type ShopItem } from '../world/building/shops/catalogue';
import type { LibraryBook } from '../world/library/books';

/**
 * **What stands in each cubby of the Cute-o-dex shelf** — one answer per kind of
 * thing the book holds, and the only place that answers it.
 *
 * Anything sold in a shop stands there as **its own catalogue model**, the very
 * `ShopItem.model` the shop's shelf, her hands and the parade all build: the
 * teddy in the cubby is the teddy behind her. The things no shop sells get a
 * small model here, in the house toon style: a picked flower (in the hair it is
 * a bead too small to read), a book read to the end in its own cover colour, and
 * the library card the owl gave her. A secret is a deed, not a thing, so its
 * cubby holds its emoji instead (`CuteODex` draws that in the DOM).
 */
export type ShelfThing =
  | { readonly kind: 'item'; readonly item: ShopItem; /** Hers, for a hat she chose the colour of. */ readonly colour?: number | null }
  | { readonly kind: 'flower'; readonly colour: FlowerColour }
  | { readonly kind: 'book'; readonly book: LibraryBook }
  | { readonly kind: 'card'; readonly id: string }
  | { readonly kind: 'secret'; readonly secret: Secret };

/**
 * A fresh model for `thing`, `null` when the cubby holds no model (a secret),
 * or `'wait'` while a model's body is still loading (Keeb-Kerb's glb, see
 * `ShopItem.body`) — the load is started here, and the shelf asks again on a
 * later frame.
 */
export function shelfModel(thing: ShelfThing): AssetHandle | null | 'wait' {
  switch (thing.kind) {
    case 'item': {
      if (modelReady(thing.item)) return thing.item.model();
      thing.item.body?.load().catch(() => undefined);
      return 'wait';
    }
    case 'flower':
      return createShelfFlower(FLOWER_HEX[thing.colour]);
    case 'book':
      return createShelfBook(PALETTE[thing.book.cover]);
    case 'card':
      return createLibraryCardModel();
    case 'secret':
      // Most deeds have no model and stand as their emoji; a few have a picture of one.
      return thing.secret.model === 'axolotl' ? createShelfAxolotl() : null;
  }
}

/** True when this secret's cubby holds its emoji, not a model. */
export function secretIsEmoji(thing: ShelfThing): boolean {
  return thing.kind === 'secret' && thing.secret.model === undefined;
}

/** A picked flower stood up in its cubby: a stem, two leaves, six petals round a sunny middle. */
function createShelfFlower(colour: number): AssetHandle {
  const root = new Group();
  root.name = 'dex.flower';

  const stem = solid(new Mesh(new CylinderGeometry(0.035, 0.045, 0.56, 8), toonMaterial(PALETTE.leafDeep)));
  stem.position.y = 0.28;
  root.add(stem);
  addOutline(stem, 0.012);

  for (const side of [-1, 1]) {
    const leaf = solid(new Mesh(new SphereGeometry(0.1, 10, 5), toonMaterial(PALETTE.leafDeep)));
    leaf.scale.set(1, 0.32, 0.55);
    leaf.position.set(side * 0.1, 0.2 + (side > 0 ? 0.08 : 0), 0);
    leaf.rotation.z = side * 0.5;
    root.add(leaf);
    addOutline(leaf, 0.01);
  }

  // The bloom faces the viewer, tipped back a little so the cubby's camera
  // (level with the middle of the space) sees its face rather than its rim.
  const bloom = new Group();
  bloom.position.y = 0.6;
  bloom.rotation.x = -0.35;
  root.add(bloom);
  const petal = toonMaterial(colour);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2;
    const mesh = solid(new Mesh(new SphereGeometry(0.085, 10, 5), petal));
    mesh.scale.set(1, 1, 0.45);
    mesh.position.set(Math.cos(angle) * 0.1, Math.sin(angle) * 0.1, 0);
    bloom.add(mesh);
    addOutline(mesh, 0.01);
  }
  const middle = solid(new Mesh(new SphereGeometry(0.07, 10, 5), toonMaterial(PALETTE.flowerYellow)));
  middle.scale.set(1, 1, 0.6);
  middle.position.z = 0.03;
  bloom.add(middle);
  addOutline(middle, 0.01);

  return { root, height: 0.72 };
}

/** A hardback stood on its end, front cover to the viewer, in its own cover colour. */
function createShelfBook(colour: number): AssetHandle {
  const root = new Group();
  root.name = 'dex.book';
  const width = 0.46;
  const height = 0.62;
  const depth = 0.13;

  const cover = solid(new Mesh(new RoundedBoxGeometry(width, height, depth, 1, 0.03), toonMaterial(colour)));
  cover.position.y = height / 2;
  root.add(cover);
  addOutline(cover, 0.012);

  // The page block, peeking out of the three open edges.
  const pages = solid(
    new Mesh(new RoundedBoxGeometry(width - 0.03, height - 0.05, depth - 0.035, 1, 0.01), toonMaterial(ART.cream)),
  );
  pages.position.set(0.02, height / 2, 0);
  root.add(pages);

  // A cream title plate on the front cover.
  const plate = solid(
    new Mesh(new RoundedBoxGeometry(width * 0.62, height * 0.22, 0.012, 1, 0.008), toonMaterial(ART.cream)),
  );
  plate.position.set(0.02, height * 0.64, depth / 2 + 0.004);
  root.add(plate);

  return { root, height };
}

/** Her library card (#718), stood up like a little sign: cream, a stripe of the library's green, a photo square. */
function createLibraryCardModel(): AssetHandle {
  const root = new Group();
  root.name = 'dex.libraryCard';
  const width = 0.62;
  const height = 0.42;

  const card = solid(new Mesh(new RoundedBoxGeometry(width, height, 0.03, 1, 0.04), toonMaterial(ART.cream)));
  card.position.y = height / 2 + 0.06;
  card.rotation.x = -0.12;
  root.add(card);
  addOutline(card, 0.01);

  const stripe = solid(
    new Mesh(new RoundedBoxGeometry(width - 0.02, 0.09, 0.034, 1, 0.02), toonMaterial(PALETTE.leafDeep)),
  );
  stripe.position.set(0, height - 0.07, 0);
  card.add(stripe);
  stripe.position.y = height / 2 - 0.08;

  const photo = solid(new Mesh(new RoundedBoxGeometry(0.14, 0.16, 0.034, 1, 0.02), toonMaterial(PALETTE.markerSky)));
  photo.position.set(-width / 2 + 0.13, -0.04, 0);
  card.add(photo);

  for (let line = 0; line < 2; line += 1) {
    const bar = solid(
      new Mesh(new RoundedBoxGeometry(0.28, 0.035, 0.034, 1, 0.012), toonMaterial(PALETTE.markerPink)),
    );
    bar.position.set(0.08, -0.0 - line * 0.07, 0);
    card.add(bar);
  }

  const stand = solid(new Mesh(new RoundedBoxGeometry(0.3, 0.06, 0.16, 1, 0.02), toonMaterial(PALETTE.wood)));
  stand.position.y = 0.03;
  root.add(stand);
  addOutline(stand, 0.01);

  return { root, height: height + 0.06 };
}

/** The documentary's pink star, hovering in its space, gills fluttering. */
function createShelfAxolotl(): AssetHandle {
  const axolotl = createAxolotl(AXOLOTL_PINK);
  const box = new Box3().setFromObject(axolotl.root);
  return {
    root: axolotl.root,
    // flat-ok: the model's own height in the shelf's little scene, not a height in the park.
    height: box.max.y - box.min.y,
    update: (dt) => axolotl.swim(dt, 0.35),
    dispose: () => axolotl.dispose(),
  };
}
