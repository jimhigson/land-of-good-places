import { Group, Mesh, type Material, type MeshToonMaterial } from 'three';
import { ART } from '../style/artPalette';
import { PALETTE } from '../style/bridge';
import { asCoat, coatMaterial } from '../style/coat';
import type { Lie } from '../style/coatShape';
import { addOutline, addOutlineOf, toonMaterial } from '../style/materials';
import {
  applyStaticBakedFace,
  createBakedFace,
  facePatchGeometry,
  type BakedFaceOptions,
  type Expression,
  type FacePaintOptions,
} from '../style/faces';
import { applyWalk, makeLimbs, type CreatureHandle } from '../style/asset';
import {
  addPetAttachPoints,
  petEmpty,
  petMesh,
  petMirroredMesh,
  petMirroredOutlineGeometry,
  petOutlineGeometry,
  petPart,
  wearCoat,
} from './petAsset';

/**
 * RiPika — the park's electric yellow mouse. Eleri's favourite.
 *
 * Design notes (why it looks the way it does, for anyone making a variant):
 *  - Head is 62% of the total height. That is extreme even for this game, and
 *    it is the reason RiPika reads as "cute" from three metres away in the iso
 *    camera while a realistic mouse would read as "rodent".
 *  - The ears are short-for-their-kind and rounded at the tip, with cocoa caps.
 *    Long needle ears look sharp and sharp is not cute.
 *  - The tail is a soft zig-zag "flash" of three rounded slabs, warming from
 *    yellow to amber at the tip — a lightning shape without a lightning edge.
 *  - The cheeks are painted, not modelled: solid tomato discs on the face patch,
 *    big enough to touch the eyes. Modelled cheeks catch shadow and go muddy.
 *  - A cream tummy breaks up the yellow so the body does not read as one
 *    undifferentiated blob at distance.
 *
 * **Modelled (December 2026).** Every part is the 3D Artist's mesh now
 * (`art/blend/pets_build.py`'s `build_ripika`, `pets.glb`), built from these
 * primitives' own numbers so she kept her proportions: her skull is the
 * critter's head mesh scaled to hers, with her face baked into its UVs; her
 * tummy is cut into her body; arm and paw, thigh and foot are each one fused
 * surface with the cocoa cut into it; ears and tips are one lathe each; the
 * tail is three rounded slabs. The cream collar flash went: it sat behind her
 * chin, where no camera the game has ever saw it.
 *
 * **Cartoon pass (26 July 2026).** The head is authored at {@link HEAD} × its
 * original size. RiPika did not get the kid's full 1.5×: it started at half its
 * own height in skull alone, and a literal doubling leaves a mouse with no room
 * for a mouse. 1.32× puts the skull at 62% of the total and the ears still fit
 * on the screen.
 */

/**
 * Head scale-up over the original authoring. The one knob for RiPika's skull.
 *
 * The Artist's build reads it from here (`ts_const`): her head parts are
 * authored at this scale, so `buildRipikaHead(scale)` scales them by
 * `scale / RIPIKA_HEAD_SCALE`. Nothing outside the two reads it. The RiPika
 * hat used to: it *was* this head, built at this scale and perched on the
 * wearer's crown. That is the reading the family rejected on 31 July — a hat
 * shaped like an animal and a shrunken live animal are different objects — so
 * the hat is now its own design in `hoodShell.ts` and takes nothing from here
 * but the palette and the character of the ears.
 */
export const RIPIKA_HEAD_SCALE = 1.32;

/** Local shorthand for {@link RIPIKA_HEAD_SCALE}. */
const HEAD = RIPIKA_HEAD_SCALE;

/**
 * The tail's resting pitch, in radians — how far the zig-zag flash is tipped
 * **back** from vertical, so it trails behind her the way a tail does.
 *
 * Applied as `rotation.x = -TAIL_CANT`: negative pitches the tail towards −Z,
 * and +Z is forward under the asset contract. At 1.05 rad it stands about 30°
 * above horizontal, which keeps the flash clear of the body without turning it
 * into a flagpole.
 *
 * **It used to be a roll (`rotation.z`), fanning the tail out sideways.** Jim
 * looked at it in the park on 5 August 2026: "tail should extend behind, not to
 * the side — rotate it 90º and relocate to match". Rotating alone would have
 * swung the tail through the hip it was still pinned to, so the mount moved to
 * the centre line at the back of the torso in the same change.
 *
 * The old sideways cant was defended in this file as the thing that stopped the
 * tail "hiding behind the body at every camera angle the game ever uses". That
 * worry does not survive contact with the actual camera: it looks **down** at
 * 38°, so a tail trailing back and up projects *up the screen*, landing around
 * shoulder height behind her rather than disappearing. Fanning it sideways was
 * solving a problem an isometric camera does not have.
 *
 * This is a named constant because it was a literal in two places that had to
 * agree and silently did not. `setWalkPhase` ended with
 *
 * ```ts
 * tail.rotation.z = Math.sin(...) * 0.18 * speed;   // the bug
 * ```
 *
 * which is zero whenever `speed` is zero — so it did not return the tail to its
 * rest pose, it **assigned the rest pose away**. Every RiPika in the park stood
 * with a limp, straight-down tail the instant she stopped walking, which is
 * exactly when a child is most likely to be standing still looking at her. The
 * cant is not decoration: the tail is documented right where it is built as the
 * thing without which she "is just a yellow mouse".
 *
 * The shape of the bug is worth remembering, because it is not specific to
 * tails. **A per-frame `x = f(speed)` that multiplies the whole expression by
 * an amplitude destroys any non-zero authored value of `x` when that amplitude
 * reaches zero.** An animation offset must be *added* to the rest pose
 * (`REST + swing`), or the rest pose has to be zero. `applyWalk` gets away with
 * the multiply-only form purely because every limb it drives is authored at
 * rotation zero.
 */
const TAIL_CANT = 1.05;

/**
 * A few degrees of yaw at rest, so the tail is not dead-square behind her.
 * ART_DIRECTION §4, "nothing is plumb". Static — nothing animates it.
 */
const TAIL_YAW = 0.12;
/**
 * RiPika's six colours, as one swappable set.
 *
 * Exists so the fountain statue can be **this** mouse rendered in stone rather
 * than a second mouse carved to look like it (`models/ripikaStatue.ts`). Two
 * models of one character have to be kept in step by hand forever; one model
 * with two colourways cannot drift, and a retune of RiPika's proportions
 * reaches her statue for free.
 *
 * The fields are named for the live mouse's colours rather than for their role
 * ("yellow", not "primary") on purpose — every number inside this file is
 * written against RiPika, and renaming them to something colour-neutral would
 * make the model harder to read to buy nothing.
 */
export interface RipikaPalette {
  /** Skull, torso, ear shafts, arms — and the baked face's background fill. */
  readonly yellow: number;
  /** Cowlick tuft and thighs: one step down, so they read against the body. */
  readonly yellowDeep: number;
  /** Tummy and collar flash. The lightest step. */
  readonly belly: number;
  /** Ear tips, feet, paws, painted nose. The darkest step. */
  readonly tip: number;
  /** The tail's warm tip. */
  readonly bolt: number;
  /** The painted cheek discs. */
  readonly cheek: number;
}

/**
 * **The green one, in the roof garden's long grass** (issue #406).
 *
 * A colourway, not a creature: `createRipika({ palette: WILD_RIPIKA_PALETTE })`
 * is the same body, the same proportions and the same face as the yellow mouse
 * every player starts with. That is the whole point — a second *model* of a
 * green RiPika is exactly the drift `pets.ts` and `petBlob.ts` exist to warn
 * about, and one option on one function cannot fall out of step with itself.
 *
 * She needs to be *visibly* a different animal, though, because a child who
 * asks one to join her ends up with two RiPikas walking behind her and two identical
 * yellow mice read as a bug however legal they are. So she is mossy green
 * where the tame one is electric yellow, with bark-dark ears and feet — a
 * woodland cousin. The lightning-bolt tail keeps
 * {@link PALETTE.flowerYellow} so the spark that makes her a RiPika at all
 * survives the recolour.
 */
export const WILD_RIPIKA_PALETTE: RipikaPalette = {
  yellow: PALETTE.leafMid,
  yellowDeep: PALETTE.leafDeep,
  belly: ART.cream,
  tip: PALETTE.barkDark,
  bolt: PALETTE.flowerYellow,
  cheek: PALETTE.blossomPink,
};

/** RiPika as she actually is: the electric yellow mouse. */
export const RIPIKA_PALETTE: RipikaPalette = {
  yellow: ART.ripikaYellow,
  yellowDeep: ART.ripikaYellowDeep,
  belly: ART.ripikaBelly,
  tip: ART.ripikaTip,
  bolt: ART.ripikaBolt,
  cheek: ART.ripikaCheek,
};

/**
 * The tail's resting roll, and the value its **wag** swings around.
 *
 * ## The wag is on `z`, and it took a review to get that right
 *
 * When the tail moved behind her I moved the wag from `z` to `y`, reasoning
 * that a rear tail swinging in the vertical plane would bob like a lever where
 * a swing about Y would sweep it side to side. The Euler-order half of that was
 * right and verified — order is three.js's XYZ, `Rx·Ry·Rz`, so `y` applies
 * before the backward pitch.
 *
 * **The conclusion was still wrong, because every slab of this tail is built
 * along the group's own local +Y.** Rotating about Y therefore rotates the tail
 * about an axis half a degree off its own length: a roll, not a wag. Measured
 * on the real model over a full cycle:
 *
 * | axis | sweep | lateral tip travel |
 * | --- | --- | --- |
 * | `rotation.y` | 0.19° | 0.2 mm |
 * | `rotation.z` | 20.63° | 140 mm (against 14 mm vertical) |
 *
 * So `z` gives exactly the side-to-side sweep that was wanted, and `y` gives
 * nothing a human eye could resolve. The lesson is narrow and worth keeping:
 * **an axis argument about a rotation means nothing until you know which way
 * the geometry runs.** The rest pose was never in question — she trails
 * backwards at 29.9° above horizontal either way.
 *
 * Non-zero at rest on purpose, and that is load-bearing beyond the styling: it
 * is what keeps this a live test of the zero-speed invariant {@link TAIL_CANT}
 * documents. A rest value of zero would make the multiply-only bug undetectable
 * here all over again.
 */
const TAIL_ROLL = 0.06;

export interface RipikaOptions {
  /** Adds the astronaut helmet for the space ferris wheel show. */
  space?: boolean;
  /** Colourway. Defaults to {@link RIPIKA_PALETTE} — the yellow mouse. */
  palette?: RipikaPalette;
  /**
   * Set `false` for a RiPika that will never change expression — the fountain
   * statue is the only caller that does.
   *
   * Paints **one** face canvas rather than the five-expression set, and
   * `setExpression` becomes a no-op. See `applyStaticBakedFace`: a statue that
   * cannot blink has no use for four extra 512² textures, and the park's whole
   * budget is forty of them.
   */
  expressions?: boolean;
}

export interface RipikaHandle extends CreatureHandle {
  /** Wags when RiPika is happy. */
  readonly tail: Group;
}

/** What {@link buildRipikaHead} hands back — everything a wearer needs. */
export interface RipikaHeadHandle {
  /** Skull, ears, tuft and painted face, all parented under one group. The
   *  group's origin is the skull centre — exactly where `head` sits on
   *  RiPika's own body, so a caller mounting the whole group elsewhere (the
   *  hat shop, for one) gets the same head with no offset maths. */
  readonly group: Group;
  /** The bare skull radius (before ears/tuft), for callers sizing around it. */
  readonly skullR: number;
  setExpression(name: Expression): void;
}

/**
 * Her face, painted into the skull's own texture (ART_DIRECTION.md §3). The
 * window is the critter head's authored one, so these fractions are tuned on
 * that surface: the same face she always had, in the same place on her head.
 * Every colour comes from the palette, so a stone RiPika's face is *repainted
 * in stone* rather than tinted or hidden.
 */
export const RIPIKA_FACE_PAINT = {
  size: 512,
  eyeY: 0.516,
  eyeGap: 0.473,
  eyeW: 0.121,
  eyeH: 0.154,
  mouth: 'cat',
  mouthW: 0.084,
  mouthDrop: 0.242,
  blushStyle: 'disc',
  blushR: 0.108,
} as const satisfies FacePaintOptions;

function ripikaFace(palette: RipikaPalette): BakedFaceOptions {
  return { ...RIPIKA_FACE_PAINT, fill: palette.yellow, nose: palette.tip, blush: palette.cheek };
}

/** How her short fur lies, in the file's metres: back and down from between her ears, down her body and her limbs, up her ears. The stone one in the fountain has none. */
const FUR = {
  head: { cut: 'sleek', from: [0, 0, 0], to: [0, -1, -0.4], radius: 0.16, wide: 0.036 },
  tuft: { cut: 'straight', from: [-0.08, 0.29, 0], to: [0, 1, -0.15], radius: 0.07, wide: 0.05, along: true },
  ears: { cut: 'sleek', from: [0.16, 0.2, 0], to: [0.3, 1, -0.1], radius: 0.1, wide: 0.09, along: true, pair: true },
  body: { cut: 'sleek', from: [0, 0.32, 0], to: [0, -1, 0], radius: 0.25, wide: 0.09 },
  limb: { cut: 'sleek', from: [0, 0, 0], to: [0, -1, 0], radius: 0.08, wide: 0.08 },
} as const satisfies Record<string, Lie>;
const furry = (mesh: Mesh, lie: Lie): Mesh => wearCoat(mesh, 'ripika', lie);

/** Her ink, as the primitives' (world metres at her own size). */
const INK = { skull: 0.014, ears: 0.011, body: 0.014, limb: 0.011, tail: 0.012 } as const;

/**
 * Builds RiPika's head — skull, cowlick, ears, painted face, optional space
 * helmet — at any scale. `createRipika` below is one caller, at
 * {@link HEAD}; the RiPika backpack (`backpacks.ts`) is another, smaller.
 * Keeping this in one place means the two never drift apart by accident.
 */
export function buildRipikaHead(scale: number, options: RipikaOptions = {}): RipikaHeadHandle {
  const head = new Group();
  head.name = 'ripikaHead';

  const palette = options.palette ?? RIPIKA_PALETTE;
  const fur = options.expressions === false ? toonMaterial : coatMaterial;
  const yellow = fur(palette.yellow);
  const yellowDeep = fur(palette.yellowDeep);
  const cocoa = toonMaterial(palette.tip);

  // Authored at HEAD and hinged at her head pivot: one scale makes any size.
  const parts = new Group();
  parts.name = 'ripikaHead.parts';
  parts.scale.setScalar(scale / HEAD);
  head.add(parts);

  // The skull is the critter's head mesh, scaled to hers by the Artist's
  // `ripika-skull` empty — so its UVs are a face window, as theirs are.
  const skullPlace = petEmpty('ripika-skull');
  const skull = furry(petMesh('critter-head', yellow), FUR.head);
  skull.name = 'ripika.skull';
  skull.scale.copy(skullPlace.scale);
  parts.add(skull);
  addOutline(skull, INK.skull / skullPlace.scale.x);
  if (!skull.geometry.boundingBox) skull.geometry.computeBoundingBox();
  const skullR = skull.geometry.boundingBox!.max.z * skullPlace.scale.z * parts.scale.x;

  // Cowlick — one little tuft so the silhouette is not a perfect circle.
  parts.add(furry(petMesh('ripika-tuft', yellowDeep), FUR.tuft));

  // Ears: chunky tapered cones with rounded cocoa tips — a needle-sharp ear
  // point is the fastest way to make a cute creature look spiky. One surface,
  // the cocoa cut into it, so one ink line goes round the whole ear.
  const ears = furry(petMesh('ripika-ears', yellow), FUR.ears);
  parts.add(ears, petMesh('ripika-ear-tips', cocoa));
  addOutlineOf(ears, petOutlineGeometry('ripika-ears', 'ripika-ear-tips'), INK.ears);

  // The eyes, mouth and catchlights stay `ART.ink` and `ART.shine` whatever the
  // palette says, and that is right for stone as well as for fur: carved
  // features read as dark lines, and a statue with two catchlights looks alive
  // where one with dead flat eyes looks eerie.
  const faceOptions = ripikaFace(palette);
  let setExpression: (name: Expression) => void;
  if (options.expressions === false) {
    applyStaticBakedFace(skull, faceOptions, {}, { uvsAuthored: true });
    setExpression = () => {};
  } else {
    const face = createBakedFace(faceOptions);
    face.applyTo(skull, { uvsAuthored: true });
    asCoat(skull.material as MeshToonMaterial);
    setExpression = (name: Expression) => face.setExpression(name);
  }

  if (options.space) {
    // A clear dome over the face, the size of the face window's sector.
    const helmet = new Mesh(
      facePatchGeometry(skullR, 1.85, 1.85, 0.2),
      toonMaterial(0xffffff, { transparent: true, opacity: 0.34 }),
    );
    helmet.scale.setScalar(1.55);
    helmet.name = 'spaceHelmet';
    head.add(helmet);
  }

  return { group: head, skullR, setExpression };
}

/** One of a pair: the Artist's right-hand part, or its mirror for the left. */
function side(name: string, material: Material, sign: -1 | 1): Mesh {
  return sign > 0 ? petMesh(name, material) : petMirroredMesh(name, material);
}

export function createRipika(options: RipikaOptions = {}): RipikaHandle {
  const root = new Group();
  root.name = 'ripika';
  const body = new Group();
  root.add(body);

  const palette = options.palette ?? RIPIKA_PALETTE;
  const fur = options.expressions === false ? toonMaterial : coatMaterial;
  const yellow = fur(palette.yellow);
  const yellowDeep = fur(palette.yellowDeep);
  const belly = fur(palette.belly);
  const cocoa = toonMaterial(palette.tip);
  const amber = toonMaterial(palette.bolt);

  const limbs = makeLimbs();

  // --- torso: a pear, its cream tummy cut into it ---------------------------
  const torso = furry(petMesh('ripika-body', yellow), FUR.body);
  body.add(torso, furry(petMesh('ripika-tummy', belly), FUR.body));
  addOutlineOf(torso, petOutlineGeometry('ripika-body', 'ripika-tummy'), INK.body);

  // --- legs and arms: each one surface, the cocoa foot or mitten cut into it.
  // The Artist models the right of each pair; the left is its mirror.
  const pairs = [
    { limb: 'ripika-thigh', end: 'ripika-foot', fur: yellowDeep, pivots: [limbs.leftLeg, limbs.rightLeg] },
    { limb: 'ripika-arm', end: 'ripika-paw', fur: yellow, pivots: [limbs.leftArm, limbs.rightArm] },
  ] as const;
  for (const pair of pairs) {
    for (const sign of [-1, 1] as const) {
      const pivot = sign < 0 ? pair.pivots[0] : pair.pivots[1];
      pivot.position.copy(petPart(pair.limb).position);
      pivot.position.x *= sign;
      body.add(pivot);
      const limb = furry(side(pair.limb, pair.fur, sign), FUR.limb);
      pivot.add(limb, side(pair.end, cocoa, sign));
      const hull = sign > 0 ? petOutlineGeometry(pair.limb, pair.end) : petMirroredOutlineGeometry(pair.limb, pair.end);
      addOutlineOf(limb, hull, INK.limb);
    }
  }

  // --- tail: a soft zig-zag flash -------------------------------------------
  // Mounted on the centre line at the back of the torso, and tipped back so the
  // zig-zag trails behind her (see TAIL_CANT for the history — it used to hang
  // off her left hip and fan out sideways). The slabs are authored about the
  // mount, at their old size, in the tail's own frame before the cant.
  const tail = new Group();
  tail.position.copy(petPart('ripika-tail-root').position);
  tail.rotation.set(-TAIL_CANT, TAIL_YAW, TAIL_ROLL);
  body.add(tail);
  for (const [name, material] of [
    ['ripika-tail-root', yellowDeep],
    ['ripika-tail-mid', yellow],
    ['ripika-tail-tip', amber],
  ] as const) {
    const slab = petMesh(name, material);
    tail.add(slab);
    addOutline(slab, INK.tail);
  }

  // --- head ------------------------------------------------------------------
  const headPivot = new Group();
  headPivot.position.copy(petEmpty('ripika-skull').position);
  body.add(headPivot);

  const ripikaHead = buildRipikaHead(HEAD, options);
  headPivot.add(ripikaHead.group);
  addPetAttachPoints('ripika', body, headPivot, { left: limbs.leftLeg, right: limbs.rightLeg });

  const handle: RipikaHandle = {
    root,
    body,
    head: headPivot,
    tail,
    limbs,
    // Measured to the ear tips, not the skull — the name label must clear them.
    height: 1.46,
    setExpression: (name: Expression) => ripikaHead.setExpression(name),
    setWalkPhase: (phase: number, speed: number) => {
      applyWalk(limbs, body, phase, speed, 0.7, 0.06);
      // The swing is added to the rest pose, not multiplied over it. Writing
      // this as `sin(...) * 0.18 * speed` alone made the whole expression zero
      // at `speed = 0` and so *assigned away* the cant rather than returning to
      // it — see {@link TAIL_CANT}.
      tail.rotation.z = TAIL_ROLL + Math.sin(phase * Math.PI * 4) * 0.18 * speed;
    },
  };
  return handle;
}
