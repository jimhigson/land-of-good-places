import { Box3, Color, Group, type BufferGeometry, Matrix4, Mesh, TorusGeometry, Vector3, type Material, type Object3D } from 'three';
import { smoothstep } from '../../core/mathUtils';
import { isChristmas } from '../../core/season';
import { ART } from '../style/artPalette';
import { coatMaterial } from '../style/coat';
import { addOutline, decal, markShared, solid, toonMaterial } from '../style/materials';
import {
  createBakedFace,
  facePaintToCome,
  flushedSkin,
  remapSphereFaceUv,
  type BakedFace,
  type Expression,
  type FacePaintControl,
  type FacePaintDesign,
  type FacePatch,
} from '../style/faces';
import { sharedFacePatch } from '../style/sharedFace';
import {
  applyWalk,
  blob,
  makeLimbs,
  stub,
  type CreatureHandle,
  type CreatureLimbs,
} from '../style/asset';
import { visibleTop } from '../style/measure';
import { buildHair, styleUnderHat, type HairPart, type HairStyle } from './hair';
import { buildBackpacks, IN_THE_MIDDLE, type BackpackKind, type BackpackPart, type Hung } from './backpacks';
import { buildShoes, type ShoeKind, type ShoePart } from './shoes';
import { kidAssetMesh } from './kidAsset';
import { FIRST_NUMBER } from '../../state/types';
import { createChairCloth, createShirt, footballColours, shirtTrim, type ChairCloth, type ShirtClothes } from './shirts';
import type { ToneSwatch } from './skinTones';
import { buildSkirt, hangSkirt } from './skirt';
import { lerp } from '../../core/mathUtils';
import { closeUp, HEAD_CLOSE, sphere } from '../../core/detail';
import { createSantaHat } from './santaHat';
import { createWheelchair, poseInWheelchair, wheelchairBackrestRearZ, type WheelchairHandle } from './wheelchair';

/**
 * The player kid — Eleri by default.
 *
 * This is the toon restyle of `src/entities/CharacterModel.ts`: toon material,
 * painted face patch instead of sphere eyes, coloured ink outlines, and a little
 * backpack so the "cute things peek out of your bag" feature has somewhere to
 * live.
 *
 * **Cartoon pass (26 July 2026).** The family asked for heads about double the
 * size. The head is authored at {@link HEAD} × the original: 1.5 linear, which
 * is 2.25× the area it covers on screen — that is what "double" looks like once
 * it is rendered. The body was *shortened* rather than left alone, so the kid
 * only grew from 1.86 m to 2.12 m and the head went from 45% of her height to
 * 59%. Shortening matters: a big head on a full-length body reads as a medical
 * problem, a big head on a stumpy body reads as a toy.
 *
 * Every colour is a constructor option so the character creator can drive it.
 */

/**
 * How much bigger the head is than the original authoring.
 *
 * Every number inside the `head` group is written as `x * HEAD`, so this is the
 * one knob. Face patches, hair, ears and the hat anchor all ride along, which is
 * the whole reason the face is painted onto a patch sized from `skullR`.
 *
 * **Exported, because hats have to ride it too.** `art/models/hats.ts` is
 * authored against the *original* 0.44 m skull, and it lives in another file
 * with no reference to this number — so when the cartoon pass took this from 1
 * to 1.5, hair and ears and the hat anchor grew and every hat in the shop did
 * not. They spent two days at two thirds of the head they sat on, which is the
 * "the hats are all much too small" the family reported. `hats.ts` now scales
 * itself by this, so the next head retune carries the hats with it.
 */
export const KID_HEAD_SCALE = 1.5;

/** Local shorthand for {@link KID_HEAD_SCALE}: every head number is `x * HEAD`. */
const HEAD = KID_HEAD_SCALE;

/**
 * Height of the head pivot above the feet, in metres.
 *
 * Exported because the player's animator nudges `head.position.y` for secondary
 * motion and has to know what to nudge it *around*. It used to hard-code 1.34.
 */
export const KID_HEAD_HEIGHT = 1.36;

/**
 * **Height of the shoulders above the origin** — the top of the torso, in metres.
 *
 * Measured off a built kid (`torso`'s own bounding box, 0.987), not derived from
 * the numbers that place it, per this repo's first commandment.
 *
 * Exported because the **cat bus's window sill is this line**. Jim, 7 August
 * 2026: *"the windows of the bus go all the way down to the floor of the bus […]
 * windows should only start about halfway up the sides"*. A bus's glazing starts
 * at its passengers' shoulders — that is what makes the panel below read as
 * bodywork and the band above read as a row of faces — so `catBus.ts` asks where
 * a child's shoulders are rather than picking a height that looks about right,
 * which is exactly what the old `BODY_BOTTOM_Y + 0.55` was.
 *
 * `check:bus-journey` re-measures it against the built children in the bus, so
 * this cannot quietly drift from the rig it describes.
 */
export const KID_SHOULDER_HEIGHT = 0.99;

/**
 * Her hands: round, this radius, metres, hung this far down each arm from its
 * shoulder pivot (the arm's own −Y). Exported for what is held in one — the
 * hotel telly's remote sits on her left fist (`SuiteTv`).
 */
export const KID_HAND_RADIUS = 0.135;
export const KID_HAND_DROP = 0.32;
/** Her shoulder pivots, in her body's frame: this far out to each side, and up. */
export const KID_ARM = { out: 0.38, up: 0.72 } as const;
/** Where what she carries hangs, down her right arm. */
export const KID_HOLD = [0, -0.42, 0.1] as const;

/**
 * **Height of the hip pivot above the feet, in metres** — and therefore the
 * height of a seat this rig can actually sit on.
 *
 * Measured off a built kid (`leg-pivot-l`/`leg-pivot-r`'s world position,
 * 0.3600), not derived from the numbers that place it, per this repo's first
 * commandment. `npm run measure:kid-landmarks` prints it back.
 *
 * **This rig has no knee** — see {@link TALLEST_CHILD_SEATED_HEIGHT} — so the
 * whole leg is this one segment swinging from this one point, and that makes
 * this number sharper than the equivalent on a human. Sat on a seat of height
 * `H`, her feet land at `H - KID_HIP_HEIGHT`. So **0.36 m is the one seat
 * height at which a child's feet reach the floor**: above it they dangle, and
 * they dangle by the whole excess, because there is no knee to take any of it
 * up. A 0.55 m bench leaves them 0.19 m short of a floor her leg cannot reach.
 *
 * Exported for the same reason {@link KID_SHOULDER_HEIGHT} is — something in
 * the park is built *on this line* and was otherwise guessing at it. There, the
 * cat bus's window sill; here, the castle's bench, throne and banqueting table
 * (`art/blend/castle_build.py`, which `ts_const`s this file). Those three were
 * first cut at adult proportions scaled down by eye — a 0.55 m bench seat and a
 * 1.05 m table top — against a chibi child whose hip is at 0.36 m and whose
 * hands only reach 1.04 m at full stretch. She could not sit on the bench and
 * could not reach the food on the table, and nothing said so, because no number
 * describing her *body* below the shoulders existed to check them against.
 *
 * `check:character-parity` re-measures it against the built kid, so this cannot
 * quietly drift from the rig it describes.
 */
export const KID_HIP_HEIGHT = 0.36;

/**
 * **How far a hand reaches above the floor at full stretch**, in metres.
 *
 * Measured: the arm pivot sits at 0.72 m and the hand hangs to 0.40 m, so the
 * arm is **0.32 m** long and a raised hand tops out at 1.04 m. Chibi
 * proportions again — more than half of a 2.12 m child is head, and the arms
 * are shorter than most of the things a room might ask her to reach.
 *
 * Here so that "can she reach it?" is a comparison rather than a judgement
 * call. The castle's banqueting table was built with its top at **1.05 m**,
 * one centimetre above this: the feast on it was not merely awkward, it was
 * unreachable, and it took a rendered lineup rather than any check to notice.
 *
 * `check:character-parity` re-measures it against the built kid.
 */
export const KID_REACH_HEIGHT = 1.04;

/** The default style's height to the top of the hair — see `kidHeight.ts`, its one owner. */
export { KID_HEIGHT } from './kidHeight';

/**
 * **Where a standing child's eyes are, above her feet, in metres.**
 *
 * Measured off a built kid — `kidEyeCentre(1)` taken into world space through
 * the `crown` group it is written in — not derived from the numbers that place
 * it, the same way {@link KID_SHOULDER_HEIGHT} and {@link KID_HIP_HEIGHT} are.
 * `pnpm run measure:kid-landmarks` prints it back, and
 * `check:character-parity` asserts it against the rig, so it cannot drift from
 * the child it describes.
 *
 * ## Why this had to exist
 *
 * The park had **no single definition of a standing eye height**, and needed
 * one the moment a camera wanted to sit where a person's eyes are (#491, Jim:
 * *"the camera should be at eye-height, not overlapping into the floor"*).
 *
 * What it had instead was a scatter of numbers that *sound* like this one and
 * are not, which is the more dangerous half — reusing any of them would have
 * looked reasonable and been wrong:
 *
 * - `faces.ts`'s `eyeY` (0.43 here, 0.44 on the ferris friends and the dodgems
 *   tree) is a **fraction of the face canvas**, not a height, and not even in
 *   metres.
 * - `spookyHouse/face.ts`'s `EYE_Y = 0.55` is a **model-local offset** for a
 *   monster's eye stalks, beside `EYE_X 0.95` and `EYE_Z 1.42`.
 * - `ferrisWheel/gondola.ts`'s `PASSENGER_EYE_Y = 1.1` is the one real
 *   relative: a *seated* passenger's eyes above the seat. It is the same
 *   underlying quantity hand-approximated — `KID_EYE_HEIGHT - KID_HIP_HEIGHT`
 *   is 1.156 — but it aims a passenger's gaze, so correcting it moves
 *   something a child can see and belongs in its own change, not this one.
 *
 * ## What it is NOT
 *
 * This is the **standing** eye height of the ordinary kid rig. A seated child's
 * eyes are this minus {@link KID_HIP_HEIGHT}; a taller child's are not this at
 * all (see {@link TALLEST_CHILD_HEIGHT}). It describes where eyes *are*, not
 * where a camera must sit — a camera that wants to avoid the floor needs this
 * plus whatever its own near plane demands, and that sum belongs to the camera.
 *
 * **That last distinction is not hypothetical: it has already collapsed once.**
 * `ferrisWheel/gondola.ts`'s `GONDOLA_EYE` is used *both* as the camera's mount
 * offset (`FerrisWheelRide.mountOn`) and as `playerLookPoint`, where a
 * passenger looks when it looks at you — one number doing "where the camera
 * sits" and "where a child's eyes are" at the same time, so neither can move
 * without dragging the other. It is also the worst-hidden copy of this
 * quantity: its `y` of 1.8 is `PLAYER_SEAT_Y` (0.8) *plus a seated child*, so
 * it embeds **1.0** where the rig measures `KID_EYE_HEIGHT - KID_HIP_HEIGHT` =
 * **1.1564** — a 156 mm error with no name on it, buried in a sum rather than
 * written as a constant anyone would think to check. #587 unpicks it.
 */
export const KID_EYE_HEIGHT = 1.5164;

/**
 * The height of the **tallest child the park can produce**, in metres — every
 * hair style crossed with every hat, measured with {@link visibleTop} on real
 * models.
 *
 * `KID_HEIGHT` is the *default* style and is nowhere near this: the measured
 * spread runs 2.087 (bob, short, bowl…) to 2.490 bare-headed (mohican's crest),
 * and a party hat takes it to **2.968** — 0.85 m more than `KID_HEIGHT`. Hats
 * dominate hair, and they count, because children wear them on rides:
 * `WornHat` and `NpcSystem.buildIndividualAvatar` both parent the hat model
 * into `hatAnchor` at its own natural scale.
 *
 * **Why this exists rather than being everybody's own guess:** anything sizing
 * a space a child has to fit through needs the worst case, not the typical one.
 * `train/clearance.ts` is the first caller — a bridge over the railway derived
 * from `KID_HEIGHT` would clear the average child and hit the tall ones.
 *
 * **It cannot go stale.** `test/procgen/invariants.ts`'s "the clearance over the
 * railway covers the train and everyone riding it" re-measures the full
 * hair × hat cross product from real models on every seed and fails if any
 * built child is taller than this. Add a taller hat and that goes red rather
 * than a bridge quietly getting too low.
 */
export const TALLEST_CHILD_HEIGHT = 2.97;

/**
 * The height of the **tallest child the park can build, seated** — the same
 * hair × hat cross product as {@link TALLEST_CHILD_HEIGHT}, but with the
 * game's own seated ride pose (`entities/ridePose.ts`'s `applyRidePose`,
 * posture `'seated'`) applied first, and measured with {@link visibleTop} on
 * the real posed model.
 *
 * **Why this is a separate constant rather than a fraction of the standing
 * one.** This rig has no knee: a seated leg swings from the hip and never
 * moves the hip itself, so bending it buys *nothing* measured from the
 * model's own origin — confirmed live, `visibleTop` unchanged to the
 * millimetre with the legs alone posed forward. The whole of the real
 * reduction comes from `applyRidePose`'s **forward body lean**
 * (`RIDE_POSE_BODY_PITCH`), which pivots the torso, head and arms about a
 * point near the feet and is the only joint in this rig that can lower a
 * head. That is a small, honest number — **0.054 m** at the tallest
 * combination — not the half-of-standing a real child's bent knees would
 * buy, and it is exactly why this exists as its own measured constant
 * instead of an assumed fraction: guessing "sitting halves you" here would
 * be **2.97 → 1.5ish**, a number nothing in the built park is anywhere near.
 *
 * This is why train riders sitting (2026-08-23, Jim, on GitHub issue #116 /
 * ARCHITECTURE-DECISIONS.md Decision 8's open question) buys the bridge
 * search real but modest headroom: the win is mostly that a seated child's
 * *feet* land on the floor rather than on the bench (`train/clearance.ts`),
 * not that her seated silhouette is dramatically shorter than her standing
 * one — this chibi rig's legs are a small fraction of her total height to
 * begin with.
 *
 * **It cannot go stale**, the same way {@link TALLEST_CHILD_HEIGHT} cannot:
 * `test/procgen/invariants.ts`'s train clearance invariant re-measures the
 * full hair × hat cross product, seated, on every seed and fails if any real
 * seated child is taller than this.
 */
export const TALLEST_CHILD_SEATED_HEIGHT = 2.92;

/**
 * **How much floor a child actually takes up**, in metres — the diameter of the
 * circle one child occupies, measured on real models across every hair style
 * and every hat.
 *
 * This is {@link TALLEST_CHILD_HEIGHT}'s missing other half, and its absence
 * cost us the cat bus. That bus was documented as *"sized by what it has to
 * hold, not by a number picked by eye"* and its height genuinely was — but its
 * **seat plan was not**, because there was nothing here to derive one from. So
 * `SEAT_PITCH` and `SEAT_WIDTH` were hand-picked at 1.0 m and 0.92 m against an
 * imagined child about 0.6 m across, and the result was a bus whose every
 * passenger stuck 0.10–0.24 m through the bodywork and overlapped the child
 * behind them by **0.52 m**. A derivation that names its source is still a guess
 * if the source does not exist.
 *
 * **A child is far wider than anyone assumes, and it is all head.** These are
 * chibi proportions — `KID_HEAD_SCALE` is 1.5 — so the torso is only 0.73 m
 * across while the skull and hair reach 1.53 m. Anyone sizing a seat, a doorway,
 * a queue spacing or a crowd separation from "about 0.6 m, a child's shoulders"
 * is out by a factor of two and a half, and will not find out until a child is
 * seen standing inside another child.
 *
 * Measured spread (max of x and z, real models):
 *
 * - bare-headed: 1.530 m every style but mohican, whose crest reaches 1.570
 * - hatted: 1.53 (flower) - 1.76 (cap), except the **sun hat at 2.354**
 *
 * **The sun hat is deliberately excluded**, and it is the one judgement call
 * here. It is a wide flat disc of a brim, half a metre wider than the next hat
 * in the list; sizing every seat in the park for it would make the cat bus 5.9 m
 * across and wider than it is tall. Two neighbouring brims touching reads as two
 * children in sun hats sitting together, which is what it is — no *body* is
 * inside another body. Anything that must contain the brim outright (the bus's
 * shell does) uses {@link WIDEST_CHILD_FOOTPRINT} instead.
 *
 * **It cannot go stale.** `test/procgen/invariants.ts`'s
 * `childrenFitTheSeatsTheySitIn` re-measures the hair x hat cross product from
 * real models on every seed and fails if a built child outgrows it.
 */
export const CHILD_FOOTPRINT = 1.8;

/**
 * The widest a child can *ever* be, sun hat included — for anything that has to
 * contain a child outright rather than space one out from their neighbour.
 *
 * See {@link CHILD_FOOTPRINT} for why there are two numbers rather than one.
 */
export const WIDEST_CHILD_FOOTPRINT = 2.36;

/**
 * How far the head is tipped back, in radians (≈ 10°).
 *
 * The game camera looks down at 38°. A head this big, sitting level, presents
 * the player with the top of a hairstyle; tipping it back brings the face — and
 * therefore the eyes, which are 80% of the cuteness — back into view. It also
 * reads as a chin-up, pleased-with-itself pose, which is no bad thing.
 */
const HEAD_TILT = 0.17;

/**
 * The skull's radius, and how a face *patch* worn on it is squashed to sit flat
 * against that curve.
 *
 * {@link FACE_SQUASH} is now only used on the crowd's patch path — see
 * `KidOptions.facePatch`. A baked face needs no such constant at all: it is
 * painted into the skull's own texture, so it inherits the skull's squash and
 * the crown's tilt by being the same surface. That is one of the two duplicated
 * numbers this change deletes, and duplicated numbers on this model have a
 * history (every hat sat at two thirds of its size for two days over one).
 */
export const SKULL_RADIUS = 0.44 * HEAD;

/** How far over the middle of the skull a hat's origin sits, in metres. */
export const HAT_ANCHOR_UP = 0.42 * HEAD;
const FACE_SQUASH: readonly [number, number, number] = [1, 0.95, 0.98];

/**
 * Where the painted face sits on the skull.
 *
 * Exported, and spread into {@link createFacePatch} rather than written inline,
 * because **something now has to know where the eyes are**: `check:hair` proves
 * every fringe stops above them, and the alternative was a second copy of these
 * numbers in a script, which is exactly the drift that put every hat at two
 * thirds of its size for two days.
 */
export const KID_FACE = {
  spreadX: 1.7,
  spreadY: 1.7,
  tilt: 0.03,
  eyeY: 0.43,
  eyeGap: 0.44,
  eyeW: 0.122,
  eyeH: 0.158,
  // Her smile. Here rather than beside the face's other paint options because
  // the face-paint designs are drawn round it (`scripts/build-face-paints.mts`).
  mouthW: 0.075,
  mouthDrop: 0.215,
} as const;

const flushedEar = /* @__PURE__ */ new Color();
let closeSkull: BufferGeometry | null = null;

/**
 * The asset's skull, carrying a finer one for when her head fills most of the
 * screen ({@link HEAD_CLOSE}): the same ball, with the face in the same place.
 * One for every child in the park, as the asset's own is.
 */
function skullWithClose(authored: BufferGeometry): BufferGeometry {
  if (closeSkull) return closeSkull;
  const close = sphere(SKULL_RADIUS, HEAD_CLOSE);
  remapSphereFaceUv(close, KID_FACE);
  closeSkull = markShared(closeUp(close, authored));
  return closeSkull;
}

/**
 * Height of {@link KidHandle.hatAnchor} inside the `crown` group, in metres.
 *
 * Exported because a hat is authored about that anchor while the eyes are
 * described about the skull's centre, so anything comparing the two — the
 * eye-clearance gate in `check:hat-fit` — needs the one offset between them
 * rather than its own copy of `0.42 * HEAD`.
 */
export const KID_HAT_ANCHOR_Y = 0.42 * HEAD;

/** How wide her bare skull is, in metres: what a hat made for anybody is sized by. */
const KID_SKULL_WIDTH = 2 * SKULL_RADIUS;

/** Where the Santa hat's band sits against {@link KidHandle.hatAnchor}, in metres: down over the hair, clear of the eyes. */
const SANTA_BAND_Y = -0.12 * HEAD;

/** A Santa hat as a kid wears it: add it to {@link KidHandle.hatAnchor} and it fits. */
export function createKidSantaHat(): Group {
  const hat = createSantaHat(KID_SKULL_WIDTH);
  hat.position.y = SANTA_BAND_Y;
  const onAnchor = new Group();
  onAnchor.name = 'santaHat.worn';
  onAnchor.add(hat);
  return onAnchor;
}

/**
 * **Where the top of an eye is**, at azimuth `azimuth` radians round the face
 * (0 is dead ahead, +x is the wearer's left as the camera sees it), measured in
 * the **`crown` group's frame** — the frame a worn hat lives in. `null` outside
 * the eyes' own arc.
 *
 * This exists so that nothing has to reconstruct it. `check:hair` had the only
 * copy, and it is written in the *hair shells'* frame — `hair.ts` hangs them
 * off a `drape` group carrying `rotation.x = headTilt` — so it rotates the
 * result by `HEAD_TILT` on the way out and, being about hair rather than about
 * the painted surface, leaves {@link FACE_SQUASH} out. Both are right there and
 * wrong anywhere else: reusing that formula for hats puts the eyes 106 mm too
 * high. One surface must have one description (ART-AGENT-NOTES §5); this is it,
 * and it is checked against the built patch's own vertices by `check:hat-fit`.
 *
 * An eye is an **ellipse**, so this is a function of azimuth rather than one
 * number: at its outer corner an eye has no height at all, and comparing a
 * brim's lowest point anywhere in the eye's azimuth range against the eye's
 * tallest point condemns every hat that correctly frames a face.
 */
export function kidEyeTopAt(azimuth: number): number | null {
  const band =
    Math.PI / 2 - KID_FACE.spreadY / 2 + KID_FACE.tilt + KID_FACE.eyeY * KID_FACE.spreadY;
  const centre = (KID_FACE.eyeGap / 2) * KID_FACE.spreadX;
  const halfW = (KID_FACE.eyeW / 2) * KID_FACE.spreadX;
  const halfH = (KID_FACE.eyeH / 2) * KID_FACE.spreadY;
  const offset = Math.abs(Math.abs(azimuth) - centre) / halfW;
  if (offset >= 1) return null;
  const theta = band - halfH * Math.sqrt(1 - offset * offset);
  return SKULL_RADIUS * Math.cos(theta) * FACE_SQUASH[1];
}

/**
 * **The centre of one painted eye**, in the `crown` group's frame — the same
 * frame {@link kidEyeTopAt} and `hatAnchor`/`glassesAnchor` live in. `side` is
 * -1 (the wearer's left, as she experiences it) or +1.
 *
 * Same sphere trigonometry as {@link kidEyeTopAt}, evaluated at the eye's own
 * azimuth (`offset = 0`) instead of at its outer corner: an eye's ellipse sits
 * at its vertical centre directly above its own horizontal centre, so this is
 * `kidEyeTopAt`'s formula with the `halfH` dip dropped, not a second
 * description of the eye. Both read the same `KID_FACE` numbers, so a future
 * retune of the face has one place to change, not two — exactly the drift
 * ART-AGENT-NOTES.md §2 warns about.
 *
 * Exists for {@link createKid}'s `glassesAnchor` and for `art/models/glasses.ts`,
 * which needs the eyes' own spacing to centre a lens on each one.
 */
export function kidEyeCentre(side: -1 | 1): Vector3 {
  return kidEyeOutline(side, 0, 0);
}

/**
 * **A point on the rim of one painted eye**, in the same `crown` frame as
 * {@link kidEyeCentre}: `t` radians round the eye's ellipse (0 is its outer
 * corner on the right-hand eye, π/2 its top), and `scale` how far out from the
 * eye's centre to its rim (1 the rim itself, 0 the centre).
 *
 * The ellipse `faces.ts` paints, in azimuth and polar angle on the skull, from
 * the one set of `KID_FACE` numbers, so anything that has to cover an eye (a
 * lens: `check:glasses-fit`) is measured against the eye that is painted.
 * {@link kidEyeTopAt} takes the eye for half this size, and hats are fitted to it.
 */
export function kidEyeOutline(side: -1 | 1, t: number, scale = 1): Vector3 {
  const band =
    Math.PI / 2 - KID_FACE.spreadY / 2 + KID_FACE.tilt + KID_FACE.eyeY * KID_FACE.spreadY;
  const centre = side * (KID_FACE.eyeGap / 2) * KID_FACE.spreadX;
  // `eyeW` and `eyeH` are half the eye already (`faces.ts`).
  const halfW = KID_FACE.eyeW * KID_FACE.spreadX;
  const halfH = KID_FACE.eyeH * KID_FACE.spreadY;
  const azimuth = centre + side * halfW * scale * Math.cos(t);
  const theta = band - halfH * scale * Math.sin(t);
  const phi = Math.PI / 2 + azimuth;
  return new Vector3(
    -SKULL_RADIUS * Math.cos(phi) * Math.sin(theta) * FACE_SQUASH[0],
    SKULL_RADIUS * Math.cos(theta) * FACE_SQUASH[1],
    SKULL_RADIUS * Math.sin(phi) * Math.sin(theta) * FACE_SQUASH[2],
  );
}

/**
 * **The middle of her painted mouth**, in the frame of her `head` (the crown's
 * tilt is in it), from the same {@link KID_FACE} numbers it is painted by.
 */
export function kidMouthCentre(): Vector3 {
  const theta = Math.PI / 2 - KID_FACE.spreadY / 2 + KID_FACE.tilt + (KID_FACE.eyeY + KID_FACE.mouthDrop) * KID_FACE.spreadY;
  return new Vector3(0, SKULL_RADIUS * Math.cos(theta) * FACE_SQUASH[1], SKULL_RADIUS * Math.sin(theta) * FACE_SQUASH[2]).applyAxisAngle(new Vector3(1, 0, 0), -HEAD_TILT);
}

/**
 * **How far above the horizon a level head is already looking**, in radians.
 *
 * The kid does not look straight ahead when her head joint is at zero: the
 * skull is tipped back by {@link HEAD_TILT}, and the painted eyes sit a little
 * above the skull's equator ({@link KID_FACE}), so her gaze leaves the face
 * already climbing. Both terms are read from the numbers that put them there
 * rather than restated, so retuning either moves this with it.
 *
 * Exported because aiming her face at something now needs it. The whole gaze
 * is linear in the two joints above the eyes and nothing else:
 *
 * ```
 * gaze elevation = KID_REST_GAZE_PITCH − body.rotation.x − head.rotation.x
 * ```
 *
 * — verified against a really-built kid's own glasses anchor, to 4 decimal
 * places at six different joint combinations, by `check:climb-wave`. That is
 * what lets `Player.ts` solve for the head angle that points her at the camera
 * instead of guessing a pitch that looks about right from one screenshot.
 */
export const KID_REST_GAZE_PITCH =
  HEAD_TILT + Math.asin(kidEyeCentre(-1).add(kidEyeCentre(1)).multiplyScalar(0.5).normalize().y);

export { KID_SKIN_TONES, type ToneSwatch } from './skinTones';

/**
 * The character creator's eye-colour swatches.
 *
 * `Brown`, `Green`, `Blue` and `Violet` (the existing default) are also the
 * four the NPC crowd bakes as instanced face variants (`kidCrowd.ts`'s
 * `EYE_VARIANTS`); `Hazel` and `Grey` only ever paint the player's own,
 * un-instanced face, so they cost nothing beyond this list.
 */
export const KID_EYE_COLOURS: readonly ToneSwatch[] = [
  { colour: ART.kidEyeBrown, label: 'Brown' },
  { colour: 0xa87a4a, label: 'Hazel' },
  { colour: ART.kidEyeGreen, label: 'Green' },
  { colour: ART.kidEyeBlue, label: 'Blue' },
  { colour: 0x8a93a0, label: 'Grey' },
  { colour: ART.kidEye, label: 'Violet' },
] as const;

/**
 * The name of every mesh the kid's **body and head** are built from.
 *
 * One table, used three ways, which is the whole point of it existing:
 *
 * 1. `createKid` names each mesh from it as it builds;
 * 2. `scripts/export-kid-glb.mts` walks it to decide what goes in the asset,
 *    and a glTF node has to be *named* or it comes back from a round trip as
 *    `mesh_1`, `mesh_2` (ART-AGENT-NOTES.md §8);
 * 3. the parity harness pairs authored part against procedural part by it.
 *
 * Hair, backpacks, hats and shoes are **not** here: they are separate rigs
 * (`hair.ts`, `backpacks.ts`, `hats.ts`, `shoes.ts`) that mount on anchors and
 * are chosen per child, and they keep their current procedural build.
 *
 * The `.l` / `.r` suffix is the character's own left and right — the sign used
 * for `side` in the loops below, so `.l` is `side === -1`, i.e. −X.
 */
export const KID_BODY_PARTS = [
  'torso',
  'collar',
  'hem',
  'arm-upper-l',
  'arm-upper-r',
  'hand-l',
  'hand-r',
  'leg-upper-l',
  'leg-upper-r',
  'foot-l',
  'foot-r',
  'skull',
  'ear-l',
  'ear-r',
] as const;

export type KidBodyPart = (typeof KID_BODY_PARTS)[number];

/** `'l'` for the character's left (−X), `'r'` for her right. */
function sideTag(side: -1 | 1): 'l' | 'r' {
  return side < 0 ? 'l' : 'r';
}

/** {@link ShirtClothes}, for one child: the number is {@link FIRST_NUMBER} unless told. */
export type KidClothes = Omit<ShirtClothes, 'number'> & { readonly number?: number };

const PLAIN_CLOTHES: KidClothes = { shirt: 'plain', name: '', skirt: null };

export interface KidOptions {
  /**
   * `false` for the player herself, wherever she is drawn: her hat is the one
   * she chose. Left out, a kid is somebody else, and in December everybody else
   * wears a Santa hat (Jim, 25 Dec 2026: *"the NPCs should all be wearing santa
   * hats"*), so any crowd built from this has them without asking.
   */
  seasonalHat?: false;
  skin?: number;
  hair?: number;
  outfit?: number;
  /**
   * The arms' own colour, for a two-tone shirt — a red body with white arms,
   * say. Defaults to {@link outfit}, which is what keeps every existing
   * single-colour swatch (`ui/CharacterCreation.ts`'s `OUTFIT_SWATCHES`)
   * rendering exactly as it did before this option existed: arms simply match
   * the body unless a caller asks for something else.
   *
   * Only the arms read this — the torso, collar and hem stay {@link outfit}
   * and its darker derivative, same as always. See {@link KidHandle.setOutfitColour}.
   */
  outfitArms?: number;
  /**
   * What is printed on her shirt, and her skirt (`shirts.ts`, `skirt.ts`). A
   * plain shirt and no skirt unless told. A football shirt has its own colours,
   * whatever {@link outfit} says.
   */
  clothes?: KidClothes;
  /** Build a skirt whether she wears one or not, and keep the hem: the crowd's prototype has both. */
  everyBottom?: true;
  shoe?: number;
  /** Which pair is worn. `plain` by default — today's shoe, unchanged. See `art/models/shoes.ts`. */
  shoeKind?: ShoeKind;
  /**
   * Which pairs are *built*, if more than the one worn.
   *
   * The twin of {@link hairStyles}/`backpackKinds`, and only the NPC crowd
   * wants it, for the same reason: its prototype has to carry every pair a
   * background child can wear at once (`CROWD_SHOE_KINDS`). Everybody else
   * builds one.
   */
  shoeKinds?: readonly ShoeKind[];
  /** Which style is worn. `bunches` by default. See `art/models/hair.ts`. */
  hairStyle?: HairStyle;
  /**
   * Which styles are *built*, if more than the one worn.
   *
   * Only the NPC crowd wants this: it reads one prototype kid and instances
   * every mesh it finds, so its prototype has to carry every style the crowd
   * can wear at once (`CROWD_HAIR_STYLES`). Everybody else builds one.
   */
  hairStyles?: readonly HairStyle[];
  backpack?: boolean;
  backpackColour?: number;
  /** Which shape is worn on her back. `satchel` by default. See `backpacks.ts`. */
  backpackKind?: BackpackKind;
  /**
   * Which backpack shapes are *built*, if more than the one worn.
   *
   * The twin of {@link hairStyles}, and only the NPC crowd wants it, for the
   * same reason: its prototype has to carry every shape a background child can
   * wear at once (`CROWD_BACKPACK_KINDS`). Everybody else builds one.
   */
  backpackKinds?: readonly BackpackKind[];
  /** Iris colour. Defaults to `ART.kidEye` — every kid but Ethan wears it. */
  eyeColour?: number;
  /**
   * Build the face as a separate patch mesh instead of baking it into the
   * skull's texture.
   *
   * **Only the NPC crowd wants this**, and it is not a preference — it is what
   * makes an instanced crowd possible. `entities/npc/kidCrowd.ts` gives every
   * child their skin tone as an `instanceColor` multiply against a flat white
   * material, and finds the face by the mesh literally named `facePatch` to
   * give it its twelve (expression × eye-colour) material variants. Bake the
   * face into the skull and that skin multiply lands on the eyes too — a deep
   * skin tone would drive the plum ink to near-black, and there is no black in
   * this game — and the twelve variants would have to be crossed with skin tone
   * as well, which is the combinatorial blow-up the crowd exists to avoid.
   *
   * See `createBakedFace`'s header for the general rule: bake when the texture
   * can carry the head's colour, keep the patch when something else has to.
   */
  facePatch?: boolean;
  /**
   * Where the body and head's shape comes from.
   *
   * - `'authored'` (the default) — `art/assets/kid.glb`, via
   *   `models/kidAsset.ts`. Geometry and UVs authored together in one file.
   * - `'procedural'` — the primitives the asset was generated from, still here
   *   and still built by the same code.
   *
   * **The procedural path is kept for one reason and it is not nostalgia.** A
   * parity claim has to be checked against the *previous* rendering, not
   * against the constants of the change being made; comparing new code with
   * new code is a tautology, and this project has filed a false "verified" that
   * way twice (ART-AGENT-NOTES.md §6). `check:character-parity` builds one of
   * each in a single process and measures the difference. Nothing in the game
   * passes this — it is for the harness.
   */
  geometry?: 'authored' | 'procedural';
  /**
   * **She uses a wheelchair** (Jim, 19 Dec 2026). Builds one under her `root`
   * and sits her in it, her bag hung on its back — see {@link KidHandle.wheelchair}
   * and `art/models/wheelchair.ts`. Off by default.
   */
  wheelchair?: boolean;
}

/**
 * **Her wheelchair, and whether she is sat in it.** `KidHandle.wheelchair`, on
 * a kid built with `KidOptions.wheelchair`.
 */
export interface KidWheelchair {
  readonly chair: WheelchairHandle;
  /**
   * True while she is sat in it: the chair drawn, and her bag — with
   * everything that hangs off it (the peeking pets' mouth, the keyring, a jet
   * pack) — on the chair's back. False while she is somewhere else (a ride's
   * seat, a bench, up a tree): the chair folded away and the bag back on her
   * back, where the pets who ride with her can climb into it.
   */
  readonly out: boolean;
  setOut(out: boolean): void;
  /**
   * How far behind her the bag of `kind` hangs while she is sat in the chair:
   * the chair's `bagMount` z that puts that bag's front against the backrest.
   * Asked by the crowd, whose children each wear their own bag on one
   * shared prototype (`entities/npc/kidCrowd.ts`).
   */
  bagOffset(kind: BackpackKind): number;
}

export interface KidHandle extends CreatureHandle {
  /** The Santa hat's meshes, in season ({@link KidOptions.seasonalHat}); empty otherwise. For the crowd, which leaves them out of its shadows. */
  readonly seasonalHatParts: readonly Mesh[];
  /** The kid always has all four limbs, so callers need no null check. */
  readonly limbs: CreatureLimbs;
  /** Where a hat sits. Parent hat meshes here. */
  readonly hatAnchor: Group;
  /**
   * Height of {@link hatAnchor} above the feet, in metres — the crown of the
   * (bare) head. A worn hat's own `height` (`art/models/hats.ts`, measured
   * from that same anchor point to its tip) adds on top of this, which is
   * what lets a name label clear whatever is currently worn instead of
   * sitting at a fixed height tuned only for bare hair.
   */
  readonly hatAnchorHeight: number;
  /**
   * Where a single hair accessory sits — a picked flower, say.
   *
   * Offset from `hatAnchor` (the crown centre) rather than sharing it, so a
   * hat and a hair flower can be worn at the same time instead of one
   * replacing the other.
   */
  readonly hairAnchor: Group;
  /** Where a carried toy sits. */
  readonly holdAnchor: Group;
  /**
   * Where a peeking creature's head pops out of the bag.
   *
   * Moves with the shape worn — a creature-head bag opens above its ears, a
   * sewn one at its rim — so a caller that keeps this group (the parade does)
   * always has the mouth of the bag actually on the child's back.
   */
  readonly backpackAnchor: Group;
  /**
   * Where a jet pack straps on — the middle of her back.
   *
   * A separate anchor from {@link backpackAnchor}, which is the *mouth* of the
   * bag (higher, and wherever the worn shape happens to open). See
   * `art/models/jetpack.ts`.
   */
  readonly jetpackAnchor: Group;
  /**
   * Where glasses sit — the bridge of the nose, at the painted eyes' own
   * height. A separate anchor from {@link hatAnchor} (the crown) and
   * {@link hairAnchor} (a clip, up and to one side), so a sun hat and
   * sunglasses can be worn together without either fighting the other for a
   * mount point: a hat's brim already has to clear the eye line by contract
   * (`hats.ts`'s `browLine`, gated against {@link kidEyeTopAt}), and this
   * anchor sits exactly at that line, so nothing legitimately worn on the
   * head competes with it. See `art/models/glasses.ts`.
   */
  readonly glassesAnchor: Group;
  /**
   * Every backpack mesh built, each tagged with the kinds that show it.
   *
   * The twin of {@link hairParts}, and exposed for the same caller: the NPC
   * crowd maps prototype meshes onto shapes without knowing what a strap is.
   */
  readonly backpackParts: readonly BackpackPart[];
  /**
   * Where a worn keychain hangs — low on the bag's side, clear of
   * {@link backpackAnchor} (the bag's *mouth*, used by a peeking creature's
   * head) so the two never overlap. See `entities/WornKeychain.ts`.
   */
  readonly keychainAnchor: Group;
  /**
   * Every hair mesh built, each tagged with the styles that show it.
   *
   * Exposed as typed objects rather than found by name, so the NPC crowd can
   * map prototype meshes onto styles without knowing what a "bunch" is — see
   * `entities/npc/kidCrowd.ts`.
   */
  readonly hairParts: readonly HairPart[];
  /**
   * Whether the **worn hairstyle**, not any hat, decides a hat cannot show —
   * Mohican, today (`art/models/hair.ts`'s `HairPart.hideUnderHat`; its own
   * `HairRig.hidesHat` is what this mirrors). Read by whoever is about to
   * attach or show a hat mesh — `entities/WornHat.ts` in the running park,
   * `ui/characterCreationPreview.ts` in the creator — **before** doing so:
   * the hat is what disappears, never the hair. Jim's words, 31 July 2026:
   * "just allow any hair other than rooster with a hat, and disable the hat,
   * not the hair in this case."
   */
  readonly hairHidesHat: boolean;
  /**
   * Every shoe mesh built beyond the bare foot blob, each tagged with the
   * kinds that show it — the twin of {@link backpackParts}/{@link hairParts},
   * for the same caller: the NPC crowd maps prototype meshes onto pairs
   * without knowing what a toe cap is. The plain pair has no parts of its
   * own here — it *is* the bare, painted foot blob, which is not a "part" any
   * kind can hide, so it is not in this list.
   */
  readonly shoeParts: readonly ShoePart[];
  setSkinColour(colour: number): void;
  /**
   * Paints a face-paint design over the face, or washes it off.
   *
   * On a baked face this repaints the skull's own canvases in place; the design
   * lands on the eyes and cheeks this character actually has, rather than on
   * the default layout a separate overlay decal had to assume.
   */
  setFacePaint(design: FacePaintDesign | null): void;
  /** Her face and ears red, from the chin up to `up` of the way, as strongly as `strength`: 0 and she is as she was. */
  flush(up: number, strength: number): void;
  setHairColour(colour: number): void;
  /**
   * Recolours the outfit. `armsColour` defaults to `colour` — a plain,
   * single-tone repaint, exactly what every existing caller does — so it is
   * only ever passed when the arms should read as a different colour from the
   * body, the way {@link KidOptions.outfitArms} works at construction time.
   */
  setOutfitColour(colour: number, armsColour?: number): void;
  /** Her name has changed: so has her football shirt's back. */
  setShirtName(name: string): void;
  setShoeColour(colour: number): void;
  /**
   * Switches which built style is shown. Only styles passed as
   * `KidOptions.hairStyles` exist to switch to; anything else hides all hair.
   */
  setHairStyle(style: HairStyle): void;
  /**
   * Switches which built backpack shape is shown. Only shapes passed as
   * `KidOptions.backpackKinds` exist to switch to; anything else leaves her
   * wearing nothing but the straps.
   */
  setBackpackKind(kind: BackpackKind): void;
  /**
   * Switches which built pair is shown, and repaints the foot blob for it
   * (see `art/models/shoes.ts`'s `FOOT_COLOUR` — a sandal bares the foot in
   * skin tone regardless of the chosen shoe colour, everything else keeps the
   * chosen colour). Only pairs passed as `KidOptions.shoeKinds` exist to
   * switch to.
   */
  setShoeKind(kind: ShoeKind): void;
  /**
   * Tells the model a hat's attachment just changed, so `height` re-measures
   * — a hat mesh added to `hatAnchor` (which sits inside `root`) can change
   * what `visibleTop` finds. Called by `entities/WornHat.ts` and by the
   * creator's preview, right after they attach or remove a hat mesh.
   *
   * Despite the name, this **no longer decides whether any hair tucks away**
   * — see {@link hairHidesHat}, which the caller has to check *before*
   * deciding whether to attach a hat mesh at all. `worn` is kept only
   * because callers already know it at the call site and a bare
   * "remeasure()" reads oddly out of context; the remeasure itself happens
   * either way.
   */
  setHatWorn(worn: boolean): void;
  /**
   * Tells the model a jet pack is on, so her bag gets out of its way — you
   * cannot strap two things to one back. See `BackpackRig.setHidden`.
   * Called by `entities/WornJetpack.ts`.
   */
  setJetpackWorn(worn: boolean): void;
  /**
   * Advances the simulated ponytail, if this kid is wearing one. `dt` is the
   * game's already-time-scaled delta. Safe (and free) to call on any kid.
   */
  update(dt: number): void;
  /**
   * Hangs the simulated ponytail straight down from wherever its anchor is
   * **now**, with no catch-up swing. Safe (and free) to call on any kid.
   *
   * Call this after moving or re-parenting a kid that has already been built:
   * the tail is simulated in world space, so a model constructed at the origin
   * and then added to something rotated (the character creator's turntable) or
   * placed somewhere else has a tail that is, as far as the simulation knows,
   * simply in the wrong place — and it will visibly whip across to catch up.
   * `update()` recovers from that on its own only past
   * `PonytailChain`'s teleport threshold, which a metre-scale move does not
   * reach.
   */
  resetHair(): void;
  /** Her wheelchair, if she was built with one (`KidOptions.wheelchair`); `null` otherwise. */
  readonly wheelchair: KidWheelchair | null;
}

/** Makes one part of her: the authored one unless {@link createKid} says otherwise. */
type PartMaker = (name: KidBodyPart, material: Material, shadow: <T extends Mesh>(mesh: T) => T, make: () => Mesh) => Mesh;
const authoredPart: PartMaker = (name, material, shadow) => shadow(kidAssetMesh(name, material));

/**
 * One arm, sleeve and hand, hung on its shoulder `pivot`: hers, and that of
 * everybody whose arms are like hers (a shopkeeper's, `keeper.ts`).
 */
export function hangArm(pivot: Object3D, side: -1 | 1, sleeve: Material, skin: Material, part: PartMaker = authoredPart): void {
  // The one part that wears the sleeves' colour — see `KidOptions.outfitArms`.
  // Everything else the jumper touches (torso, collar, hem) stays on the body colour.
  const upper = part(`arm-upper-${sideTag(side)}`, sleeve, solid, () => {
    const mesh = stub(0.105, 0.16, sleeve);
    mesh.position.y = -0.14;
    return mesh;
  });
  pivot.add(upper);

  // The hands are named for the same reason as the backpack: the arc these
  // swing through is the other thing long hair must not be caught in.
  // Side-suffixed since the asset needs every node uniquely named —
  // `check:hair` sweeps both, so it looks them up through `KID_BODY_PARTS`
  // rather than by a bare `'hand'` that used to match two meshes at once.
  const hand = part(`hand-${sideTag(side)}`, skin, solid, () => {
    const mesh = blob(KID_HAND_RADIUS, skin, [1, 1, 1]);
    mesh.position.y = -KID_HAND_DROP;
    return mesh;
  });
  pivot.add(hand);
  addOutline(hand, 0.012);
}

const reachFor = /* @__PURE__ */ new Vector3();
/** Turns `arm` on its shoulder until its hand is as near `to` as it goes, `on` 0..1 of the way there. Where the hand is then, into `hand`, both in the space the arm hangs in. */
export function reachWith(arm: Object3D, to: Readonly<Vector3>, on: number, hand?: Vector3): void {
  reachFor.copy(to).sub(arm.position).normalize();
  const turn = arm.rotation;
  turn.set(lerp(turn.x, Math.atan2(-reachFor.z, -reachFor.y), on), 0, lerp(turn.z, Math.asin(reachFor.x), on));
  hand?.set(0, -KID_HAND_DROP * arm.scale.y, 0).applyEuler(turn).add(arm.position);
}

/** How a bag hangs off her own drawing; and off a football shirt, clear of the number. */
const OFF_A_DRAWING: Hung = { drop: 0.18, aside: 0 };
const OFF_A_NUMBER: Readonly<Record<BackpackKind, Hung>> = {
  satchel: { drop: 0.25, aside: 0 },
  bubble: { drop: 0.25, aside: 0 },
  heart: { drop: 0.25, aside: 0 },
  // Too tall to go under it.
  ripikaHead: { drop: 0.25, aside: 0.2 },
  trillaHead: { drop: 0.25, aside: 0.2 },
};
/** …and on the back of her chair, which has the number on it instead: this far to one side. */
const CHAIR_BAG_ASIDE = 0.18;

export function createKid(options: KidOptions = {}): KidHandle {
  const {
    skin = ART.kidSkin,
    hair = ART.kidHair,
    clothes = PLAIN_CLOTHES,
    shoe = ART.kidShoe,
    shoeKind = 'plain',
    hairStyle: wantedStyle = 'bunches',
    backpack = true,
    backpackColour = ART.kidBackpack,
    backpackKind = 'satchel',
    eyeColour = ART.kidEye,
  } = options;
  // A football shirt's colours are its own. Sleeves default to the body colour.
  const football = footballColours(clothes);
  const outfit = football?.body ?? options.outfit ?? ART.kidOutfit;
  const outfitArms = football?.sleeves ?? options.outfitArms ?? outfit;

  // In December, on everybody but the player.
  const inSantaHat = options.seasonalHat !== false && isChristmas();
  const hairStyle = inSantaHat ? styleUnderHat(wantedStyle) : wantedStyle;

  const authored = options.geometry !== 'procedural';

  const root = new Group();
  root.name = 'kid';
  const body = new Group();
  // Named for the same reason the meshes below are: the exported asset is a
  // node hierarchy, and `applyWalk` finds nothing by name but a glTF round trip
  // renames anything anonymous. See {@link KID_BODY_PARTS}.
  body.name = 'body';
  root.add(body);

  const skinMat = toonMaterial(skin);
  // Her ears go red with her face, and her hands do not.
  const earMat = options.facePatch ? skinMat : toonMaterial(skin);
  // A child nobody chose clothes for (a race rider, a shopkeeper) has a material like
  // any other, so she can be drawn in one with the rest of her (`world/staticBatch.ts`).
  const shirt = options.clothes ? createShirt(outfit, { number: FIRST_NUMBER, ...clothes }) : null;
  const outfitMat = shirt?.material ?? toonMaterial(outfit);
  // One she has drawn on has her drawing on every part of it.
  const drawn = shirt?.rest;
  const outfitDarkMat = drawn?.hem ?? toonMaterial(shirtTrim(outfit));
  // A separate material from `outfitMat` even when the two colours are equal —
  // the ordinary case — rather than reusing one material for both: the arms
  // need their own colour to be independently settable later
  // (`setOutfitColour`'s `armsColour`), and sharing a material would tie them
  // to the torso's colour again the moment anyone recoloured it.
  const outfitArmsMat = drawn?.sleeves ?? [toonMaterial(outfitArms)];
  for (const sleeve of drawn?.sleeves ?? []) sleeve.color.setHex(outfitArms);
  const hairMat = coatMaterial(hair);
  const hairDarkMat = coatMaterial(new Color(hair).multiplyScalar(0.86).getHex());
  const shoeMat = toonMaterial(shoe);
  const bagMat = toonMaterial(backpackColour);
  const bagDarkMat = toonMaterial(new Color(backpackColour).multiplyScalar(0.82).getHex());
  const bobbleMat = toonMaterial(ART.kidBobble);

  const limbs = makeLimbs();

  /**
   * One body or head part — from the authored asset, or built from primitives.
   *
   * The asset (`art/assets/kid.glb`, read by `models/kidAsset.ts`) owns each
   * part's **shape, UVs and where that shape sits in its own parent**. The rig
   * around them — `body`, `head`, `crown`, the limb pivots and the four anchors
   * — stays here, driven by `KID_HEAD_HEIGHT`, `SKULL_RADIUS` and
   * `KID_HEAD_SCALE`, because hats, hair and three check scripts import those
   * and a copy in the asset would be a second description of them.
   *
   * `make` is the *procedural* shape, and it is the code the asset was
   * generated from — kept alive, and reachable with `geometry: 'procedural'`,
   * because a parity claim has to compare against the previous rendering rather
   * than against the new code. That mistake has been made twice on this
   * project; see ART-AGENT-NOTES.md §6. `check:character-parity` builds both in
   * one process and compares them vertex for vertex.
   */
  const part = (
    name: KidBodyPart,
    material: Material,
    shadow: <T extends Mesh>(mesh: T) => T,
    make: () => Mesh,
  ): Mesh => {
    const mesh = authored ? kidAssetMesh(name, material) : make();
    mesh.name = name;
    // Applied here rather than left to `blob`/`stub`, so the authored path and
    // the procedural one cannot disagree about whether a part casts a shadow.
    return shadow(mesh);
  };

  // --- torso -------------------------------------------------------------------
  // Short and wide. Under a head this big the torso is a dumpling, not a trunk:
  // 0.80 m tall where it used to be 0.88, and the top 0.27 m of it disappears up
  // inside the skull, which is exactly what hides the neck.
  //
  // Named so the character creator's preview can measure the jumper and frame
  // the body on it when the child changes their clothes colour — see
  // `ui/characterCreationPreview.ts`. The limb pivots alone stop at the
  // shoulders, which leaves the collar and most of the jumper out of shot.
  const torso = part('torso', outfitMat, solid, () => {
    const mesh = stub(0.325, 0.15, outfitMat);
    mesh.position.y = 0.6;
    mesh.scale.set(1.06, 1, 0.92);
    return mesh;
  });
  body.add(torso);
  addOutline(torso, 0.02);

  // The rim round the top of her shirt, just where it goes in under her chin.
  // Modelled in Sculta (`art/sculta/shirt_rim.sculta`), so the asset has the only one.
  const collarMat = drawn?.collar ?? (football ? toonMaterial(football.collar) : outfitDarkMat);
  const collar = part('collar', collarMat, solid, () => kidAssetMesh('collar', collarMat));
  body.add(collar);

  // Skirt hem — a flared ring that stops the torso reading as a plain pill.
  const hem = part('hem', outfitDarkMat, solid, () => {
    const mesh = new Mesh(new TorusGeometry(0.3, 0.075, 6, 16), outfitDarkMat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = 0.4;
    mesh.scale.set(1.06, 1.06, 0.7);
    return mesh;
  });
  // A skirt is worn in its place, the shirt tucked in.
  if (clothes.skirt === null || options.everyBottom) body.add(hem);
  const skirt = clothes.skirt !== null || options.everyBottom ? buildSkirt(body, toonMaterial(clothes.skirt ?? outfit)) : null;
  if (skirt?.parent) hangSkirt(skirt.parent, limbs.leftLeg, limbs.rightLeg);

  // --- arms ---------------------------------------------------------------------
  for (const side of [-1, 1] as const) {
    const pivot = side < 0 ? limbs.leftArm : limbs.rightArm;
    pivot.name = `arm-pivot-${sideTag(side)}`;
    // Shoulders set wide and low so the arms swing clear of the skull, and wider
    // than the skirt hem (0.32) so the hands are not swallowed by it — with a
    // torso this short, an arm tucked inside the silhouette simply disappears.
    pivot.position.set(side * KID_ARM.out, KID_ARM.up, 0);
    body.add(pivot);

    hangArm(pivot, side, outfitArmsMat[side < 0 ? 0 : outfitArmsMat.length - 1]!, skinMat, part);
  }
  for (const part of drawn ? [collar, hem, ...limbs.leftArm.children, ...limbs.rightArm.children] : []) {
    if (!(part instanceof Mesh)) continue;
    part.updateMatrix();
    const at = new Matrix4();
    if (part.parent !== body) at.setPosition(part.parent!.position);
    drawn!.hang(part.material, at.multiply(part.matrix));
  }

  const holdAnchor = new Group();
  holdAnchor.name = 'holdAnchor';
  holdAnchor.position.set(...KID_HOLD);
  limbs.rightArm.add(holdAnchor);

  // --- legs ---------------------------------------------------------------------
  for (const side of [-1, 1] as const) {
    const pivot = side < 0 ? limbs.leftLeg : limbs.rightLeg;
    pivot.name = `leg-pivot-${sideTag(side)}`;
    pivot.position.set(side * 0.155, 0.36, 0);
    body.add(pivot);

    const leg = part(`leg-upper-${sideTag(side)}`, skinMat, solid, () => {
      const mesh = stub(0.12, 0.1, skinMat);
      mesh.position.y = -0.1;
      return mesh;
    });
    pivot.add(leg);

    // Big round shoes. Oversized feet read as "toy" from the iso camera — and
    // they carry even more weight now, because they are most of the body.
    const foot = part(`foot-${sideTag(side)}`, shoeMat, solid, () => {
      const mesh = blob(0.175, shoeMat, [1, 0.78, 1.28]);
      mesh.position.set(0, -0.22, 0.045);
      return mesh;
    });
    pivot.add(foot);
    addOutline(foot, 0.014);
  }

  // The plain pair *is* the foot blob just built above, painted `shoeMat` —
  // `art/models/shoes.ts`'s own doc comment is explicit that this file dresses
  // that blob rather than replacing it, unlike `buildBackpacks` below, which
  // fully owns what it draws. One call, not one per leg: `buildShoes` takes
  // both pivots at once and mirrors internally, the same shape `buildHair`
  // and `buildBackpacks` already use for a part that is naturally a pair.
  const shoeRig = buildShoes({
    legs: [limbs.leftLeg, limbs.rightLeg],
    footMaterial: shoeMat,
    kind: shoeKind,
    ...(options.shoeKinds ? { kinds: options.shoeKinds } : {}),
  });

  // --- backpack -------------------------------------------------------------------
  // Every shape lives in `art/models/backpacks.ts`, for the same reason hair
  // does: the NPC crowd needs one prototype carrying several shapes at once
  // while the player wears exactly one. `backpack: false` (the pet-shop display
  // kids, say) builds nothing at all and leaves the anchor sitting at the origin.
  const onHerBack = (kind: BackpackKind): Hung => (football ? OFF_A_NUMBER[kind] : drawn ? OFF_A_DRAWING : IN_THE_MIDDLE);
  const backpackRig = backpack
    ? buildBackpacks({
        body,
        bagMaterial: bagMat,
        bagDarkMaterial: bagDarkMat,
        kind: backpackKind,
        // Down off her shoulders, so what is on her back can be seen.
        hung: onHerBack(backpackKind),
        ...(options.backpackKinds ? { kinds: options.backpackKinds } : {}),
      })
    : null;
  const backpackAnchor = backpackRig?.anchor ?? new Group();

  // Where a jet pack straps on — the middle of the bag's own patch of back, so
  // the rocket takes the place the rucksack was in rather than hovering behind
  // it. `art/models/jetpack.ts` is authored around this exact point, which is
  // what lets it mount with no offset maths at all.
  const jetpackAnchor = new Group();
  jetpackAnchor.name = 'jetpackAnchor';
  jetpackAnchor.position.set(0, 0.56, -0.32);
  body.add(jetpackAnchor);

  // Where a worn keychain hangs. Comes from the bag's own rig, per shape, and
  // moves when she switches bags — `backpacks.ts` owns the number because it
  // owns the shapes (see `KEYRING_HANGS`). A separate anchor from
  // `backpackAnchor`, which is the bag's *mouth*: a keyring hung there would
  // dangle over a peeking creature's head (`BackpackPeek`).
  //
  // `backpack: false` (the pet-shop display kids) leaves this an unparented
  // `Group` at the origin, exactly as `backpackAnchor` does — a real object to
  // hand back rather than `undefined`, with nothing to hang off.
  const keychainAnchor = backpackRig?.keyringAnchor ?? new Group();

  // --- wheelchair ------------------------------------------------------------
  // Off `root`, not `body`: the chair stays still while she breathes and leans
  // into a push. Her bag — and everything hung off it — moves onto the chair's
  // back while she is sat in it (`setOut`), and back onto hers while she is not.
  const chairCloth = football && options.wheelchair && options.clothes ? createChairCloth({ number: FIRST_NUMBER, ...clothes }) : null;
  const wheelchair = options.wheelchair ? seatInWheelchair(root, body, backpackRig, onHerBack, chairCloth, jetpackAnchor, [backpackAnchor, keychainAnchor]) : null;

  // --- head --------------------------------------------------------------------
  // Everything below is authored at `× HEAD`. The pivot came *down* from 1.34 to
  // 1.36 rather than up by half the extra radius, because the head is meant to
  // sit ON the shoulders like a snowman's — a big head on a visible neck wobbles.
  const head = new Group();
  head.name = 'head';
  head.position.y = KID_HEAD_HEIGHT;
  body.add(head);

  // Everything visible hangs off `crown`, which is tilted back a few degrees so
  // the face still points at the ISO CAMERA rather than at the grass. From 38°
  // above, an untilted head this large shows the player nothing but hair.
  const crown = new Group();
  crown.name = 'crown';
  crown.rotation.x = -HEAD_TILT;
  head.add(crown);

  const skullR = SKULL_RADIUS;
  const skull = part('skull', skinMat, solid, () => blob(skullR, skinMat, [1, 0.95, 0.98]));
  if (authored) skull.geometry = skullWithClose(skull.geometry);
  crown.add(skull);
  addOutline(skull, 0.02);

  const hatAnchor = new Group();
  hatAnchor.name = 'hatAnchor';
  hatAnchor.position.set(0, HAT_ANCHOR_UP, 0);
  crown.add(hatAnchor);

  // Tucked over the left bunch, clear of the hat anchor's crown-centre mount —
  // a flower worn here reads as "in her hair" alongside a hat rather than
  // fighting it for the same spot.
  const hairAnchor = new Group();
  hairAnchor.name = 'hairAnchor';
  hairAnchor.position.set(0.32 * HEAD, 0.22 * HEAD, 0.14 * HEAD);
  crown.add(hairAnchor);

  // Midpoint between the painted eyes, at their own height — see
  // `kidEyeCentre`'s doc comment for why this is one description of "where the
  // eyes are" rather than a second, hand-placed one. `kidEyeCentre(-1).y` and
  // `.z` already equal `kidEyeCentre(1)`'s (the two eyes are mirror images at
  // the same height and depth), but the midpoint is taken explicitly anyway
  // so this keeps doing the sensible thing if the face layout ever stops being
  // perfectly symmetric.
  const glassesAnchor = new Group();
  glassesAnchor.name = 'glassesAnchor';
  const eyeL = kidEyeCentre(-1);
  const eyeR = kidEyeCentre(1);
  glassesAnchor.position.set(0, (eyeL.y + eyeR.y) / 2, (eyeL.z + eyeR.z) / 2);
  crown.add(glassesAnchor);

  // --- hair --------------------------------------------------------------------
  // Every style lives in `art/models/hair.ts`, which hangs the head-mounted
  // parts off `crown` and the simulated ponytail off `root`. It is a separate
  // module because the NPC crowd needs a prototype carrying *all* the styles at
  // once while the player needs exactly one — see that file's header.
  const hairRig = buildHair({
    crown,
    root,
    head: HEAD,
    skull: SKULL_RADIUS,
    headTilt: HEAD_TILT,
    hairMaterial: hairMat,
    hairDarkMaterial: hairDarkMat,
    bobbleMaterial: bobbleMat,
    style: hairStyle,
    ...(options.hairStyles ? { styles: options.hairStyles } : {}),
  });

  for (const side of [-1, 1] as const) {
    const ear = part(`ear-${sideTag(side)}`, earMat, decal, () => {
      const mesh = blob(0.085 * HEAD, earMat, [0.55, 1, 0.85]);
      mesh.position.set(side * 0.42 * HEAD, -0.04 * HEAD, 0.02 * HEAD);
      return mesh;
    });
    crown.add(ear);
  }

  // --- face ------------------------------------------------------------------
  //
  // Baked into the skull's own texture by default (ART_DIRECTION.md §3, and
  // CLAUDE.md's rule for worn faces — this is the same idea applied to a head).
  // The skull is a `blob`, which is to say a plain `SphereGeometry` with the
  // squash on `mesh.scale`, so remapping its UVs costs nothing and the face
  // comes out on exactly the part of the skull the patch used to cover.
  //
  // The crowd's prototype keeps the old patch — see `KidOptions.facePatch`.
  const facePaint = {
    ...KID_FACE,
    size: 512,
    iris: eyeColour,
    mouth: 'smile',
    blush: ART.blush,
    blushStyle: 'soft',
    blushR: 0.1,
  } as const;

  let bakedFace: BakedFace | null = null;
  let patchFace: FacePatch | null = null;
  if (options.facePatch) {
    // Every crowd wears the same few faces: painted once, shared by all of them.
    patchFace = sharedFacePatch(`kid:${skullR}:${eyeColour}`, { radius: skullR, ...facePaint });
    patchFace.mesh.scale.set(...FACE_SQUASH);
    crown.add(patchFace.mesh);
  } else {
    bakedFace = createBakedFace({ fill: skin, ...facePaint });
    // An authored skull already **is** the face window: the unwrap was made
    // beside the geometry rather than recomputed from it afterwards, which is
    // the whole point of Stage A. `remapSphereFaceUv` is therefore not called
    // at all on that path — one fewer description of the same surface, and the
    // one geometry can then be shared by every child in the park because
    // nothing writes to it.
    bakedFace.applyTo(skull, { uvsAuthored: authored });
  }

  // Measured rather than hand-derived from `KID_HEAD_HEIGHT` + the anchor's
  // own local offset: the anchor rides on `crown`, which is tipped back by
  // `HEAD_TILT`, and reading the real world position is one call instead of
  // a trigonometry sum that would need re-deriving every time the head rig
  // changes. `root` has no transform of its own, so this world position is
  // already "above the feet".
  root.updateMatrixWorld(true);
  const hatAnchorWorldPosition = new Vector3();
  hatAnchor.getWorldPosition(hatAnchorWorldPosition);

  // Hang the tail straight down before measuring, so the segments are in a
  // real rest pose rather than piled at the model's origin.
  hairRig.ponytail?.reset();

  // Sat in her chair from the start, hands resting on the rims, so anything
  // that draws her still (the creator's preview, a picture) draws her sitting.
  // Whoever animates her writes the same pose every frame (`Player`, the crowd).
  if (wheelchair) {
    poseInWheelchair(
      { body, head, leftArm: limbs.leftArm, rightArm: limbs.rightArm, leftLeg: limbs.leftLeg, rightLeg: limbs.rightLeg },
      { phase: 0, gait: 0, breathe: 0, headHeight: KID_HEAD_HEIGHT },
    );
  }

  const santa = inSantaHat ? createKidSantaHat() : null;
  const seasonalHatParts: Mesh[] = [];
  if (santa) {
    hatAnchor.add(santa);
    santa.traverse((node) => {
      if (node instanceof Mesh && node.name.startsWith('santaHat.')) seasonalHatParts.push(node);
    });
  }

  let measuredHeight = visibleTop(root);

  return {
    root,
    body,
    head,
    limbs,
    hatAnchor,
    hatAnchorHeight: hatAnchorWorldPosition.y,
    hairAnchor,
    holdAnchor,
    backpackAnchor,
    jetpackAnchor,
    glassesAnchor,
    backpackParts: backpackRig?.parts ?? [],
    keychainAnchor,
    hairParts: hairRig.parts,
    seasonalHatParts,
    get hairHidesHat() {
      return hairRig.hidesHat;
    },
    shoeParts: shoeRig.parts,
    // Measured, not `KID_HEIGHT`: spiky hair is a good 0.24 m taller than a
    // bob, and a name label placed from a constant would sit inside it.
    //
    // A **getter**, because the answer changes while the character is alive:
    // switching from a bob to Spiky changes it by that same 0.24 m, and a
    // height snapshotted at construction would leave the label pointing at
    // nowhere near her actual crown. Re-measured only when the style or a
    // hat's own attachment actually changes — never per frame.
    get height() {
      return measuredHeight;
    },
    setExpression: (name: Expression) => (bakedFace ?? patchFace)?.setExpression(name),
    setHairStyle: (style: HairStyle) => {
      hairRig.setStyle(style);
      measuredHeight = visibleTop(root);
    },
    // No re-measure: every backpack shape sits on the small of her back, a
    // metre below the top of her hair, so none of them can be what makes the
    // character taller. A `visibleTop` walk per switch would be a whole model's
    // worth of vertices for a number that cannot have changed.
    setBackpackKind: (kind: BackpackKind) => {
      backpackRig?.setKind(kind);
      // Each hangs in its own place on her back; on her chair, all in one.
      if (!wheelchair?.out) backpackRig?.hang(onHerBack(kind));
      // A different bag is a different depth: hang it against the backrest again.
      wheelchair?.refit();
    },
    // No re-measure either, and for the same reason: a bag hidden under a jet
    // pack is a metre below the top of her hair, so neither it nor the rocket
    // that replaced it can be what makes the character taller.
    setJetpackWorn: (worn: boolean) => backpackRig?.setHidden(worn),
    // No re-measure, for the same reason `setBackpackKind` skips one: every
    // shoe part is cut from the foot blob's own small ellipsoid, nowhere near
    // tall enough to be what `visibleTop` finds.
    setShoeKind: (kind: ShoeKind) => shoeRig.setKind(kind),
    // `worn` itself is unused now — see the interface doc comment on
    // `setHatWorn` for why this stays a "tell me something changed" call
    // rather than losing the parameter, and why the hair rig is no longer
    // told anything at all.
    setHatWorn: (_worn: boolean) => {
      measuredHeight = visibleTop(root);
    },
    update: (dt: number) => hairRig.ponytail?.update(dt),
    resetHair: () => hairRig.ponytail?.reset(),
    setWalkPhase: (phase: number, speed: number) => applyWalk(limbs, body, phase, speed, 0.85, 0.09),
    setSkinColour: (colour: number) => {
      // Two things wear the skin now: the shared material (hands, legs, ears)
      // and, on a baked face, the skull's own texture, whose background fill
      // *is* the skin. `setFill` no-ops when the colour has not changed, so the
      // creator repainting on every tap costs nothing when only hair moved.
      skinMat.color.setHex(colour);
      earMat.color.setHex(colour);
      bakedFace?.setFill(colour);
    },
    setFacePaint: (design: FacePaintDesign | null) => bakedFace?.setFacePaint(design),
    flush: (up: number, strength: number) => {
      if (!bakedFace) return;
      bakedFace.flush(up, strength);
      // They are halfway up her.
      earMat.color.copy(skinMat.color).lerp(flushedSkin(skinMat.color, flushedEar), strength * smoothstep(0.45, 0.8, up));
    },
    setHairColour: (colour: number) => {
      hairMat.color.setHex(colour);
      hairDarkMat.color.copy(new Color(colour).multiplyScalar(0.86));
    },
    setOutfitColour: (colour: number, armsColour: number = colour) => {
      if (football) return;
      outfitMat.color.setHex(colour);
      outfitDarkMat.color.setHex(shirtTrim(colour));
      drawn?.collar.color.setHex(shirtTrim(colour));
      for (const arms of outfitArmsMat) arms.color.setHex(armsColour);
    },
    setShirtName: (name: string) => {
      shirt?.setName(name);
      chairCloth?.setName(name);
    },
    setShoeColour: (colour: number) => shoeMat.color.setHex(colour),
    wheelchair,
  };
}

/**
 * Builds her chair under `root` and sits her in it. `carried` is what hangs off
 * her bag besides the bag itself (the mouth the pets peek from, the keyring):
 * it goes where the bag goes.
 *
 * In a football shirt her chair wears it too (`cloth`), for its back is what is
 * seen of hers: the name and number on one side, the bag hung on the other.
 *
 * The bag's parts keep their own `body`-metre placings; only their parent
 * changes, to the chair's `bagMount`, which is moved back by however far puts
 * the front of the bag she wears against the backrest's back
 * (`BackpackRig.frontOf`, `wheelchairBackrestRearZ`). Nothing is copied or
 * rebuilt, so the groups `BackpackPeek`, `WornKeychain` and `WornJetpack` hold
 * for the life of the character are the very ones that move.
 */
function seatInWheelchair(
  root: Group,
  body: Group,
  backpackRig: ReturnType<typeof buildBackpacks> | null,
  onHerBack: (kind: BackpackKind) => Hung,
  cloth: ChairCloth | null,
  jetpack: Object3D,
  carried: readonly Object3D[],
): KidWheelchair & { refit(): void } {
  const chair = createWheelchair();
  root.add(chair.root);
  const aside = cloth ? CHAIR_BAG_ASIDE : 0;
  chair.bagMount.position.x = aside;
  const rest = cloth && chair.meshes.find(({ name }) => name === 'wheelchair.back');
  if (cloth && rest) {
    (rest.material as Material).dispose();
    rest.updateMatrix();
    cloth.hang(rest.matrix, new Box3().setFromObject(rest, true).getCenter(new Vector3()).z);
    rest.material = cloth.material;
  }
  const bag: readonly Object3D[] = [...(backpackRig?.parts.map((part) => part.mesh) ?? []), ...carried, jetpack];
  let out = false;
  const bagOffset = (kind: BackpackKind): number =>
    backpackRig ? wheelchairBackrestRearZ() - backpackRig.frontOf(kind) : 0;
  const refit = (): void => {
    chair.bagMount.position.z = backpackRig ? bagOffset(backpackRig.kind) : 0;
  };
  const apply = (): void => {
    chair.root.visible = out;
    const parent = out ? chair.bagMount : body;
    for (const object of bag) parent.add(object);
    backpackRig?.hang(out ? IN_THE_MIDDLE : onHerBack(backpackRig.kind));
    // In the middle of whichever back it is on.
    jetpack.position.x = out ? -aside : 0;
  };
  refit();
  const handle = {
    chair,
    get out() {
      return out;
    },
    setOut(next: boolean): void {
      if (next === out) return;
      out = next;
      apply();
    },
    bagOffset,
    refit,
  };
  handle.setOut(true);
  return handle;
}

/**
 * Face paint on an already-built kid, and the handle that swaps the design (or
 * washes it off).
 *
 * **This used to build a second decal patch** over the face patch: a third
 * curved shell, at its own radius, in its own tilt group, mirroring
 * {@link FACE_SQUASH} by hand. It is now a repaint of the skull's own texture,
 * so it is a layer in a canvas rather than a layer in the scene — one fewer
 * mesh, one fewer draw call, and nothing left to keep aligned.
 *
 * That alignment was not hypothetical. The overlay defaulted to `tilt: 0.1` and
 * the *default* eye layout, while the kid's face is built at `KID_FACE`'s
 * `tilt: 0.03` and `eyeY: 0.43` — so every design was aimed at cheeks about
 * 8 cm from where the kid's actually are. Sharing one canvas makes that
 * impossible: the paint and the face are drawn in the same coordinates now.
 *
 * **One implementation, two callers**, which is the point of it living here:
 * `world/FacePaintStall.ts` paints the real player with this, and the face
 * stall's picker previews the choice with the very same call
 * (GAME_DESIGN.md's PREVIEW RULE — the preview must be the same code as the
 * thing it previews, or the two drift).
 *
 * Takes the narrowest thing that can wear paint rather than a whole
 * {@link KidHandle}, because the two callers hold the same kid in different
 * wrappers: the preview has the `KidHandle` itself, while the stall has an
 * `entities/CharacterModel`, which keeps its handle private and re-exposes what
 * is needed.
 */
export function attachFacePaint(model: {
  setFacePaint(design: FacePaintDesign | null): void;
}): FacePaintControl {
  let wanted: FacePaintDesign | null = null;
  return {
    setDesign(design: FacePaintDesign | null) {
      wanted = design;
      const coming = facePaintToCome(design);
      if (!coming) model.setFacePaint(design);
      else
        coming.load().then(
          () => wanted === design && model.setFacePaint(design),
          (error: unknown) => console.error('Land of Good Places: her face paint did not load', error),
        );
    },
  };
}
