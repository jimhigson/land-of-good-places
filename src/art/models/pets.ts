import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Object3D,
  type Skeleton,
  type SkinnedMesh,
} from 'three';
import { PALETTE, Rng } from '../style/bridge';
import { ART } from '../style/artPalette';
import { visibleBounds, visiblePoints, visibleTop } from '../style/measure';
import { addOutline, addSmoothOutline, decal, disposeTree, inkTint, markShared, showMap, solid, toonMaterial } from '../style/materials';
import { sharedFacePatch } from '../style/sharedFace';
import { paintFace, type Expression, type FacePaintOptions } from '../style/faces';
import { applyWalk, blob, type CreatureHandle } from '../style/asset';
import { createPuffNotes, createSongScheduler, playPuffMelody } from '../effects/puffSong';
import { createRipika } from './ripika';
import type { KeebKerbExpression } from '../../minigames/keebKerb/figure';
import type { KeebKerbGlbFigure } from '../../minigames/keebKerb/glbFigure';
import { LazyPart } from '../../world/LazyPart';
import { chunkPart } from '../../world/lazyChunks';
import type { KeebKerbAsset } from '../../minigames/keebKerb/glbAsset';
import type * as FigureKit from '../../minigames/keebKerb/figureKit';

/**
 * The little pets in the sticker & pet shop's pen — and, once the parade exists
 * (build step 5), the ones that trot along behind you.
 *
 * They are deliberately blob-creatures rather than full rigs: two squashed
 * spheres, a pair of ears and a tail. At 0.5 m tall on a shop counter that is
 * all the detail the camera can resolve, and it keeps a pen of three pets down
 * to the draw calls of a single hero character.
 *
 * They implement {@link CreatureHandle} in full, so the parade can drive them
 * with the same code it drives RiPika with. There is no follow or AI logic in
 * here — assets never contain it (ART_DIRECTION.md §7).
 */
export type PetKind = 'bunny' | 'kitten' | 'mouse' | 'puff' | 'ripika' | 'keebKerb';

export const PET_KINDS: readonly PetKind[] = ['bunny', 'kitten', 'mouse', 'puff', 'ripika', 'keebKerb'];

/**
 * **The pets sized by the width cap** ({@link sizeKeebKerb}): as tall as every
 * pet unless that would make them wider than the widest companion not in this
 * list, and then exactly that wide, and shorter. Every other pet stands at
 * {@link PET_RENDER_HEIGHT} whatever its width, and the widest of them sets the
 * cap ({@link widestCompanion}). `check:assets` holds both rules on the built
 * pets, reading this list for which rule is whose.
 */
export const WIDTH_CAPPED_PETS: readonly PetKind[] = ['keebKerb'];

/**
 * The recipe-driven kinds. Three of the six are built elsewhere and are excluded
 * here rather than given a column in {@link RECIPES}:
 *
 * - the **singing puff** is a different body plan (one ball, no ears, no tail),
 *   and has its own builder further down this file;
 * - **RiPika** is a whole authored character with limbs, a tail and a
 *   colourway, and is built by `createRipika()` in `ripika.ts` — the same one
 *   function the toy shop, the parade, the fountain statue and the ferris
 *   wheel already call;
 * - **Keeb-Kerb** (#799) is the arcade game's hero, built from the Artist's
 *   own file by the game's own `createKeebKerbGlbFigure()`, so the pet and the
 *   hero are one character — see {@link createKeebKerbPet}.
 */
type RecipeKind = Exclude<PetKind, 'puff' | 'ripika' | 'keebKerb'>;

/**
 * Soft round ears — a bunny's tower up, a mouse's are dishes: one 0.09 m ball,
 * squashed by `scale`, raised `lift` over the top of the skull and leaned out
 * by `tilt` radians, all in {@link RECIPES}' colour `ear`.
 */
interface RoundEars {
  readonly shape: 'round';
  readonly scale: readonly [number, number, number];
  readonly lift: number;
  readonly tilt: number;
}

/**
 * A cat's ears: two pointed triangles in the fur colour, each with a pink
 * triangle (the recipe's `ear`) set into its front face. Jim, 20 Dec 2026:
 * *"Make the little kitten pet have triangular cat ears."* See {@link pointedEars}.
 *
 * Every length is in the head's own metres, before the sizer.
 */
interface PointedEars {
  readonly shape: 'pointed';
  /** Across the ear's base, and from base to tip — the base sits inside the skull. */
  readonly width: number;
  readonly height: number;
  /** Front to back: thin enough to read as a flat triangle, thick enough to have an edge. */
  readonly depth: number;
  /** Where on the skull it grows from: radians round from the very top, towards the side. */
  readonly around: number;
  /** How far it leans out, in radians from upright. Less than `around`, so it stands up more than the skull curves away. */
  readonly tilt: number;
  /** How deep the base is buried under the skull, so its outer corner never shows a gap. */
  readonly sink: number;
}

interface PetRecipe {
  readonly fur: number;
  readonly belly: number;
  /** The whole ear on a bunny or mouse; the pink inside of a kitten's. */
  readonly ear: number;
  readonly ears: RoundEars | PointedEars;
  readonly tail: 'puff' | 'long';
  readonly displayName: string;
}

const RECIPES: Readonly<Record<RecipeKind, PetRecipe>> = {
  bunny: {
    fur: PALETTE.blossomWhite,
    belly: ART.cream,
    ear: PALETTE.blossomPink,
    ears: { shape: 'round', scale: [0.42, 1.45, 0.5], lift: 0.22, tilt: 0.16 },
    tail: 'puff',
    displayName: 'Bunny',
  },
  kitten: {
    fur: ART.corgiTan,
    belly: ART.cream,
    ear: PALETTE.cheek,
    ears: { shape: 'pointed', width: 0.13, height: 0.17, depth: 0.06, around: 0.65, tilt: 0.35, sink: 0.045 },
    tail: 'long',
    displayName: 'Kitten',
  },
  mouse: {
    fur: PALETTE.markerLilac,
    belly: ART.cream,
    ear: PALETTE.blossomPink,
    ears: { shape: 'round', scale: [0.85, 0.85, 0.28], lift: 0.14, tilt: 0.42 },
    tail: 'long',
    displayName: 'Mouse',
  },
};

export interface PetHandle extends CreatureHandle {
  readonly kind: PetKind;
  readonly displayName: string;
}

/** The name the family sees today — theirs to rename later. */
export const PUFF_DISPLAY_NAME = 'Trilla';

/** One small blob pet. Origin at the paws, facing +Z. */
/**
 * Every pet is rendered at the same height, whatever its natural proportions.
 *
 * RiPika is the reference (see `ripika.ts`) — a bunny that came out a third of
 * his height read as a crumb on the grass next to him, and a parade of mixed
 * sizes looked like a mistake rather than a collection. The models keep their
 * own hand-tuned geometry; a sizer group between `root` and `body` does the
 * matching, because `root.scale` is reserved for squash-and-stretch by the
 * asset contract and `body.scale` is written every frame by `applyWalk`.
 */
export const PET_RENDER_HEIGHT = 1.46;

/**
 * Opens the sizer. Call before building the body; close it with
 * {@link sizeToStandard} once every last ear is on.
 */
function petSizer(root: Group, body: Group): Group {
  const sizer = new Group();
  sizer.name = 'petSizer';
  sizer.add(body);
  root.add(sizer);
  return sizer;
}

/**
 * Scales the sizer so the finished creature stands exactly
 * {@link PET_RENDER_HEIGHT} tall, with its lowest point on the floor —
 * **measured, never hand-written**.
 *
 * Twice now this has been half-fixed, so both mistakes are worth keeping:
 *
 * 1. It used to take a natural height as a literal argument, and every recipe
 *    pet passed the same `0.52`. That number was the top of the *skull*, so the
 *    ears — the whole point of a bunny — were left out of the sum and then
 *    multiplied by the sizer along with everything else. A bunny rendered
 *    **2.12 m** tall (as tall as the player), a mouse 1.80, a kitten 1.71, and
 *    only the earless puff was anywhere near 1.46. It also put every pet's name
 *    label, which the parade hangs above `height`, somewhere inside its head.
 * 2. The fix for that measured a `Box3` — and a `Box3` of a built model is the
 *    axis-aligned box of already axis-aligned boxes, so every rotation in the
 *    chain inflates it. Measuring off an inflated box scales the pet *down* too
 *    far: the kitten came out 34 mm short, the mouse 55, the puff 68.
 *
 * So it measures {@link visibleBounds}, which walks vertices rather than boxes
 * and expands an `InstancedMesh` through its `instanceMatrix` — and a pet's
 * ears *are* one instanced mesh of two mirrored copies, which is precisely how
 * mistake (1) stayed hidden. Add a taller ear, a hat or a horn and the pet is
 * still 1.46 m tall with nobody remembering to re-measure.
 *
 * Both halves of the asset contract are settled here, because both are one
 * transform. The scale comes from the full visible extent — `top - bottom`, not
 * `top` — and the sizer is then lifted by whatever the bottom was, so the pet's
 * lowest visible point lands on y = 0. The puff needs that: its foot blobs dip
 * 10 mm below the body origin, which the sizer's ~3× magnified into 28 mm of
 * pet sunk through the floor.
 *
 * It writes `sizer`, never `root` (reserved for the caller's squash-and-stretch)
 * and never `body` (rewritten every frame by {@link applyWalk}), which is the
 * whole reason the sizer group exists. Construction only; never per frame.
 */
function sizeToStandard(sizer: Group, body: Group): void {
  // Measured in `body`'s own space, so whatever the sizer currently holds — and
  // whatever a walk frame has left on `body` — divides straight back out.
  const { bottom, top } = visibleBounds(body);
  const extent = top - bottom;
  if (extent <= 1e-4) return;
  const scale = PET_RENDER_HEIGHT / extent;
  sizer.scale.setScalar(scale);
  sizer.position.y = -bottom * scale;
}

/**
 * The name RiPika answers to. One string, here, because she is now reachable
 * two ways — `createPet('ripika')` and the catalogue's `pet.ripika` — and two
 * hand-typed display names is exactly how the two drift apart.
 */
export const RIPIKA_DISPLAY_NAME = 'RiPika';

/** The name Keeb-Kerb answers to as a pet (#799), and in the shop and the Cute-o-dex. */
export const KEEB_KERB_DISPLAY_NAME = 'Keeb-Kerb';

export function createPet(kind: PetKind): PetHandle {
  if (kind === 'puff') {
    const puff = createPuffCreature({ variant: 'pet' });
    return { ...puff, kind: 'puff', displayName: PUFF_DISPLAY_NAME };
  }

  /**
   * **RiPika is a pet, and there is one RiPika.**
   *
   * She was always an ownable companion — the character creator's starting-pet
   * list is literally `[shopItem('pet.ripika'), …the pet shop's pets]`, and she
   * walks in the parade like any of them. What she was *not* was a
   * {@link PetKind}, so every system that asked "what pets are there?" got four
   * answers and quietly left out the one every player actually starts with.
   *
   * Delegating rather than re-describing her is the whole point: no second
   * body, no second colourway, no second set of proportions to keep in step.
   * The pet in the grass, the toy on the shop shelf, the statue in the fountain
   * and the passenger in the ferris wheel are all `createRipika()`.
   *
   * **She needs no {@link sizeToStandard}.** She is not exempt from it — she is
   * the reference the other four were normalised *to*, and already builds to
   * exactly {@link PET_RENDER_HEIGHT}. That is a fact about her geometry rather
   * than a promise, so `check:assets` asserts it for every kind in
   * {@link PET_KINDS} rather than leaving it to this comment.
   */
  if (kind === 'ripika') {
    const ripika = createRipika();
    return { ...ripika, kind: 'ripika', displayName: RIPIKA_DISPLAY_NAME };
  }

  if (kind === 'keebKerb') {
    return { ...createKeebKerbPet(), kind: 'keebKerb', displayName: KEEB_KERB_DISPLAY_NAME };
  }

  const recipe = RECIPES[kind];
  const root = new Group();
  root.name = `pet.${kind}`;
  const body = new Group();
  const sizer = petSizer(root, body);

  const furMat = toonMaterial(recipe.fur);

  const torso = blob(0.16, furMat, [1, 0.86, 1.02], 20);
  torso.position.y = 0.15;
  body.add(torso);
  addOutline(torso, 0.011);

  const tummy = decal(blob(0.1, toonMaterial(recipe.belly), [1, 0.86, 0.5], 12));
  tummy.position.set(0, 0.14, 0.115);
  body.add(tummy);

  const head = new Group();
  head.position.y = 0.3;
  body.add(head);

  const skullR = 0.155;
  const skull = blob(skullR, furMat, SKULL_SQUASH, 22);
  head.add(skull);
  addOutline(skull, 0.012);

  head.add(
    recipe.ears.shape === 'round'
      ? roundEars(recipe.ears, toonMaterial(recipe.ear))
      : pointedEars(recipe.ears, skullR, furMat, toonMaterial(recipe.ear), inkTint(recipe.fur)),
  );

  const tail =
    recipe.tail === 'puff'
      ? blob(0.062, toonMaterial(recipe.belly), [1, 0.9, 0.9], 12)
      : blob(0.038, furMat, [0.7, 0.7, 2.4], 12);
  tail.position.set(0, recipe.tail === 'puff' ? 0.14 : 0.17, -0.18);
  body.add(tail);

  // One shared 256² face across every pet of every kind — see `sharedFace.ts`.
  const face = sharedFacePatch('pet', {
    radius: skullR,
    size: 256,
    spreadX: 1.8,
    spreadY: 1.8,
    tilt: 0.06,
    eyeY: 0.47,
    eyeGap: 0.42,
    eyeW: 0.125,
    eyeH: 0.16,
    mouth: 'cat',
    mouthW: 0.06,
    mouthDrop: 0.19,
    blush: ART.blush,
    blushStyle: 'soft',
    blushR: 0.085,
  });
  head.add(face.mesh);

  const feet = solid(new Mesh(new SphereGeometry(0.055, 10, 8), furMat));
  feet.position.set(0, 0.045, 0.09);
  feet.scale.set(2.1, 0.7, 1.2);
  body.add(feet);

  // Ears and all, now that they are on.
  sizeToStandard(sizer, body);

  return {
    root,
    body,
    head,
    kind,
    displayName: recipe.displayName,
    limbs: null,
    height: PET_RENDER_HEIGHT,
    setExpression: (name: Expression) => face.setExpression(name),
    setWalkPhase: (phase: number, speed: number) => applyWalk(null, body, phase, speed, 0.85, 0.075),
  };
}

/** How the recipe pets' skull ball is squashed — read by the ears too, so they grow from the skull that is drawn. */
const SKULL_SQUASH: [number, number, number] = [1, 0.94, 0.96];

/** Both round ears in one instanced mesh: identical geometry, mirrored placement. */
function roundEars(ears: RoundEars, material: MeshToonMaterial): InstancedMesh {
  const mesh = new InstancedMesh(new SphereGeometry(0.09, 12, 9), material, 2);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const axis = new Vector3(0, 0, 1);
  const scale = new Vector3(ears.scale[0], ears.scale[1], ears.scale[2]);
  const position = new Vector3();
  [-1, 1].forEach((side, index) => {
    rotation.setFromAxisAngle(axis, -side * ears.tilt);
    position.set(side * 0.09, 0.1 + ears.lift, -0.01);
    matrix.compose(position, rotation, scale);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/**
 * **A kitten's two pointed ears, as one mesh**: each a flat-faced triangular
 * pyramid in the fur colour — a triangle in front, a triangle behind, the
 * apex leaning a little back so the front face tips up to the camera — with a
 * smaller pink triangle set a few millimetres *into* that front face.
 *
 * The pink is part of the same geometry, not a patch laid over it: the front
 * face is cut into a fur rim and a pink middle that meet edge to edge
 * (`src/art/models/CLAUDE.md` — one surface, nothing positioned to track
 * another), and two material groups colour them. The pink sits recessed
 * rather than coplanar with the rim, which is what an ear does, and leaves the
 * rim catching the light as an edge.
 *
 * **Grown from the skull that is drawn.** Each ear stands on the skull
 * ellipsoid ({@link SKULL_SQUASH} of `skullR`) at `around` radians from the
 * top, its base buried `sink` under the surface. A triangle's base is a
 * straight line and a skull is not, so too shallow a sink leaves the outer
 * corner hanging in the air beside the head: at these numbers every base
 * corner sits at most 0.90 of the way out to the skull's surface (measured,
 * 20 Dec 2026), so nothing shows under the ear from any side.
 *
 * Both ears are baked into one geometry rather than instanced, so they can
 * carry one ink outline between them (ART_DIRECTION.md §2 — ears are
 * silhouette parts) at three draw calls: fur, pink, outline. The right ear is
 * the left one *rotated*, never mirrored by a negative scale, so neither is
 * wound inside out. `sizeToStandard` measures the result like anything else.
 */
function pointedEars(
  ears: PointedEars,
  skullR: number,
  fur: MeshToonMaterial,
  pink: MeshToonMaterial,
  outline: number,
): Mesh {
  const { width: w, height: h, depth: d } = ears;
  // The ear in its own frame: base on y = 0, tip up +Y, front face towards +Z.
  const A = new Vector3(-w / 2, 0, d / 2);
  const B = new Vector3(w / 2, 0, d / 2);
  const backA = new Vector3(-w / 2, 0, -d / 2);
  const backB = new Vector3(w / 2, 0, -d / 2);
  const tip = new Vector3(0, h, -d / 4);

  // The pink: the front triangle shrunk about a point a third of the way up
  // its middle, so a fur rim runs up both sides and over the tip, and its
  // foot disappears into the head; then pressed back into the face.
  const frontNormal = new Vector3().subVectors(B, A).cross(new Vector3().subVectors(tip, A)).normalize();
  const centre = new Vector3(0, 0, d / 2).lerp(tip, 0.32);
  const inset = (corner: Vector3): Vector3 =>
    corner.clone().lerp(centre, 0.4).addScaledVector(frontNormal, -0.005);
  const a = inset(A);
  const b = inset(B);
  const t = inset(tip);

  // Outward-wound triangles. Fur first, pink after, so each is one group.
  const furTris: Vector3[][] = [
    [A, B, b], [A, b, a], // front rim, along the base
    [B, tip, t], [B, t, b], // front rim, outer edge
    [tip, A, a], [tip, a, t], // front rim, inner edge
    [backB, backA, tip], // back
    [backA, A, tip], // side
    [B, backB, tip], // side
    [A, backA, backB], [A, backB, B], // base, inside the skull
  ];
  const pinkTris: Vector3[][] = [[a, b, t]];

  // Where on the skull each ear stands: along `around` from the top, on the
  // squashed ball, `sink` below its surface.
  const [sx, sy] = SKULL_SQUASH;
  const out = Math.sin(ears.around);
  const up = Math.cos(ears.around);
  const surface = 1 / Math.hypot(out / (skullR * sx), up / (skullR * sy));
  const reach = surface - ears.sink;

  const placements = [-1, 1].map((side) =>
    new Matrix4().compose(
      new Vector3(side * out * reach, up * reach, -0.015),
      new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -side * ears.tilt),
      new Vector3(1, 1, 1),
    ),
  );

  const positions: number[] = [];
  const point = new Vector3();
  const write = (tris: Vector3[][]): number => {
    const start = positions.length / 3;
    for (const placement of placements) {
      for (const tri of tris) {
        for (const corner of tri) {
          point.copy(corner).applyMatrix4(placement);
          positions.push(point.x, point.y, point.z);
        }
      }
    }
    return positions.length / 3 - start;
  };
  const furCount = write(furTris);
  const pinkCount = write(pinkTris);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.addGroup(0, furCount, 0);
  geometry.addGroup(furCount, pinkCount, 1);
  // Non-indexed, so every face keeps its own flat normal: crisp folds, like felt.
  geometry.computeVertexNormals();

  const mesh = new Mesh(geometry, [fur, pink]);
  mesh.name = 'pet.ears.pointed';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  // Welded first: an apex is exactly what the plain hull tears apart.
  addSmoothOutline(mesh, 0.011, outline);
  return mesh;
}

// ------------------------------------------------------- the singing puff

/**
 * The singing puff: a jiggly pastel-pink ball with a curl on top, sold as a
 * pet (sticker & pet shop) and — sized down a touch — as a hat (hat shop,
 * see `hats.ts`). One builder, shared by both, per ART_DIRECTION.md §7's
 * "builder-made assets must be interchangeable" and the file-ownership note
 * to reuse the creature code rather than duplicate it.
 *
 * Two things this creature does that its bunny/kitten/mouse siblings don't:
 *
 * - **Jiggle.** A continuous soft squash-and-stretch idle, not just the
 *   walk-bob. The task brief for this asset says `root.scale` is "reserved
 *   exactly for" that jiggle — but the *actual* contract (this file's own
 *   header comment table plus `ParadeMember.updatePop`) reserves
 *   `root.scale` for **gameplay** squash-and-stretch: the parade already
 *   drives it, for the pop-in/pop-out when a toy joins or leaves the line.
 *   Writing the jiggle there too would fight that animation every frame (the
 *   pop would never finish playing out). So the jiggle is layered onto
 *   `body.scale` instead — the documented "bob and squash target" — and the
 *   walk-bob is reimplemented inline (rather than delegating to the shared
 *   `applyWalk()`) so the two compose instead of one stomping the other.
 * - **Sings.** Every so often it bursts into a soft 3–6 note melody while its
 *   mouth switches to a little "o" and musical notes float up from it. There
 *   is no live player-distance signal available here — an asset factory gets
 *   no scene or player reference (ART_DIRECTION.md §7) — so "sings more when
 *   the player is close" is approximated with the `near` flag: the pet form
 *   assumes it is always fairly close (it either trails right behind its
 *   owner in the parade, or is the one a child is currently standing at the
 *   shop pen to look at), the hat form assumes it is not, on top of which the
 *   hat's whole interval is not sped up — both effects the caller picks by
 *   passing `variant`, so it stays consistent even though it can't sense a
 *   literal metre count.
 */

export interface PuffOptions {
  readonly variant: 'pet' | 'hat';
  /** A second puff (or a third) staggers its jiggle/song phase from the rest. */
  readonly seed?: number;
}

const PUFF_FUR = PALETTE.blossomPink;
const PUFF_BELLY = PALETTE.stonePinkLight;
const PUFF_CURL = ART.heartPink;

/** The ball this whole creature is. Private: `hats.ts` used to import it and
 *  guess the ball's extent as `PUFF_BALL_RADIUS * 0.92` to work out where to
 *  sink the puff onto a head, which is how the hat ended up 30 mm off the
 *  crown. It measures the built body instead now, and needs neither of these. */
const PUFF_BALL_RADIUS = 0.2;
/** Where the ball's centre sits above the ground. */
const PUFF_CENTRE_Y = 0.225;

/** Only `sharedFacePatch` (which builds the curved shell) wants these — plain
 *  `paintFace` calls (the extra singing texture) don't take a shape at all. */
const PUFF_FACE_SHAPE = { spreadX: 1.9, spreadY: 1.9, tilt: 0.05 } as const;

const PUFF_FACE_PAINT: FacePaintOptions = {
  size: 256,
  eyeY: 0.46,
  eyeGap: 0.4,
  // Bigger than the other pets' shared face — a singing sweetheart earns it.
  eyeW: 0.14,
  eyeH: 0.185,
  mouth: 'cat',
  mouthW: 0.062,
  mouthDrop: 0.205,
  blush: ART.blush,
  blushStyle: 'soft',
  blushR: 0.09,
};

/** Painted once and shared by every puff, pet or hat — see `paintFace` budget
 *  note in ART_DIRECTION.md §7 (under 40 canvas textures game-wide). */
let puffSingingTexture: ReturnType<typeof paintFace> | null = null;

function puffSingingFace() {
  if (!puffSingingTexture) {
    puffSingingTexture = markShared(
      paintFace({
        ...PUFF_FACE_PAINT,
        eyeStyle: 'archHappy',
        mouth: 'oh',
        mouthW: PUFF_FACE_PAINT.mouthW! * 1.25,
      }),
    );
  }
  return puffSingingTexture;
}

/** The puff's ball is a sphere squashed by this; its face patch is squashed the same way, so it rides the surface. */
const PUFF_BALL_SQUASH = [1, 0.92, 1.04] as const;

let puffInstanceCount = 0;

/** Builds one puff. Shared by `createPet('puff')` and `createHat('puff')`. */
export function createPuffCreature(options: PuffOptions): CreatureHandle {
  const { variant } = options;
  // A stable-but-varied seed per instance: deterministic (never
  // `Math.random()`, per ART_DIRECTION.md §7) so a reload looks the same,
  // but different puffs don't all breathe and sing in lockstep.
  const seed = options.seed ?? 0x50ff1e + puffInstanceCount * 7919;
  puffInstanceCount += 1;
  const rng = new Rng(seed);

  const root = new Group();
  root.name = variant === 'pet' ? 'pet.puff' : 'hat.puff';
  const body = new Group();
  // As a pet it matches every other pet's height; as a hat it keeps the size
  // that sits correctly on a head.
  const sizer = variant === 'pet' ? petSizer(root, body) : null;
  if (!sizer) root.add(body);

  const head = new Group();
  body.add(head);

  const furMat = toonMaterial(PUFF_FUR);

  const ball = blob(PUFF_BALL_RADIUS, furMat, [...PUFF_BALL_SQUASH], 24);
  head.add(ball);
  addOutline(ball, 0.012);

  // The tummy patch: lighter pastel pink, protruding past the ball's own
  // surface (ART_DIRECTION.md §5 — a marking that sits flush reads as a
  // starburst intersection, not a patch).
  //
  // Low on the ball, under the mouth (books QA, Oct 2026): at y −0.15R it
  // covered the lower half of the face, so Trilla showed no eyes in most
  // moods — measured on the chapter books' pictures and in the park alike.
  const tummy = decal(
    blob(PUFF_BALL_RADIUS * 0.62 * 0.85, toonMaterial(PUFF_BELLY), [1, 0.85, 0.45], 14),
  );
  tummy.position.set(0, -PUFF_BALL_RADIUS * 0.46, PUFF_BALL_RADIUS * 0.76);
  head.add(tummy);

  // The one asymmetric feature every head needs (ART_DIRECTION.md §4): a
  // little curl of hair, off-centre and leaning, so the silhouette isn't a
  // perfect circle.
  const curl = blob(PUFF_BALL_RADIUS * 0.24, toonMaterial(PUFF_CURL), [0.65, 1.35, 0.65], 12);
  curl.position.set(PUFF_BALL_RADIUS * 0.22, PUFF_BALL_RADIUS * 0.98, -PUFF_BALL_RADIUS * 0.12);
  curl.rotation.z = -0.5;
  curl.rotation.x = 0.25;
  head.add(curl);
  addOutline(curl, 0.011);

  const face = sharedFacePatch('pet.puff', {
    radius: PUFF_BALL_RADIUS,
    ...PUFF_FACE_SHAPE,
    ...PUFF_FACE_PAINT,
  });
  // The patch is a sphere of the ball's radius; the ball is squashed by
  // PUFF_BALL_SQUASH, so its front is at 1.04R and an unsquashed patch sat
  // 5.6 mm inside it — the face was buried in the fur. Squashed the same way,
  // the patch rides the ball's own surface (one owner of the squash).
  face.mesh.scale.set(...PUFF_BALL_SQUASH);
  head.add(face.mesh);
  const faceMaterial = face.mesh.material as MeshToonMaterial;

  if (variant === 'pet') {
    const feet = solid(new Mesh(new SphereGeometry(0.06, 10, 8), furMat));
    feet.position.set(0, PUFF_CENTRE_Y - PUFF_BALL_RADIUS * 0.98, PUFF_BALL_RADIUS * 0.4);
    feet.scale.set(2.2, 0.65, 1.15);
    body.add(feet);
  }

  head.position.y = PUFF_CENTRE_Y;

  // Measured before the song notes join the head: a burst of floating notes is
  // not part of how tall the creature is.
  if (sizer) sizeToStandard(sizer, body);

  // Whatever the variant, this puff's origin is its own ground: the sizer has
  // put the pet's paws on y = 0, and the hat form is left standing on its own
  // paws for `hats.ts` to settle onto a crown (it owns `SIT`, and only it knows
  // how deep a hat sits). So the height reported here is measured from that
  // ground — `visibleTop`, not the old `PUFF_BALL_RADIUS * 0.92 + * 0.35`,
  // which was a guess at the ball's extent that forgot the 12 mm outline hull
  // and mis-stated the curl by 25 mm.
  const height = variant === 'pet' ? PET_RENDER_HEIGHT : visibleTop(body);

  // ------------------------------------------------------------- singing

  const notes = createPuffNotes(seed + 1);
  head.add(notes.root);
  const mouthLocalY = -PUFF_BALL_RADIUS * 0.1;
  const mouthLocalZ = PUFF_BALL_RADIUS * 0.95;

  const scheduler = createSongScheduler(rng, {
    min: 12,
    max: 22,
    // Hats don't get the speed-up at all (see class comment): a rarer song
    // full stop, not just a slower "near" one.
    nearSpeedup: variant === 'pet' ? 2.6 : 1,
  });
  const near = variant === 'pet';
  const melodyVolume = variant === 'pet' ? 1 : 0.8;

  let currentExpr: Expression = 'neutral';
  let singing = false;
  let singRemaining = 0;
  const breathePhase = rng.range(0, Math.PI * 2);

  // Re-implements the walk-bob from `applyWalk()` rather than calling it, so
  // it can be layered under the jiggle on `body.scale` every frame — see the
  // class comment on why this can't just call the shared helper twice.
  let walkPhase = 0;
  let walkSpeed = 0;

  return {
    root,
    body,
    head,
    limbs: null,
    height,

    setExpression(name: Expression) {
      currentExpr = name;
      if (!singing) {
        showMap(faceMaterial, face.expressions[name]);
      }
    },

    setWalkPhase(phase: number, speed: number) {
      walkPhase = phase;
      walkSpeed = speed;
    },

    update(dt: number, elapsed: number) {
      if (scheduler.update(dt, near) && !singing) {
        const song = playPuffMelody(rng, melodyVolume);
        singing = true;
        singRemaining = song.duration;
        showMap(faceMaterial, puffSingingFace());
        notes.burst(0, mouthLocalY, mouthLocalZ, song.noteCount);
      }

      if (singing) {
        singRemaining -= dt;
        if (singRemaining <= 0) {
          singing = false;
          showMap(faceMaterial, face.expressions[currentExpr]);
        }
      }
      notes.update(dt);

      // Walk-bob (from `applyWalk`, reimplemented — see class comment).
      const a = walkPhase * Math.PI * 2;
      const lift = Math.abs(Math.sin(a)) * 0.09 * walkSpeed;
      body.position.y = lift;
      const walkY = 1 - lift * 0.5;
      const walkXZ = 1 + lift * 0.28;

      // The jiggle: a gentle continuous breathing squash, a little livelier
      // while singing along to its own tune.
      const jiggleAmount = singing ? 0.055 : 0.03;
      const breathe = Math.sin(elapsed * 1.7 + breathePhase) * jiggleAmount;
      body.scale.set(walkXZ * (1 + breathe * 0.6), walkY * (1 - breathe), walkXZ * (1 + breathe * 0.6));
    },

    dispose() {
      notes.root.removeFromParent();
      notes.dispose();
      disposeTree(body);
    },
  };
}

// ------------------------------------------------------------ Keeb-Kerb

/** Builds one Keeb-Kerb pet figure from the Artist's file, once it has been read. */
export type KeebKerbPetFigures = () => KeebKerbGlbFigure;

/** What the pet takes from the Keeb-Kerb figure kit: the game's builder and the game's own tuning. */
type PetFigureKit = Pick<typeof FigureKit, 'createKeebKerbGlbFigure' | 'TUNING'>;

/**
 * **The Artist's Keeb-Kerb, as the pet's figure** (#799): the same file the
 * arcade game's hero is read from, in its low-detail cut (`keebKerbLow.glb`),
 * with the game's own ink and the game's own ragdoll ears. Jim's ruling: the
 * pet is the same character as the hero, so nothing here picks a colour, a
 * shape or a number of its own.
 *
 * The kit is an argument, not an import: in the browser it is the figure kit's
 * lazy chunk ({@link KEEB_KERB_PET_BODY}); in Node, the modules themselves
 * (`scripts/lib/keebKerbPetBody.mts`).
 */
export function keebKerbPetFigures(kit: PetFigureKit, asset: KeebKerbAsset): KeebKerbPetFigures {
  return () => kit.createKeebKerbGlbFigure(asset, { outlines: true, earPhysics: kit.TUNING });
}

/**
 * The Keeb-Kerb figure kit (`minigames/keebKerb/figureKit.ts`, #795): one lazy
 * chunk that the game and the pet both reach only through `import()`, so
 * neither drags the other in and nothing is shared by accident. A value import
 * here of `glbAsset.ts`, `glbFigure.ts` or `tuning.ts` would split them out of
 * the kit again; `check:boot-chunk`'s "lazy kits" clause fails if it does.
 */
const FIGURE_KIT = chunkPart<typeof FigureKit>('keeb-kerb, the figure kit (pet)', 'src/minigames/keebKerb/figureKit.ts', () => import('../../minigames/keebKerb/figureKit'));

/**
 * **Keeb-Kerb's body is a file** (#799): the Artist's `keebKerbLow.glb` and
 * the code that builds it, both lazy, so the boot never carries them.
 *
 * `createPet('keebKerb')` builds only once this has loaded, and throws, naming
 * this, if asked before. Everything that can build one waits for it rather
 * than drawing a stand-in, because a companion is measured once, as built (its
 * bed, its slide seat, its run radius), and a stand-in's numbers would outlive
 * it:
 *
 * - **Her own Keeb-Kerb.** The catalogue entry carries this as its `body`
 *   (`ShopItem.body`). The boot loads it with the game when the save owns one
 *   (`main.ts`), and the parade, the backpack and her arms each wait for it
 *   (`modelReady`) rather than build without it.
 * - **The wild one** in the arcade appears once it has loaded
 *   (`world/arcade/wildKeebKerb.ts`).
 * - **The hotel**, whose statues and beds are measured off every companion,
 *   loads it with its interior (`Hotel.furnish`, `world/interiors.ts`).
 * - **Node** has no image decoder, so a check reads the file without its face
 *   atlas and provides it (`scripts/lib/keebKerbPetBody.mts`).
 */
export const KEEB_KERB_PET_BODY = new LazyPart<KeebKerbPetFigures>("Keeb-Kerb's body", async () => {
  const kit = await FIGURE_KIT.load();
  return keebKerbPetFigures(kit, await kit.loadKeebKerbAsset('pet'));
});

/** The pet contract's faces, as the figure's own expressions. */
const KEEB_KERB_FACES: Readonly<Record<Expression, KeebKerbExpression>> = {
  neutral: 'calm',
  blink: 'calm',
  happy: 'happy',
  surprised: 'surprised',
  sad: 'shy',
  frown: 'cross',
};

/** Side to side, in `root`'s own frame: a pet faces +Z, so its width is its X extent. */
function visibleWidth(root: Object3D): number {
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  visiblePoints(root, (point) => {
    if (point.x < left) left = point.x;
    if (point.x > right) right = point.x;
  });
  return right > left ? right - left : 0;
}

/** {@link widestCompanion}'s answer, measured once a page. */
let widestCompanionWidth: number | null = null;

/**
 * **The widest any uncapped companion stands** (every kind not in
 * {@link WIDTH_CAPPED_PETS}), measured off each one as built — the puff,
 * today. Keeb-Kerb's size cap ({@link sizeKeebKerb}) reads it, so a wider
 * kitten tomorrow moves the cap with it rather than a number here.
 */
function widestCompanion(): number {
  if (widestCompanionWidth !== null) return widestCompanionWidth;
  let widest = 0;
  for (const kind of PET_KINDS) {
    if (WIDTH_CAPPED_PETS.includes(kind)) continue;
    const pet = createPet(kind);
    widest = Math.max(widest, visibleWidth(pet.root));
    pet.dispose?.();
  }
  widestCompanionWidth = widest;
  return widest;
}

/**
 * **Keeb-Kerb is as tall as every pet, unless that would make it wider than
 * every other companion: then it is as wide as the widest one, and shorter.**
 *
 * The Artist's Keeb-Kerb is a ball with its ears and arms out to the sides —
 * 1.46 m wide for 1.25 m tall in the file's own units, arms alone 1.36 m. At
 * {@link PET_RENDER_HEIGHT} that is 1.70 m across: wider than she is, and
 * asleep (a pet in bed is rolled onto its side, so its width is how high it
 * stands) up through its bed's canopy — measured so on the first Keeb-Kerb
 * pet at 1.61 m, whose outer ferris chair also put an ear through the glass
 * (`check:gondola-sightline`). Folding its ears cannot help this one, as it
 * did that one: the glb's ears fold from 1.49 m to 1.45 m in the file's
 * units, and the arms do not fold at all.
 *
 * So it is scaled to the widest other companion's width (the puff's), which
 * every bed, every gondola seat and every slide already fits: measured asleep
 * it is 0.83 × 1.23 (up) × 1.00 m against the puff's 1.28 × 1.23 × 1.53, so
 * the beds `petBedFit` sizes are unchanged. Every other pet is taller than it
 * is wide, so for them the height still decides. `check:assets` holds both
 * halves of the rule on the built pets: a capped pet is no wider than the
 * widest uncapped one, and if it is shorter than the standard it is exactly
 * that wide.
 *
 * Returns the height it stands, for {@link CreatureHandle.height}.
 */
function sizeKeebKerb(sizer: Group, body: Group): number {
  const { bottom, top } = visibleBounds(body);
  const scale = Math.min(PET_RENDER_HEIGHT / (top - bottom), widestCompanion() / visibleWidth(body));
  sizer.scale.setScalar(scale);
  sizer.position.y = -bottom * scale;
  return (top - bottom) * scale;
}

/**
 * Frees each skinned clone's skeletons. A skeleton keeps its bones in a
 * texture the renderer makes the first time it draws one, and the figure's
 * own `dispose` frees only what it made — so without this, every Keeb-Kerb
 * that left her line or her arms would leave a texture behind.
 */
function disposeSkeletons(root: Object3D): void {
  const skeletons = new Set<Skeleton>();
  root.traverse((object) => {
    const skinned = object as SkinnedMesh;
    if (skinned.isSkinnedMesh) skeletons.add(skinned.skeleton);
  });
  for (const skeleton of skeletons) skeleton.dispose();
}

/**
 * **Keeb-Kerb, the arcade game's hero, as a pet** (#799). Jim, 2 Dec 2026:
 * *"Keeb-Kerb should also be available as a pet"*, and then: the pet is the
 * same character as the game hero.
 *
 * **So the body is the Artist's**, `createKeebKerbGlbFigure()` on the file's
 * low-detail cut ({@link KEEB_KERB_PET_BODY}), with the game's ink and the
 * game's ragdoll ears: nothing in this function picks a colour, a shape or an
 * ear of its own. The keychain is a primitive toy of the character and stays
 * on `minigames/keebKerb/figure.ts`.
 *
 * What this adds is the pet contract ({@link CreatureHandle}) over the figure:
 *
 * - **`body`** is a group round the figure that `applyWalk` bobs and squashes,
 *   the same two-beat trot every recipe pet has.
 * - **`head`** is what the park turns and nods — the parade's look up at her
 *   and dip into a bowl (`rotation.x`), the hotel feast's chewing, the shop
 *   pen's look about (`rotation.y`). Keeb-Kerb *is* a head, so the figure has
 *   no separate one to hand over: `head` is a handle at the figure's middle
 *   whose rotation is read every pose — `x` as the figure's own `nod`, which
 *   tips the ball with its boots planted, and `y` as a turn of the whole
 *   figure on the spot.
 * - **The stride** goes to the figure as `walk`, its size as `stride` (the
 *   speed), so the boots step; stopped, it stands on both boots.
 * - **`update`'s `dt`** goes to the figure too, which is what swings the
 *   ragdoll ears and blinks the eyes; every other call poses without time
 *   passing.
 * - **The face** is the figure's: `blink` shut for a pet asleep in its bed,
 *   and the rest as the game's nearest expression.
 */
function createKeebKerbPet(): CreatureHandle {
  const figures = KEEB_KERB_PET_BODY.loaded;
  if (!figures) {
    throw new Error(
      "createPet('keebKerb'): Keeb-Kerb's body is a lazy file that has not loaded yet. " +
        'Wait for KEEB_KERB_PET_BODY (art/models/pets.ts) before building one; in Node, import scripts/lib/keebKerbPetBody.mts.',
    );
  }
  const root = new Group();
  root.name = 'pet.keebKerb';
  const body = new Group();
  const sizer = petSizer(root, body);

  // In the file's units; the sizer scales it.
  const figure = figures();
  /** Turns the figure on the spot, for {@link head}'s `rotation.y`. */
  const turn = new Group();
  turn.add(figure.root);
  body.add(turn);

  // The handle the park nods and turns. Placed at the figure's measured
  // middle below, so anything asking where the head is gets an honest answer.
  const head = new Group();
  head.name = 'pet.keebKerb.head';
  body.add(head);

  let time = 0;
  let walk = 0;
  let stride = 0;
  let expression: Expression = 'neutral';

  const pose = (dt: number): void => {
    turn.rotation.y = head.rotation.y;
    figure.pose({
      time,
      dt,
      walk,
      stride,
      onGround: true,
      nod: head.rotation.x,
      expression: KEEB_KERB_FACES[expression],
      blink: expression === 'blink' ? 1 : 0,
    });
  };

  // Built standing at rest — both boots down, no stride — and measured so.
  pose(0);
  const height = sizeKeebKerb(sizer, body);
  const { bottom, top } = visibleBounds(figure.root);
  head.position.y = (bottom + top) / 2;

  return {
    root,
    body,
    head,
    limbs: null,
    height,
    setExpression(name: Expression) {
      expression = name;
      pose(0);
    },
    setWalkPhase(phase: number, speed: number) {
      applyWalk(null, body, phase, speed, 0.85, 0.075);
      // The stride's size follows the speed, as every pet's swing does in
      // `applyWalk`: a pet slowing to a stop takes smaller and smaller steps
      // and stands on both boots, and a walk at no speed moves nothing.
      walk = phase;
      stride = speed;
      pose(0);
    },
    update(dt: number, elapsed: number) {
      time = elapsed;
      pose(dt);
    },
    dispose() {
      disposeSkeletons(figure.root);
      figure.dispose();
    },
  };
}
