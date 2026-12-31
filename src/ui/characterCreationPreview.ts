import {
  Box3,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  NeutralToneMapping,
  Object3D,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { renderInked } from '../core/inkPass';
import { PALETTE } from '../core/palette';
import { ART } from '../art/style/artPalette';
import { disposeTree, toonMaterial } from '../art/style/materials';
import { Arrivals } from '../core/arrivals';
import { CloseUp } from '../art/closeUp';
import { DRAWN } from '../art/models/drawnShirt';
import { isFootball, TORSO } from '../art/models/shirts';
import { createKid, type KidClothes, type KidHandle } from '../art/models/kid';
import { WHEELCHAIR_GLB } from '../art/models/wheelchair';
import { TRAILING_HAIR_STYLES } from '../art/models/hair';
import { FACE_FILL_INSET, isBakedFaceMesh, type Expression, type FacePaintDesign } from '../art/style/faces';
import { createFaceLife } from '../art/style/faceLife';
import type { BackpackKind, GlassesFrameColour, GlassesKind, GlassesLensColour, HairStyle, ShoeKind } from '../state';
import { pixelRatioCap } from '../core/device';
import { modelWhenHere, shopItem } from '../world/building/shops/catalogue';
import { dressKid } from '../entities/kidDressing';
import {
  KEYCHAIN_SWAY_X,
  KEYCHAIN_SWAY_X_RATE,
  KEYCHAIN_SWAY_Z,
  KEYCHAIN_SWAY_Z_RATE,
} from '../art/models/keychains';

/**
 * The character creator's live 3D preview: its own tiny scene, camera and
 * renderer, entirely separate from the main game's `Engine`/`IsoCamera`.
 *
 * Deliberately separate rather than borrowed: character creation runs
 * *before* either exists (see `main.ts`'s `boot()`), and this preview is
 * disposed for good the moment "Let's go!" hands over to the real thing — a
 * `WebGLRenderer` that only ever draws a kid, a hat and a pet on a little
 * plinth is a few dozen lines, not worth threading through `Engine`'s fog,
 * shadow map and resize-to-the-whole-window machinery, none of which this
 * needs.
 *
 * Cheap on purpose: no shadow map, a handful of primitives, rebuilt from
 * scratch on every choice rather than trying to patch a live model in place —
 * a hair *style* change (bunches/bob/short) swaps meshes, not just a colour,
 * so "always rebuild" is both the simplest code and the only option that
 * covers every kind of change with one code path.
 *
 * **Not a frozen doll.** The kid blinks on the same irregular timer
 * `Player.ts` uses, and drifts through a happy or surprised look every few
 * seconds so she reads as a person waiting for you rather than a mannequin.
 * Every {@link update} call — which is every time the child taps a swatch —
 * also holds a brief happy face, the same "it worked!" beat the parade and
 * the carried-item pop use elsewhere in the game.
 */
export interface PreviewChoice {
  readonly skin: number;
  readonly hair: number;
  /**
   * Always a real choice, never omitted — kept as the bare, non-optional
   * `HairStyle` rather than `KidOptions['hairStyle']` (which is `| undefined`,
   * since it's an optional constructor option there) so this stays assignable
   * under `tsconfig`'s `exactOptionalPropertyTypes`.
   */
  readonly hairStyle: HairStyle;
  readonly outfit: number;
  /** The arms' own colour, for a two-tone shirt. See `art/models/kid.ts`'s `KidOptions.outfitArms`. */
  readonly outfitArms: number;
  /** What is printed on her shirt, and her skirt. */
  readonly clothes: KidClothes;
  readonly eye: number;
  /** Which bag she wears. Bare and non-optional for the same reason `hairStyle` is. */
  readonly backpack: BackpackKind;
  readonly backpackColour: number;
  /** Which pair she wears. Bare and non-optional for the same reason `hairStyle` is. */
  readonly shoes: ShoeKind;
  readonly shoesColour: number;
  readonly hatId: string;
  /** The colour she chose for it, or `null` for its own. */
  readonly hatColour: number | null;
  readonly petId: string;
  /**
   * Which keyring hangs off the bag, or `''` for none — bare and non-optional
   * for the same reason `hatId`/`petId` are: this is a shop-item id, and the
   * empty string is the established "nothing chosen" sentinel for one, not a
   * second convention next to it.
   */
  readonly keychainId: string;
  /** Which glasses she wears, or `null` for none. See `PlayerState.glassesKind`. */
  readonly glasses: GlassesKind | null;
  /**
   * Their frame and lens colours — see `PlayerState.glassesFrameColour`.
   * Optional: a screen with no colour pickers leaves them out, and the pair
   * wears its own kind's colours.
   */
  readonly glassesFrame?: GlassesFrameColour;
  readonly glassesLens?: GlassesLensColour;
  /**
   * The face-paint design worn, `null` for a clean face — or **omitted** by a
   * screen that does not paint faces (the character creator), which is why it
   * is optional rather than nullable-and-required under
   * `exactOptionalPropertyTypes`.
   */
  readonly facePaint?: FacePaintDesign | null;
  /**
   * Whether she uses a wheelchair — sat in it, her bag on its back. See
   * `PlayerState.wheelchair`. Optional, and read as `false`, so a screen that
   * has no say in it still draws her as she is when it passes her state.
   */
  readonly wheelchair?: boolean;
}

/**
 * How much of the character a screen is about — the resting framing its camera
 * returns to once a moment's close-up has passed.
 *
 * GAME_DESIGN.md's PREVIEW RULE: *"each such screen should be framed for what
 * it changes: face painting zooms right in on the face; a hat frames the head;
 * a pet frames the pet."* The character creator changes everything, so it
 * rests on the whole character (`full`); the face-painting stall changes one
 * thing, on the face, so it rests there (`face`) and never pulls back; the
 * keychain stall changes what hangs off the bag, so it rests turned round to
 * show it (`backpack`) — the one framing that is also a turn of the plinth
 * rather than only a camera move, see {@link BACK_TURN}.
 *
 * Deliberately a small, closed vocabulary of *what a screen is for*, rather
 * than exposing {@link PreviewFocus} itself: a resting framing of `pet` or
 * `hair` is not a thing any screen wants today, and every value here has to
 * hold up as somewhere the camera can simply live.
 */
export type PreviewFraming = 'full' | 'face' | 'backpack';

const RESTING_FOCUS: Readonly<Record<PreviewFraming, PreviewFocus>> = {
  full: 'all',
  face: 'face',
  backpack: 'backpack',
};

/**
 * What the camera is currently looking at.
 *
 * The family's note: *"the hat you are choosing is cropped out — when changing
 * the hat the camera should zoom in on just the head… Same with changing the
 * pet… and the face for eye colour."* So the preview frames whatever the child
 * just touched, holds it for a moment, and drifts back to the whole character.
 *
 * `hair` is the one that is not simply "a smaller part of the character": the
 * styles that hang down the back are longer than the head, and hidden behind
 * the child in a front view, so that framing both measures the hair itself and
 * turns the plinth — see {@link CharacterPreview.updateTurntable}.
 *
 * `feet` needs none of `backpack`'s turntable trick — shoes sit on the
 * *front* of the child, in plain sight from the same dead-on view every other
 * close-up already uses, so it is simply a tighter, lower box (see
 * {@link CharacterPreview.boxFor}).
 *
 * `drawing` is what she has drawn on her own T-shirt, just drawn: opened on, not
 * travelled to, with her standing still for it.
 */
export type PreviewFocus = 'all' | 'head' | 'hair' | 'face' | 'body' | 'drawing' | 'backpack' | 'feet' | 'pet';

/**
 * Where the camera sits relative to whatever it is framing: dead in front, and
 * a little above, so a face is seen at a friendly slight downward angle rather
 * than from below. Length is irrelevant — it is normalised and scaled by the
 * fitted distance.
 *
 * **Deliberately the same for every framing.** The hanging hair styles need to
 * be seen from the side, but the fix for that is to turn the *plinth* (see
 * {@link TAIL_TURN}), not to move the camera off-axis: a hat, a face and a pet
 * were all tuned against a dead-on view, and swinging the camera round would
 * have re-tuned all three to fix one.
 */
const VIEW_DIRECTION = new Vector3(0, 0.16, 1).normalize();
/** The way the camera looks — {@link VIEW_DIRECTION} turned round. */
const LOOK_DIRECTION = VIEW_DIRECTION.clone().negate();
/** How far in front of the face {@link CharacterPreview.measureFace} looks back from: well clear of any hat brim. */
const FACE_SIGHT = 3;

/**
 * Breathing room around each framing, as a multiplier on the fitted distance.
 *
 * 1.0 would put the subject's bounding box exactly at the edges of the frame.
 * A face wants noticeably more than a head does — a close-up cropped at the
 * hairline reads as a mistake, whereas a head framed tight reads as deliberate
 * — and a pet is small enough that a little of the kid beside it is welcome
 * context rather than clutter.
 */
const FOCUS_MARGIN: Readonly<Record<PreviewFocus, number>> = {
  all: 1.12,
  head: 1.1,
  // The hair box is measured with the tail at rest; it swings outside that as
  // the plinth turns, so this leaves it somewhere to go.
  hair: 1.18,
  face: 1.24,
  body: 1.14,
  drawing: 1.1,
  // A bag on a back seen three-quarters on is a small subject with a whole
  // child beside it; the margin keeps her shoulder in shot for scale.
  backpack: 1.2,
  // Feet are the smallest thing any screen frames on purpose — tighter than a
  // head, but not as tight as `face`, which can crop right to the hairline
  // because a face has no ground under it that also needs to read.
  feet: 1.16,
  pet: 1.32,
};

/**
 * A screen's own breathing room for its resting framing — see
 * `CharacterPreview.restingMargin`. One number is the same both ways;
 * otherwise `across` is how much of the frame's width the subject leaves
 * spare and `upDown` the height's, on the scale {@link FOCUS_MARGIN} uses.
 */
export type PreviewMargin = number | { readonly across: number; readonly upDown: number };

/**
 * How far above the middle of her face the camera aims, as a fraction of the
 * face's height — so the face sits a little low in the frame, and when it is
 * framed tight it is her chin that goes off the edge first, never her eyes.
 * Her eyes are tucked right under her fringe, at the very top of the face
 * `measureFace` measures, and centred they touched the top of the picture.
 */
const FACE_AIM_LIFT = 0.06;

/** Seconds a framing is held after the last change before easing back to `all`. */
const FOCUS_HOLD_SECONDS = 2.4;
/** What shut the drawing screen does not end the look at the drawing, seconds. */
const DEAF_SECONDS = 0.25;

/**
 * How briskly the camera moves between framings, as an exponential-damping
 * rate (roughly "e-folds per second"). Fast enough that a child tapping
 * through hats is not waiting for the camera, slow enough to read as a move
 * rather than a cut.
 */
const CAMERA_RATE = 5.5;

// --- the turntable ---------------------------------------------------------
//
// The plinth rocks back and forth rather than spinning, so a child never has
// to wait for the front of the character to come round again. Two settings,
// because one of them cannot show a floor-length ponytail at all.

/** The resting rock: half-width in radians, and speed in radians per second. */
const ROCK_AMPLITUDE = 0.55;
const ROCK_RATE = 0.35;

/**
 * How far round the plinth turns while a style that hangs down the back is on
 * show (see `art/models/hair.ts`'s `TRAILING_HAIR_STYLES`).
 *
 * Measured, not guessed. The hair hangs about 0.65 m behind the character's
 * own axis, so at a turn of θ it appears 0.65·sin θ to one side; the widest
 * thing it has to clear is her hands, about 0.5 m out. That needs sin θ > 0.77,
 * so θ > 50°, and the rock below either side of this keeps it there. Turning
 * *this* way (positive, towards the camera's right) also swings the tail away
 * from the pet, which stands at the character's front-right and was half the
 * reason the tail could not be seen.
 */
const TAIL_TURN = 1.1;

/**
 * The rock while turned: narrower, and much brisker.
 *
 * Narrower because the whole 0.5 rad of the default rock either side of
 * {@link TAIL_TURN} would swing the tail back behind the body for part of
 * every cycle. Brisker because the default is *far* too slow to move it: the
 * anchor's peak acceleration under the resting rock is 0.55 × 0.35² × 0.65 ≈
 * 0.04 m/s², against a hair gravity of 16, which deflects the tail by about a
 * twentieth of a degree — invisible. At this rate it is 0.25 × 2.5² × 0.65 ≈
 * 1.0 m/s², and the drive sits close enough under the tail's own pendulum
 * frequency (√(16 / 1.3) ≈ 3.5 rad/s) to be amplified by it. She sways; the
 * tail swishes, which is the entire reason this style exists.
 */
const TAIL_ROCK_AMPLITUDE = 0.25;
const TAIL_ROCK_RATE = 2.5;

/**
 * How briskly the plinth turns between the two, as an exponential-damping rate.
 *
 * This is also the swish: a 1.1 rad turn at this rate starts at about 2.4 rad/s
 * — a character turning to show you something, not a spin — and the tail is
 * thrown out behind it and swings back a couple of times as she settles.
 */
const TURN_RATE = 2.2;

/**
 * The framings that turn the plinth for a trailing style: the ones that show
 * the body at all.
 *
 * `head`, `face` and `pet` are deliberately absent. Those are the close-ups
 * the family asked for — the hat, the eye colour, the pet — and every one of
 * them was tuned against a character facing the camera. A child choosing an
 * eye colour gets a face, not a profile; the turn simply unwinds for a moment
 * and then comes back, which swishes the tail again on the way.
 */
const TAIL_FOCUSES: ReadonlySet<PreviewFocus> = new Set<PreviewFocus>(['all', 'hair', 'body']);

/**
 * How far round the plinth turns to show the backpack, in radians.
 *
 * Nearly all the way round — 126°, against {@link TAIL_TURN}'s 63° — because a
 * backpack is not "partly hidden behind the child" the way a hanging ponytail
 * is, it is *directly* behind her, and the whole of her is in front of it. The
 * one way to look at somebody's bag is to walk round the back of them.
 *
 * It rides the same eased turn the tail does (see {@link CharacterPreview.tailShow}),
 * so the plinth swings there and back rather than cutting, and it is added to
 * that turn rather than replacing it — `backpack` is deliberately not in
 * {@link TAIL_FOCUSES}, so exactly one of the two is ever non-zero.
 */
const BACK_TURN = 2.2;

/** How long each side of a football shirt is shown, seconds. */
const SHIRT_SIDE_SECONDS = 4;
/** …and her back, once a digit of its number is pressed. */
const NUMBER_SECONDS = 8;

// Scratch vectors — `aimCamera` runs every frame and must not allocate.
const SCRATCH_CENTRE = new Vector3();
const SCRATCH_SIZE = new Vector3();
const SCRATCH_TARGET = new Vector3();
const SCRATCH_DESIRED = new Vector3();

/**
 * Straight up the picture, in the stage's frame: square to {@link LOOK_DIRECTION},
 * in its plane with the vertical. What the camera looks *below* by to put the
 * subject in the top of the screen ({@link PreviewWindow.share}).
 */
// flat-ok: the preview stage's own frame — a scene of its own with no planet under it, where up is +Y
const VIEW_UP = new Vector3(0, 1, 0).addScaledVector(LOOK_DIRECTION, -LOOK_DIRECTION.y).normalize();

/**
 * The widest a camera kept close ({@link PreviewWindow.maxReach}) may open its
 * lens, in degrees. Past this a picture bends at its edges more than it frames.
 */
const WIDEST_LENS = 70;

/** Seconds a "just picked something" happy face is held before idling resumes. */
const REACT_SECONDS = 1.2;

/** Seconds a spontaneous idle mood (happy/surprised) is held. */
const MOOD_HOLD_SECONDS = 1.3;

/**
 * **Where on the screen the picture has to fit**, for a stage whose camera
 * is the whole screen and whose buttons sit over the bottom of it — her
 * wardrobe, where the room is the picture (`ui/DressUpScene.ts`). The
 * creator's own canvas never passes one: every pixel of it is picture.
 */
export interface PreviewWindow {
  /**
   * The share of the screen's height, from the top, the subject is framed in;
   * the rest is under the buttons. 1 is all of it.
   */
  readonly share: number;
  /** The lens, in degrees, the camera keeps whenever it can. */
  readonly fov: number;
  /**
   * The furthest the camera may stand from what it frames: a room has walls.
   * Where the fit wants further, it opens its lens instead (up to
   * {@link WIDEST_LENS}) rather than backing through one.
   */
  readonly maxReach: number;
}

/**
 * **Her, on a turntable, and the camera that frames her** — everything of the
 * creator's preview but the canvas it is drawn on.
 *
 * Its own class so the one picture can be drawn two ways and still be the same
 * code (GAME_DESIGN.md's PREVIEW RULE): on a little canvas of its own, by
 * {@link CharacterPreview} (the creator, the face-paint stall), or stood in the
 * park's own scene and framed by the park's own camera (`ui/DressUpScene.ts`,
 * her wardrobe — Jim, 21 Dec 2026: *"the camera should sweep into the player
 * standing in their wardrobe looking out to the camera"*). The framing, the
 * rock, the turn to show a bag or a ponytail and the blinking are this class
 * either way.
 *
 * {@link group} goes in a scene at its parent's origin, the parent turned the
 * way she should face; "in front of her" is the parent's +Z.
 */
export class PreviewStage {
  /** Everything that turns gently on the turntable — plinth, kid, pet. */
  readonly group = new Group();

  private character: Group | null = null;
  private kid: KidHandle | null = null;
  /** She fills the picture here, so her edges are smooth (`art/closeUp.ts`); `null` while nobody is looking. */
  private closeUp: CloseUp | null = new CloseUp();
  private pet: Object3D | null = null;
  /**
   * The worn keyring's swing point — owned by the preview itself, not by the
   * per-choice `character` group, for the same reason `stage` is: `update()`
   * throws the whole character away and rebuilds it on every tap, and a sway
   * that reset to zero on every keystroke would never look like it was
   * swinging. Reparented onto the fresh `kid.keychainAnchor` each rebuild
   * (`Object3D.add` moves an object between parents on its own); cleared
   * first so a keyring that was removed does not linger as a stale child.
   * `entities/WornKeychain.ts` is the real thing's twin — same pivot idea,
   * same sway numbers (`art/models/keychains.ts`'s `KEYCHAIN_SWAY_*`), so the
   * picker does not show a different dangle than the one she walks away with.
   */
  private readonly keychainPivot = new Group();
  private elapsed = 0;
  private disposed = false;
  /** The choice the preview was last asked to show: a chair that lands late rebuilds only this. */
  private latest: PreviewChoice | null = null;
  /** Same accessibility rule the rest of the game's CSS animations follow. */
  private readonly spinsAllowed =
    typeof window === 'undefined' || !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // --- face life: blink timer, idle mood drift, and the "you picked something"
  // reaction. Mirrors `Player.ts`'s own blink state machine so the preview kid
  // and the in-game one feel like the same character. ------------------------
  /** Blinks, on the beat every face in the game shares. */
  private readonly face = createFaceLife((expression) => this.kid?.setExpression(expression));
  private moodTimer = 3 + Math.random() * 3;
  private mood: Expression = 'neutral';
  private moodRemaining = 0;
  /** Elapsed-time deadline until which a fresh choice's happy face holds. */
  private reactUntil = 0;

  // --- camera framing: what the child just changed, and where that is. -------
  /**
   * Where the camera lives when nothing has just changed — `all` for the
   * character creator, `face` for the face-painting stall. See
   * {@link PreviewFraming}.
   *
   * Mutable, not `readonly`: the character creator's tab strip
   * ({@link setResting}) moves this whenever the child switches tabs, so
   * "the whole character" is only ever one tab's resting place among several,
   * not a fact fixed for the screen's whole lifetime the way it still is for
   * the face-painting stall (which never calls {@link setResting} and simply
   * keeps the value {@link PreviewFraming} gave it at construction).
   */
  private resting: PreviewFocus;
  private focus: PreviewFocus;
  /** Elapsed-time deadline after which {@link focus} eases back to {@link resting}. */
  private focusUntil = 0;
  /**
   * Bounding boxes per focus, measured with the turntable held at zero so they
   * are rotation-independent, and re-measured only when the character is
   * rebuilt. `null` means "measured, and there is nothing there" (no pet), so
   * a missing subject is not re-measured every frame.
   *
   * Boxes rather than camera positions: the distance depends on the canvas's
   * live aspect ratio, which changes on rotate and reflow, so it is derived
   * per frame from the box instead of baked in here.
   */
  private readonly boxes = new Map<PreviewFocus, Box3 | null>();
  /** The point the camera is currently looking at — damped towards the target. */
  private readonly aim = new Vector3();
  /** False until the first framing, which snaps rather than swooping in. */
  private framed = false;
  /** {@link measureFace} says once that it found no face, not every frame. */
  private warnedNoFace = false;
  /**
   * What could move or cover her face in the character last built: the hair
   * style, the hat, and whether she is sat in her chair. Skin, eyes, paint and
   * clothes cannot, so a rebuild for any of those keeps {@link faceBox}.
   */
  private lookKey = '';
  /** The last {@link measureFace}, for the look it was measured on. */
  private faceBox: { readonly key: string; readonly box: Box3 | null } | null = null;

  // --- the turntable: how far round it has swung to show hair that hangs
  // down the back, and where it is in its rock. ------------------------------
  /** True while the built style hangs behind the head. See `TAIL_FOCUSES`. */
  private trailingHair = false;
  /** 0 = facing the camera, 1 = turned to {@link TAIL_TURN}. Eased, never cut. */
  private tailShow = 0;
  /** The same, for {@link BACK_TURN} — how far round to show the backpack. */
  private backShow = 0;
  /** The same, for her name on a football shirt; and since when she has had this shirt on. */
  private nameShow = 0;
  private shirtSince = 0;
  /** Until when she stays turned round for the number on her back. */
  private backUntil = 0;
  /**
   * The rock's phase, accumulated rather than read off `elapsed`.
   *
   * It has to be: the rock's *rate* changes with {@link tailShow}, and
   * `sin(elapsed × rate)` would jump the plinth by whole radians the instant
   * the rate moved — which the hair simulation would read as the child's head
   * being flung sideways.
   */
  private rockPhase = 0;

  /**
   * {@link FOCUS_MARGIN} for the resting framing, when the screen wants its own.
   *
   * The face-painting stall's, and only for its resting `face`: there the face
   * *is* the screen (Jim, 19 Dec 2026: "their face should be >50% of the
   * screen"), so it is framed tighter than the creator's Eyes tab frames the
   * same face in a small square. `null` is the table's own value.
   */
  private readonly restingMargin: PreviewMargin | null;
  /**
   * {@link ROCK_AMPLITUDE}, unless the screen asks for less. The face-painting
   * stall does: framed this close, the resting rock's 31° turn swings one
   * cheek — and the design painted on it — round to the edge of her face and
   * the other off the side of the picture.
   */
  private readonly rockAmplitude: number;

  /**
   * @param options.framing what the screen using this preview is for. Defaults
   * to `full` — the whole character — so the character creator, and any future
   * caller that has not thought about it, gets the original behaviour.
   * @param options.margin overrides {@link FOCUS_MARGIN} for that framing — see
   * {@link restingMargin}. One number for both ways, or one across and one
   * up and down.
   * @param options.rock overrides {@link ROCK_AMPLITUDE} — see {@link rockAmplitude}.
   * @param options.plinth whether she stands on the creator's plinth. Yes on a
   * canvas of her own; no in a room, where she stands on its floor.
   */
  constructor(options: { framing?: PreviewFraming; margin?: PreviewMargin; rock?: number; plinth?: boolean } = {}) {
    this.resting = RESTING_FOCUS[options.framing ?? 'full'];
    this.focus = this.resting;
    this.restingMargin = options.margin ?? null;
    this.rockAmplitude = options.rock ?? ROCK_AMPLITUDE;

    if (options.plinth ?? true) {
      // Gallery staging colours (`ART.stageFloor` etc.) exist for exactly this:
      // presenting one character on a plinth, never used in the game world.
      const plinth = new Mesh(new CylinderGeometry(1.05, 1.15, 0.22, 16), toonMaterial(ART.stageFloor));
      plinth.position.y = -0.11;
      this.group.add(plinth);
    }
  }

  /**
   * Rebuilds the kid (+ hat, + pet) from scratch for the given choice, and
   * points the camera at whatever the child just changed.
   *
   * `focus` defaults to the screen's resting framing (see
   * {@link PreviewFraming}) so a caller that does not care — the very first
   * build, or a face-paint screen where every change is on the face anyway —
   * gets what that screen is about, with no camera move at all.
   */
  update(choice: PreviewChoice, focus: PreviewFocus = this.resting): void {
    if (this.latest?.clothes.shirt !== choice.clothes.shirt) this.shirtSince = this.elapsed;
    this.latest = choice;
    // The chair's model is a chunk of its own (`art/models/wheelchair.ts`). The
    // first time she picks one before it is here, she is shown on her feet for
    // the moment it takes, and built again in it when it lands.
    const wantsChair = choice.wheelchair ?? false;
    const chairHere = !wantsChair || WHEELCHAIR_GLB.loaded !== null;
    if (!chairHere) {
      WHEELCHAIR_GLB.load().then(
        () => {
          if (!this.disposed && this.latest === choice) this.update(choice, focus);
        },
        (error: unknown) => console.warn('Land of Good Places: the wheelchair did not load for the preview.', error),
      );
    }
    this.closeUp?.putBack();
    if (this.character) {
      this.group.remove(this.character);
      disposeTree(this.character);
      this.character = null;
      this.kid = null;
      this.pet = null;
    }
    // Everything measured belonged to the character just thrown away — bar the
    // face, which {@link faceBox} keeps while {@link lookKey} says it can.
    this.boxes.clear();
    // Sat in her chair, her head is lower: a different face to frame.
    this.lookKey = `${choice.hairStyle}|${choice.hatId}|${wantsChair && chairHere}`;
    this.focus = focus;
    this.focusUntil = this.elapsed + FOCUS_HOLD_SECONDS;
    if (focus === 'drawing') {
      this.framed = false;
      this.rockPhase = this.tailShow = this.backShow = this.nameShow = 0;
    }
    this.trailingHair = TRAILING_HAIR_STYLES.includes(choice.hairStyle);

    const group = new Group();

    const kid = createKid({
      seasonalHat: false,
      skin: choice.skin,
      hair: choice.hair,
      hairStyle: choice.hairStyle,
      outfit: choice.outfit,
      outfitArms: choice.outfitArms,
      clothes: choice.clothes,
      eyeColour: choice.eye,
      backpackKind: choice.backpack,
      backpackColour: choice.backpackColour,
      shoe: choice.shoesColour,
      shoeKind: choice.shoes,
      wheelchair: wantsChair && chairHere,
    });
    // A fresh choice gets an immediate happy face — the same "it worked!"
    // beat a purchase or a pet pick gets everywhere else in the game — and
    // `reactUntil` keeps `frame()`'s idle blink/mood logic from stepping on
    // it for a moment.
    kid.setExpression('happy');
    this.reactUntil = this.elapsed + REACT_SECONDS;
    this.moodRemaining = 0;
    this.kid = kid;
    group.add(kid.root);

    // Face paint, hat, glasses and keyring — `entities/kidDressing.ts`, the one
    // owner of dressing a kid for a picture of her (the library's books dress
    // their girl with the same call). `choice.hatId` itself is untouched
    // either way: the creator's Hat tab still shows it selected even when the
    // hair hides it; dressing only decides what actually renders.
    // `keychainPivot` is handed over to be emptied and re-hung — see its own
    // doc comment for why it is not part of the per-choice `character` group.
    dressKid(
      kid,
      {
        facePaint: choice.facePaint ?? null,
        hatId: choice.hatId,
        hatColour: choice.hatColour,
        glasses: choice.glasses,
        ...(choice.glassesFrame ? { glassesFrame: choice.glassesFrame } : {}),
        ...(choice.glassesLens ? { glassesLens: choice.glassesLens } : {}),
        keychainId: choice.keychainId,
      },
      this.keychainPivot,
    );

    // The chosen starting pet, stood beside the kid at its own natural scale
    // — the same scale it will actually walk behind the player at in the
    // parade (see `entities/parade/ParadeMember.ts`; nothing there rescales a
    // paradeable thing).
    const pet = shopItem(choice.petId);
    const petAsset = pet ? modelWhenHere(pet) : undefined;
    if (petAsset) {
      petAsset.root.position.set(0.92, 0, 0.32);
      petAsset.root.rotation.y = -0.5;
      group.add(petAsset.root);
      this.pet = petAsset.root;
    }

    this.group.add(group);
    this.character = group;

    // The kid was built at the origin, unturned; the plinth it has just been
    // put on is not. The ponytail simulates in world space, so without this it
    // would spend the next second whipping across from where it thought it was
    // — on every single tap, since every tap rebuilds the character. It also
    // has to happen before `boxFor('hair')` measures the tail, so the framing
    // is taken from a tail at rest rather than one mid-flight.
    kid.resetHair();
  }

  /**
   * Moves where the camera rests once nothing is transiently in focus —
   * what the character creator's tab strip calls on every switch, generalising
   * the PREVIEW RULE's "framed for what it changes" from *the last thing
   * tapped* to *the whole tab currently open* (GAME_DESIGN.md).
   *
   * Deliberately also retargets {@link focus} itself rather than only
   * {@link resting}: nothing about the character changed, so there is nothing
   * for the usual `update()`-driven "hold {@link FOCUS_HOLD_SECONDS}, then
   * ease back" beat to hold *away from* — a tab switch is the new resting
   * place, immediately, not a temporary detour that will ease back to
   * wherever the old tab left it. `aimCamera`'s own damping still carries
   * the actual camera move there smoothly; only the destination jumps.
   */
  setResting(focus: PreviewFocus): void {
    this.resting = focus;
    this.focus = focus;
  }

  /** Her number is being chosen: her back, and it stays round for a while after. */
  showBack(): void {
    this.backUntil = this.elapsed + NUMBER_SECONDS;
    // Her front is what comes next.
    this.shirtSince = this.backUntil - SHIRT_SIDE_SECONDS;
  }

  /** Something was pressed: enough of her drawing close up. Straight back to all that is chosen from. */
  lookUp(): void {
    if (this.focus !== 'drawing' || this.focusUntil - this.elapsed > FOCUS_HOLD_SECONDS - DEAF_SECONDS) return;
    this.focus = this.resting;
    this.framed = false;
  }

  /**
   * One frame of her: the turntable, the hair it swings, the keyring's dangle
   * and her face — everything but the camera ({@link aimCamera}) and the
   * drawing, which belong to whoever is showing her.
   */
  tick(dt: number): void {
    if (this.disposed) return;
    this.elapsed += dt;
    this.updateTurntable(dt);
    // After the turntable, so the simulated ponytail sees this frame's angle:
    // it is driven from the anchor's WORLD position, which is exactly why the
    // hair swishes as the plinth rocks. Free on every other style.
    this.kid?.update(dt);
    // Same two-sine dangle `entities/WornKeychain.ts` drives, off this
    // preview's own clock. Harmless to run with nothing on the pivot — a
    // rotation on an empty `Group` costs a sine and nothing draws.
    this.keychainPivot.rotation.z = Math.sin(this.elapsed * KEYCHAIN_SWAY_Z_RATE) * KEYCHAIN_SWAY_Z;
    this.keychainPivot.rotation.x = Math.sin(this.elapsed * KEYCHAIN_SWAY_X_RATE) * KEYCHAIN_SWAY_X;
    this.updateFace(dt);
    if (this.kid) this.closeUp?.update(this.kid.root);
  }

  /** Whether anybody is looking: put away, she keeps nothing made for being seen close. */
  setSeen(seen: boolean): void {
    if (this.disposed || seen === (this.closeUp !== null)) return;
    this.closeUp?.end();
    this.closeUp = seen ? new CloseUp() : null;
  }

  dispose(): void {
    this.setSeen(false);
    this.disposed = true;
    if (this.character) disposeTree(this.character);
    disposeTree(this.group);
    this.group.removeFromParent();
  }

  // -------------------------------------------------------------- internals

  /**
   * The plinth's angle for this frame: a gentle rock, about a centre that
   * swings round when hair that hangs down the back is being shown.
   *
   * This is the whole fix for "the Swishy Pony is invisible". The tail hangs
   * roughly 0.65 m *behind* a child whose own head is 1.3 m across, so from
   * dead in front it is hidden by her — by her head at the top, her jumper in
   * the middle and her shoes at the bottom, with the pet covering what is
   * left. The camera cannot solve that from the front at any distance. Turning
   * the plinth can, and it costs the other framings nothing, because they turn
   * it straight back.
   *
   * The turn is also the *motion*: a swinging tail is the entire point of the
   * style, and the resting rock is nowhere near brisk enough to move one (see
   * {@link TAIL_ROCK_RATE}).
   */
  /** Shows her back in a football shirt, where her name is, then her front, turn about. */
  private showsName(): boolean {
    if (this.focus !== 'body' || !this.latest || !isFootball(this.latest.clothes.shirt)) return false;
    if (this.elapsed < this.backUntil) return true;
    return (this.elapsed - this.shirtSince) % (2 * SHIRT_SIDE_SECONDS) < SHIRT_SIDE_SECONDS;
  }

  private updateTurntable(dt: number): void {
    const name = this.showsName();
    // Her bag comes off while her name is looked at.
    this.kid?.setJetpackWorn(name);
    this.keychainPivot.visible = !name;
    this.nameShow += ((name ? 1 : 0) - this.nameShow) * (this.spinsAllowed ? 1 - Math.exp(-dt * TURN_RATE) : 1);
    const wanted = this.trailingHair && TAIL_FOCUSES.has(this.focus) ? 1 : 0;
    const wantedBack = this.focus === 'backpack' ? 1 : 0;
    // A player who has asked for reduced motion still gets to see the style —
    // they just get it turned, rather than turning. Same rule the camera
    // follows, and the same rule the rock itself has always followed.
    const blend = this.spinsAllowed ? 1 - Math.exp(-dt * TURN_RATE) : 1;
    this.tailShow += (wanted - this.tailShow) * blend;
    this.backShow += (wantedBack - this.backShow) * blend;

    const amplitude = this.rockAmplitude + (TAIL_ROCK_AMPLITUDE - this.rockAmplitude) * this.tailShow;
    const rate = ROCK_RATE + (TAIL_ROCK_RATE - ROCK_RATE) * this.tailShow;
    if (this.focus !== 'drawing') this.rockPhase += dt * rate;

    this.group.rotation.y =
      TAIL_TURN * this.tailShow +
      BACK_TURN * this.backShow +
      Math.PI * this.nameShow +
      (this.spinsAllowed ? Math.sin(this.rockPhase) * amplitude : 0);
  }

  /**
   * Measures a subtree's bounds with the turntable held at zero.
   *
   * The stage rocks back and forth continuously, so a box measured while it is
   * rotated would be both wider than the subject and different every frame.
   * Zeroing the rotation for the measurement gives a stable box, and
   * {@link aimCamera} rotates the resulting centre back onto the live
   * turntable angle instead.
   */
  private measure(...parts: readonly Object3D[]): Box3 | null {
    if (parts.length === 0) return null;
    return this.atRest((box) => {
      for (const part of parts) box.expandByObject(part);
    });
  }

  /** Fills a fresh box with the turntable held at zero — see {@link measure}. */
  private atRest(fill: (box: Box3) => void): Box3 | null {
    // Measured in the stage's own frame, not the world's: lifted out of
    // whatever it stands in for the moment, so a box measured in a room she
    // stands turned in is the same box as on the creator's canvas, and
    // {@link aimCamera} puts its answer back into the room itself.
    const parent = this.group.parent;
    parent?.remove(this.group);
    const spin = this.group.rotation.y;
    this.group.rotation.y = 0;
    this.group.updateMatrixWorld(true);
    const box = new Box3();
    fill(box);
    this.group.rotation.y = spin;
    parent?.add(this.group);
    this.group.updateMatrixWorld(true);
    return box.isEmpty() ? null : box;
  }

  /**
   * The face: the part of the skull its texture paints the face into, as much
   * of it as can be seen from the front.
   *
   * This used to look for a mesh named `facePatch`, and has found nothing
   * since the player kid's face was baked into the skull's own texture (31 July
   * 2026) — only the NPC crowd still wears a patch, and this preview never
   * builds one. A `null` here quietly falls back to the whole character, so
   * the face-painting stall framed her from head to toe and her face was a
   * small part of its screen (Jim, 19 Dec 2026), and the creator's Eyes tab
   * did not zoom at all.
   *
   * The face window is read off the skull's own UVs rather than from the
   * `spreadX`/`spreadY`/`tilt` that made them: the vertices whose UV lands
   * inside the painted window ({@link FACE_FILL_INSET} in from each edge, the
   * same test `check:baked-face` makes) are exactly the skin the face is on —
   * authored skull or procedural, squash and head tilt included. Every face
   * paint design is drawn inside that window, cheek to cheek.
   *
   * **Then only what shows.** The window runs up under her fringe — a third of
   * its height on the default hair — and framing skin the hair covers would
   * centre the picture on her fringe. So each vertex is looked at from the
   * front, and kept only if no hair on show and nothing worn on the head is
   * in the way. If nothing shows (a hat that covers it all), the whole window
   * is framed rather than nothing.
   */
  private measureFace(kid: KidHandle): Box3 | null {
    const skull = kid.head.getObjectByName('skull');
    if (!(skull instanceof Mesh) || !isBakedFaceMesh(skull)) {
      if (!this.warnedNoFace) {
        this.warnedNoFace = true;
        console.error('CharacterPreview: no baked-face skull to frame — the face framing falls back to the whole character');
      }
      return null;
    }
    const { geometry } = skull;
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    if (!position || !uv) return null;

    // What can hide the face: hair on show, and anything worn on the head.
    // Not the skull — the face is on its front, so it cannot hide itself
    // from a camera in front — and not glasses, which are part of the face.
    const inTheWay: Object3D[] = kid.hairParts.filter((part) => part.mesh.visible).map((part) => part.mesh);
    kid.hatAnchor.traverseVisible((object) => {
      if (object instanceof Mesh) inTheWay.push(object);
    });
    const raycaster = new Raycaster();
    raycaster.far = FACE_SIGHT;
    const eye = new Vector3();
    const seen = (point: Vector3): boolean => {
      if (inTheWay.length === 0) return true;
      raycaster.set(eye.copy(VIEW_DIRECTION).multiplyScalar(FACE_SIGHT).add(point), LOOK_DIRECTION);
      const first = raycaster.intersectObjects(inTheWay, false)[0];
      return !first || first.distance >= FACE_SIGHT - 0.005;
    };

    const low = FACE_FILL_INSET;
    const high = 1 - FACE_FILL_INSET;
    const whole = new Box3();
    const shown = this.atRest((box) => {
      // Every vertex in the window, where it is and whether it shows.
      const points = new Map<number, { readonly at: Vector3; readonly shows: boolean }>();
      for (let i = 0; i < position.count; i += 1) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        if (u < low || u > high || v < low || v > high) continue;
        const at = new Vector3().fromBufferAttribute(position, i).applyMatrix4(skull.matrixWorld);
        const shows = seen(at);
        points.set(i, { at, shows });
        whole.expandByPoint(at);
        if (shows) box.expandByPoint(at);
      }
      // The vertices are a few centimetres apart, so the edge of her fringe
      // lies somewhere along every triangle edge with one end showing and the
      // other hidden. Halving each such edge three times puts it within an
      // eighth of a step — without it, the top of the box sat a whole step
      // below the fringe and framing it cropped the tops of her eyes.
      const index = geometry.getIndex();
      if (!index) return;
      const done = new Set<number>();
      const lo = new Vector3();
      const hi = new Vector3();
      const mid = new Vector3();
      const edge = (a: number, b: number): void => {
        const key = Math.min(a, b) * position.count + Math.max(a, b);
        if (done.has(key)) return;
        done.add(key);
        const pa = points.get(a);
        const pb = points.get(b);
        if (!pa || !pb || pa.shows === pb.shows) return;
        lo.copy(pa.shows ? pa.at : pb.at);
        hi.copy(pa.shows ? pb.at : pa.at);
        for (let step = 0; step < 3; step += 1) {
          mid.lerpVectors(lo, hi, 0.5);
          if (seen(mid)) lo.copy(mid);
          else hi.copy(mid);
        }
        box.expandByPoint(lo);
      };
      for (let t = 0; t + 2 < index.count; t += 3) {
        const a = index.getX(t);
        const b = index.getX(t + 1);
        const c = index.getX(t + 2);
        edge(a, b);
        edge(b, c);
        edge(c, a);
      }
    });
    return shown ?? (whole.isEmpty() ? null : whole);
  }

  /** The bounds of one focus, measured once per character rebuild. */
  private boxFor(focus: PreviewFocus): Box3 | null {
    const cached = this.boxes.get(focus);
    if (cached !== undefined) return cached;

    const kid = this.kid;
    let box: Box3 | null = null;
    if (focus === 'all') {
      box = this.character ? this.measure(this.character) : null;
    } else if (focus === 'pet') {
      box = this.pet ? this.measure(this.pet) : null;
    } else if (kid) {
      if (focus === 'head') {
        // The hat is parented to `hatAnchor`, which lives under `head`, so a
        // tall hat is inside this box for free — which is the whole point:
        // the framing cannot crop a hat it measured.
        box = this.measure(kid.head);
      } else if (focus === 'hair') {
        // The head, so a hair colour is still framed on a face rather than on
        // a floating cap — plus every hair mesh actually on show. That second
        // part matters for exactly one style: the floor-length ponytail's
        // segments hang off the model **root**, not off the head, so a hair
        // framing measured from `kid.head` alone would crop 1.3 m of the very
        // thing being chosen. Hidden parts are skipped because `expandByObject`
        // does not check visibility, and a spiky style under a hat would
        // otherwise be framed around spikes nobody can see.
        box = this.measure(
          kid.head,
          ...kid.hairParts.filter((part) => part.mesh.visible).map((part) => part.mesh),
        );
      } else if (focus === 'backpack') {
        // Only the parts on show: the shapes she did not pick are hidden, not
        // absent, and `expandByObject` does not check visibility — a box drawn
        // round all five would frame a RiPika head nobody can see.
        //
        // Plus the keychain pivot, when a keyring is worn: `keyringAnchor` is a
        // sibling of the bag parts under `body` (`art/models/backpacks.ts`),
        // not a descendant of any one of them, so `expandByObject` on the bag
        // alone would never see a dangling keyring and the keychain stall's own
        // picker would crop the very thing it exists to show.
        box = this.measure(
          ...kid.backpackParts.filter((part) => part.mesh.visible).map((part) => part.mesh),
          ...(this.keychainPivot.children.length > 0 ? [this.keychainPivot] : []),
        );
      } else if (focus === 'face') {
        // Kept across rebuilds while nothing that could cover her face has
        // changed: the face-paint screen rebuilds her on every design hovered,
        // and the look-from-the-front in `measureFace` is a few hundred rays.
        const cached = this.faceBox;
        if (cached && cached.key === this.lookKey) {
          box = cached.box;
        } else {
          const { closeUp } = this;
          box = closeUp ? closeUp.asBuilt(() => this.measureFace(kid)) : this.measureFace(kid);
          this.faceBox = { key: this.lookKey, box };
        }
      } else if (focus === 'feet') {
        // Both legs unconditionally, not `kid.shoeParts` alone: they carry the
        // foot blob itself, which *is* the whole shoe for `'plain'` — a kind
        // with no extra parts of its own to measure, unlike every other one.
        // The extra parts on top are still filtered by visibility, same as
        // `backpack` above, so a hidden RiPika toe cap never widens the box.
        box = this.measure(
          kid.limbs.leftLeg,
          kid.limbs.rightLeg,
          ...kid.shoeParts.filter((part) => part.mesh.visible).map((part) => part.mesh),
        );
      } else {
        // Clothes: the jumper and the limbs, deliberately NOT the head. The
        // hair bunches are wider than the kid's outstretched hands, so any box
        // containing the head is as wide as the whole character and "clothes
        // colour" would barely zoom at all.
        const torso = kid.root.getObjectByName('torso');
        if (focus === 'drawing' && torso) {
          box = this.atRest((drawn) => {
            for (const side of [-1, 1]) {
              for (const y of [DRAWN.top, DRAWN.top - DRAWN.high]) drawn.expandByPoint(torso.localToWorld(new Vector3((side * DRAWN.wide) / 2 / TORSO.x, y - TORSO.y, DRAWN.front)));
            }
          });
          this.boxes.set(focus, box);
          return box;
        }
        box = this.measure(
          ...(torso ? [torso] : []),
          kid.limbs.leftArm,
          kid.limbs.rightArm,
          kid.limbs.leftLeg,
          kid.limbs.rightLeg,
        );
      }
    }

    this.boxes.set(focus, box);
    return box;
  }

  /**
   * Moves the camera towards whatever is currently in focus, then eases back
   * to the whole character once the moment has passed.
   *
   * Distance is *fitted to the box* rather than hand-tuned per focus, which is
   * what makes "the whole hat must be visible" true by construction instead of
   * true until somebody adds a taller hat. The two terms are the standard box
   * fit: how far back the tallest/widest half-extent has to be to fall inside
   * the frustum, plus the box's own half-depth, since the near face of the box
   * is what actually has to clear the frame edge.
   *
   * `camera` is whoever is drawing her: the creator's own, or the park's
   * (`ui/DressUpScene.ts`). `window`, when the picture is not the whole screen
   * — see {@link PreviewWindow}; without one the fit is exactly the creator's.
   */
  aimCamera(camera: PerspectiveCamera, dt: number, window?: PreviewWindow): void {
    if (this.focus !== this.resting && this.elapsed >= this.focusUntil) this.focus = this.resting;

    const box = this.boxFor(this.focus) ?? this.boxFor('all');
    if (!box) return;

    const centre = box.getCenter(SCRATCH_CENTRE);
    const size = box.getSize(SCRATCH_SIZE);
    const margin =
      this.focus === this.resting && this.restingMargin !== null ? this.restingMargin : FOCUS_MARGIN[this.focus];
    const across = typeof margin === 'number' ? margin : margin.across;
    const upDown = typeof margin === 'number' ? margin : margin.upDown;
    // Only the top `share` of the picture is hers to fill; the fit is the
    // same fit, through the part of the lens that band is.
    const share = window?.share ?? 1;
    const fitAt = (tanVertical: number): number =>
      Math.max(
        (size.y / 2 / (tanVertical * share) + size.z / 2) * upDown,
        (size.x / 2 / (tanVertical * camera.aspect) + size.z / 2) * across,
      );
    let fov = window?.fov ?? camera.fov;
    let tanVertical = Math.tan((fov * Math.PI) / 360);
    let distance = fitAt(tanVertical);
    if (window && distance > window.maxReach) {
      // Kept close by the room: the lens that fits her from there, each way.
      const lensFor = (half: number, scale: number, spare: number): number => {
        const room = window.maxReach / spare - size.z / 2;
        return room > 0 ? half / (scale * room) : Number.POSITIVE_INFINITY;
      };
      tanVertical = Math.min(
        Math.tan((WIDEST_LENS * Math.PI) / 360),
        Math.max(tanVertical, lensFor(size.y / 2, share, upDown), lensFor(size.x / 2, camera.aspect, across)),
      );
      fov = (Math.atan(tanVertical) * 360) / Math.PI;
      distance = fitAt(tanVertical);
    }

    // Put the (turntable-independent) centre back onto the live turntable, so
    // the camera tracks a pet that is currently swinging round to one side.
    const spin = this.group.rotation.y;
    const cos = Math.cos(spin);
    const sin = Math.sin(spin);
    const target = SCRATCH_TARGET.set(
      centre.x * cos + centre.z * sin,
      centre.y + size.y * (this.focus === 'face' ? FACE_AIM_LIFT : 0),
      -centre.x * sin + centre.z * cos,
    );
    const desired = SCRATCH_DESIRED.copy(VIEW_DIRECTION).multiplyScalar(distance).add(target);
    // Her in the middle of the free band at the top, not of the screen: look
    // below her by as far as that band's middle is above the screen's.
    if (share < 1) target.addScaledVector(VIEW_UP, -distance * (1 - share) * tanVertical);
    // Into the scene she stands in: the creator's own is the identity.
    const parent = this.group.parent;
    if (parent) {
      parent.updateWorldMatrix(true, false);
      target.applyMatrix4(parent.matrixWorld);
      desired.applyMatrix4(parent.matrixWorld);
    }

    // Frame-rate independent exponential damping. The first framing snaps, so
    // the screen opens on the character rather than flying in at it; so does
    // every framing when the player has asked for reduced motion.
    const blend = this.framed && this.spinsAllowed ? 1 - Math.exp(-dt * CAMERA_RATE) : 1;
    this.framed = true;
    camera.position.lerp(desired, blend);
    this.aim.lerp(target, blend);
    if (window) {
      const lens = camera.fov + (fov - camera.fov) * blend;
      if (lens !== camera.fov) {
        camera.fov = lens;
        camera.updateProjectionMatrix();
      }
    }
    camera.lookAt(this.aim);
  }

  /**
   * Blinks on an irregular timer, drifts through a happy or surprised look
   * every few seconds while idle, and holds a happy face for a moment right
   * after a fresh choice (see {@link update}'s `reactUntil`).
   *
   * Same layering `Player.ts`'s `animate()` uses: a resting expression, with
   * a blink punched through it on transition only, since `setExpression` is a
   * texture re-upload and must never be called every frame.
   */
  private updateFace(dt: number): void {
    const kid = this.kid;
    if (!kid) return;

    const reacting = this.elapsed < this.reactUntil;
    if (!reacting) {
      if (this.moodRemaining > 0) {
        this.moodRemaining -= dt;
      } else {
        this.moodTimer -= dt;
        if (this.moodTimer <= 0) {
          this.moodTimer = 4 + Math.random() * 5;
          this.mood = Math.random() < 0.5 ? 'happy' : 'surprised';
          this.moodRemaining = MOOD_HOLD_SECONDS;
        }
      }
    }

    // The mood is this preview's own; the blink and the only-swap-on-a-change
    // rule are everybody's — see `art/style/faceLife.ts`.
    const resting: Expression = reacting ? 'happy' : this.moodRemaining > 0 ? this.mood : 'neutral';
    this.face.update(dt, resting);
  }
}

/**
 * **The creator's preview on a canvas of its own** — a {@link PreviewStage} on
 * its plinth, with its own little scene, lights, camera and renderer.
 */
export class CharacterPreview {
  readonly canvas: HTMLCanvasElement;

  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly arrivals: Arrivals;
  private readonly camera: PerspectiveCamera;
  private readonly stage: PreviewStage;
  private rafHandle: number | null = null;
  private lastTime = 0;
  private disposed = false;

  /** See {@link PreviewStage}'s constructor for the options. */
  constructor(options: { framing?: PreviewFraming; margin?: PreviewMargin; rock?: number } = {}) {
    this.stage = new PreviewStage(options);

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'charcreate-preview-canvas';

    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(pixelRatioCap());
    this.renderer.outputColorSpace = SRGBColorSpace;
    // Same choice as the main `Engine`: neutral tone mapping keeps the toy
    // colours saturated instead of rolling them off towards white.
    this.renderer.toneMapping = NeutralToneMapping;

    this.camera = new PerspectiveCamera(30, 1, 0.1, 30);
    this.camera.position.set(0, 1.32, 4.3);
    this.camera.lookAt(0, 1.02, 0);

    this.arrivals = new Arrivals(this.renderer, this.scene, () => this.camera);
    this.scene.add(this.stage.group);

    // Same three-light rig as the park (`world/DayNight.ts`): a hemisphere
    // fill, a warm key, and a cool opposite fill — the toon ramp needs a real
    // directional light to band against, an ambient-only rig looks flat.
    this.scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.grass, 1.15));
    const key = new DirectionalLight(PALETTE.sunDay, 2.0);
    key.position.set(2.4, 3.6, 2.8);
    this.scene.add(key);
    const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.5);
    fill.position.set(-2.6, 1.8, -1.6);
    this.scene.add(fill);

    this.resize(320, 320);
    this.rafHandle = requestAnimationFrame(this.frame);
  }

  /** Call whenever the canvas's CSS box changes size. */
  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** See {@link PreviewStage.update}. */
  update(choice: PreviewChoice, focus?: PreviewFocus): void {
    this.stage.update(choice, focus);
  }

  /** See {@link PreviewStage.lookUp}. */
  lookUp(): void {
    this.stage.lookUp();
  }

  /** See {@link PreviewStage.showBack}. */
  showBack(): void {
    this.stage.showBack();
  }

  /** See {@link PreviewStage.setResting}. */
  setResting(focus: PreviewFocus): void {
    this.stage.setResting(focus);
  }

  /**
   * Starts or stops the render loop.
   *
   * The character creator never needs this: it is disposed for good the moment
   * the game starts. A preview that lives inside the park does — the
   * face-painting stall's picker is built once and opened many times, and a
   * second WebGL context quietly rendering a kid on a plinth behind the park
   * for the whole session is a real cost for something nobody is looking at.
   *
   * Pausing rather than disposing and rebuilding, because a child opening and
   * closing the stall a dozen times would otherwise create a dozen WebGL
   * contexts, and browsers cap how many may be alive at once.
   */
  setRunning(running: boolean): void {
    if (this.disposed) return;
    this.stage.setSeen(running);
    if (running) {
      if (this.rafHandle !== null) return;
      // Drop the stale timestamp: `frame` would otherwise measure `dt` from
      // whenever the loop was last paused, and hand a clamped-but-still-large
      // step to the ponytail simulation on the first frame back.
      this.lastTime = 0;
      this.rafHandle = requestAnimationFrame(this.frame);
      return;
    }
    if (this.rafHandle === null) return;
    cancelAnimationFrame(this.rafHandle);
    this.rafHandle = null;
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafHandle !== null) cancelAnimationFrame(this.rafHandle);
    this.rafHandle = null;
    this.arrivals.dispose();
    this.stage.dispose();
    this.renderer.dispose();
  }

  private readonly frame = (time: number): void => {
    if (this.disposed) return;
    const dt = this.lastTime ? Math.min(0.1, (time - this.lastTime) / 1000) : 0;
    this.lastTime = time;
    this.stage.tick(dt);
    this.stage.aimCamera(this.camera, dt);
    this.arrivals.update(dt);
    renderInked(this.renderer, this.scene, this.camera);
    this.rafHandle = requestAnimationFrame(this.frame);
  };
}
