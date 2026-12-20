import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry } from 'three';
import { PALETTE } from '../../../core/palette';
import { ART } from '../../../art/style/artPalette';
import { addOutline, decal, solid, toonMaterial } from '../../../art/style/materials';

/**
 * **The suite's big telly** (Jim, 20 Dec 2026: *"sit down and watch a large
 * TV"*): a wide screen standing on a low wooden bench, front on **+Z**, origin
 * on the floor at the middle of the bench.
 *
 * Large for *her*, which is the only scale that matters: she is 2.12 m tall
 * (`KID_HEIGHT`, chibi — the head is half of it), so the set is half again her
 * height across. It stands rather than hangs so it is something on the floor
 * with a solid under it, and so its top stays under the 2.2 m partition it
 * backs onto ({@link TV_TOP}) — a telly poking over a wall into the next room
 * is the kind of thing that reads as a mistake from the park's camera.
 *
 * The screen is its own plane a centimetre and a half proud of the bezel
 * (ART_DIRECTION, "two surfaces in the same plane will flicker"), drawn
 * unlit: it is a picture, and a picture lit by the room would go dark on the
 * side away from the lamp. `SuiteTv` hands it a show.
 */

/**
 * Bench: wide, a little deep, and **tall** — a telly cabinet. Her pets sit in
 * a row in front of it to watch (`SuiteTv`, Jim 20 Dec 2026: *"in view below
 * the screen"*), and they are big: a pet in her line stands over a metre to
 * its ear tips. On the 0.3 m bench the first cut had, a pet sat in front hid
 * the middle third of the picture. At this height, seen from the sofa, their
 * heads come up to the picture's bottom edge and only their ears go over it.
 */
const BENCH_WIDTH = 3.5;
const BENCH_HEIGHT = 0.72;
const BENCH_DEPTH = 0.7;

/** The set itself: a 16:9 picture in a slim plum bezel. */
export const TV_SCREEN_WIDTH = 2.9;
export const TV_SCREEN_HEIGHT = (TV_SCREEN_WIDTH * 9) / 16;
const BEZEL = 0.09;
const BEZEL_DEPTH = 0.14;
/** The set's foot: a slim plinth between bench and bezel. */
const PLINTH = 0.04;
/** The bezel stands this far forward of the bench's back edge. */
const BEZEL_BACK_GAP = 0.02;
/** The picture stands this far proud of the bezel's front. */
const SCREEN_PROUD = 0.015;
/** The ink hull round the bench and the bezel: it stands this far out of every face, the back included. */
export const TV_OUTLINE = 0.02;

const BEZEL_BOTTOM = BENCH_HEIGHT + PLINTH;
const BEZEL_HEIGHT = TV_SCREEN_HEIGHT + BEZEL * 2;

/** The top of the set, metres off the floor — under the suite's 2.2 m partitions. */
export const TV_TOP = BEZEL_BOTTOM + BEZEL_HEIGHT;
/** Half the bench's width and depth: the set's whole footprint. */
export const TV_HALF_X = BENCH_WIDTH / 2;
export const TV_HALF_Z = BENCH_DEPTH / 2;
/** The middle of the picture, in the set's own frame. */
export const TV_SCREEN_Y = BEZEL_BOTTOM + BEZEL_HEIGHT / 2;
export const TV_SCREEN_Z = -TV_HALF_Z + BEZEL_BACK_GAP + BEZEL_DEPTH + SCREEN_PROUD;

export interface BigTv {
  readonly root: Group;
  /** The picture. Its material's `map` is the show. */
  readonly screen: Mesh<PlaneGeometry, MeshBasicMaterial>;
  /** What it is solid as: the bench and the bezel, each a box as drawn. */
  readonly solids: readonly Mesh[];
  /** Lit mint while a show is on, a sleepy pink while it is off. */
  setOn(on: boolean): void;
}

export function createBigTv(): BigTv {
  const root = new Group();
  root.name = 'hotel.bigTv';

  // The bench, with two drawer fronts and their round pulls.
  const wood = toonMaterial(PALETTE.woodLight);
  const bench = solid(new Mesh(new BoxGeometry(BENCH_WIDTH, BENCH_HEIGHT, BENCH_DEPTH), wood));
  bench.position.y = BENCH_HEIGHT / 2;
  addOutline(bench, TV_OUTLINE);
  root.add(bench);
  const drawerWood = toonMaterial(PALETTE.wood);
  const pull = toonMaterial(PALETTE.markerLilac);
  for (const side of [-1, 1]) {
    const drawer = decal(new Mesh(new BoxGeometry(BENCH_WIDTH / 2 - 0.3, BENCH_HEIGHT - 0.12, 0.03), drawerWood));
    drawer.position.set(side * (BENCH_WIDTH / 4), BENCH_HEIGHT / 2, TV_HALF_Z + 0.015);
    root.add(drawer);
    const knob = decal(new Mesh(new SphereGeometry(0.045, 12, 8), pull));
    knob.position.set(side * (BENCH_WIDTH / 4), BENCH_HEIGHT / 2, TV_HALF_Z + 0.05);
    root.add(knob);
  }

  // The plinth and the bezel, towards the back of the bench.
  const plum = toonMaterial(ART.ink);
  const bezelZ = -TV_HALF_Z + BEZEL_BACK_GAP + BEZEL_DEPTH / 2;
  const plinth = decal(new Mesh(new BoxGeometry(1.2, PLINTH, BEZEL_DEPTH + 0.1), plum));
  plinth.position.set(0, BENCH_HEIGHT + PLINTH / 2, bezelZ);
  root.add(plinth);
  const bezel = solid(new Mesh(new BoxGeometry(TV_SCREEN_WIDTH + BEZEL * 2, BEZEL_HEIGHT, BEZEL_DEPTH), plum));
  bezel.position.set(0, TV_SCREEN_Y, bezelZ);
  addOutline(bezel, TV_OUTLINE);
  root.add(bezel);

  // The power light, bottom right of the bezel.
  const light = new MeshBasicMaterial({ color: PALETTE.markerPink });
  const lamp = decal(new Mesh(new SphereGeometry(0.035, 10, 8), light));
  lamp.position.set(TV_SCREEN_WIDTH / 2 - 0.05, BEZEL_BOTTOM + BEZEL / 2, bezelZ + BEZEL_DEPTH / 2 + 0.01);
  root.add(lamp);

  const screen = decal(
    new Mesh(new PlaneGeometry(TV_SCREEN_WIDTH, TV_SCREEN_HEIGHT), new MeshBasicMaterial({ color: OFF_SCREEN })),
  );
  screen.name = 'hotel.bigTv.screen';
  screen.position.set(0, TV_SCREEN_Y, TV_SCREEN_Z);
  root.add(screen);

  return {
    root,
    screen,
    solids: [bench, bezel],
    setOn(on: boolean): void {
      light.color.setHex(on ? PALETTE.markerMint : PALETTE.markerPink);
    },
  };
}

/** A switched-off screen: the bezel's plum, a shade lighter, so the glass still reads as glass. */
export const OFF_SCREEN = 0x5d4c66;
