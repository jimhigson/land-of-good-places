import {
  Color,
  Euler,
  LinearMipmapLinearFilter,
  Matrix4,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Group,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { PALETTE } from '../../../core/palette';
import { smoothstep } from '../../../core/mathUtils';
import { KID_HAND_DROP, KID_HAND_RADIUS, KID_HEAD_HEIGHT, KID_HIP_HEIGHT } from '../../../art/models/kid';
import {
  createTvRemote,
  TV_REMOTE_GRIP_Z,
  TV_REMOTE_KEY_PROUD,
  TV_REMOTE_LENGTH,
  TV_REMOTE_PRESS_DEPTH,
  TV_REMOTE_THICK,
  TV_REMOTE_WIDTH,
  type TvRemoteButtonId,
  type TvRemoteHandle,
} from '../../../art/models/tvRemote';
import { lightUp } from '../../../core/rainbowBand';
import type { Player, RideHolder } from '../../../entities/Player';
import type { PetTablePlace } from '../../../entities/parade/ParadeMember';
import type { PlayerControls } from '../../../core/input/PlayerControls';
import { highlightObject, type HighlightTarget } from '../../highlight';
import type { ModelThing } from '../../../ui/thingIcon';
import type { InteractZone } from '../../interact';
import type { Actor } from '../../players';
import type { ScreenBox, TvLayout, TvSubtitleModel } from '../../../ui/TvSubtitles';
import { rug, sofa, sofaPlan, SOFA_SEAT_TOP } from '../dressing';
import type { HotelProps } from '../place';
import { SUITE, SUITE_PARTITION_HALF } from '../layout';
import { discoverSecret } from '../../../state';
import { createAxolotlShow } from './axolotlShow';
import { createKeebKerbShow } from './keebKerbShow';
import { createParkTourShow } from './parkTourShow';
import type { ParkView, TvCue, TvShow, TvShowId } from './shows';
import { createBigTv, OFF_SCREEN, TV_HALF_X, TV_HALF_Z, TV_OUTLINE, TV_SCREEN_HEIGHT, TV_SCREEN_WIDTH, TV_SCREEN_Y, TV_SCREEN_Z, TV_TOP } from './tvSet';
import { notToon } from '../../../art/style/notToon';

/**
 * **Sitting down to watch telly in the suite** — Jim, 20 Dec 2026: *"In the
 * hotel room, you should be able to sit down and watch a large TV."*
 *
 * The lounge's east half has been bare floor since the suite grew half as big
 * again (19 Dec 2026), so that is where this goes: the big telly
 * (`tvSet.ts`) on its bench against the hall wall, which is the lounge wall
 * the park's camera looks straight at, and a sofa across the rug facing it.
 * Tap the sofa and "Watch TV": she climbs on, sits with her feet dangling
 * (it is a grown-up's sofa) with the remote held up in her hand, her pets
 * walk over and sit in a row on the floor in front of the telly, the view
 * sweeps in behind her eyes (`Game.sweepView`, the RideGlide), and the telly
 * comes on. The remote is a real one, in the world (Jim, 20 Dec 2026: *"a 3d
 * remote control held in the actual player's hand, with three buttons on
 * it"*): she holds it up as she sits, and as the view arrives it floats out
 * of her hand to the bottom corner of the screen, out of the picture's way
 * (Jim, 21 Dec 2026: *"move the remote to the side and put it at the bottom
 * of the display"*). Tap a picture button for its show, or the red one to
 * get up — or move the highlight with up and down and press it, or step
 * aside. Her pets hop on the shows' punchlines (`TvShow.takeCue`).
 *
 * Everything here is one owner for one thing: where the telly and the sofa
 * stand (the constants below, which the solids, the zone, the seat and the
 * camera all read), how she sits, and what is on.
 *
 * ## What is on, and how it gets on the glass
 *
 * Each show (`shows.ts`) draws itself into one render target on the game's
 * own renderer, a couple of dozen times a second, and the screen shows that
 * target. The target is flagged as the kind three draws **exactly as it
 * draws the screen** (`isXRRenderTarget`, sRGB, tone mapped) — so a show
 * drawn with the park's own materials (the park tour) needs no second set of
 * shader programs, and what is on the telly is the same colour as the world
 * round it. Its storage is plain RGBA8, so the bytes the shader writes are
 * the bytes the screen shows: {@link screenMaterial} passes them straight
 * through, unlit and untouched.
 */

/** Where the telly stands, the suite's local metres: mid-way along the lounge's east half, backed on the hall wall. */
export const SUITE_TV_X = 14.5;
/**
 * How far the bench's ink hull stands off the wall behind it. Clear air, not a
 * whisker: a hull a few millimetres off the wall's face is one plane with it
 * as far as the depth buffer can tell, and flickers (ART_DIRECTION, "two
 * surfaces in the same plane"). At 0.02 m with no {@link TV_OUTLINE} in the
 * sum, the hull sat exactly in the wall's face — `check:coplanar` caught it.
 */
const TV_WALL_GAP = 0.03;
/** The hall partition's lounge face, the gap, the bench's ink, then half the bench. */
export const SUITE_TV_Z = 1.7 + SUITE_PARTITION_HALF + TV_WALL_GAP + TV_OUTLINE + TV_HALF_Z;
/** The sofa, facing it across the rug — a comfy telly distance for a 2.9 m screen. */
export const SUITE_TV_SOFA_X = SUITE_TV_X;
export const SUITE_TV_SOFA_Z = SUITE_TV_Z + 4.4;
const SOFA_WIDTH = 3.2;
/** The sofa faces −Z, at the telly. */
const SOFA_SPIN = Math.PI;
/** Her facing on it: the same way, as `Player.facing` reads a yaw. */
const SEATED_FACING = Math.PI;

/**
 * Where on the seat she sits, forward of the sofa's middle, metres — so her
 * backpack meets the backrest rather than going through it.
 */
const SEAT_FORWARD = 0.18;

/** Two children sat side by side: each this far from the sofa's middle, metres. */
const SIT_APART = 0.72;

/**
 * Her root's height sat on the sofa: her hips (`KID_HIP_HEIGHT` above her
 * root, in the `'listening'` posture) on the cushion. The seat is higher than
 * her hips, so her feet dangle — a small child on a grown-up's sofa.
 */
const SEATED_ROOT_Y = SOFA_SEAT_TOP - KID_HIP_HEIGHT;
/** Her eyes above her root: a little under the middle of her head. */
const KID_EYE_HEIGHT = KID_HEAD_HEIGHT - 0.06;

/** Where she stands to sit down, and is put down getting up: in front of the sofa. */
const STAND_Z = SUITE_TV_SOFA_Z - sofaPlan(SOFA_WIDTH).halfZ - 0.95;

/** The picture's size in pixels — 16:9, a little more than it ever covers on screen. */
const PICTURE_WIDTH = 1024;
const PICTURE_HEIGHT = 576;
/** How often the picture is redrawn: telly speed, not game speed. */
const PICTURE_FPS = 24;
/** Seconds for the picture to come up when the set is switched on, or changed over. */
const WARM_UP_SECONDS = 0.6;

/**
 * Her comfy view is **from just over her head, set back behind it**, sat on
 * the sofa: the telly big at the top, her pets sat in a row on the floor in
 * front of it, and the remote in her hand. Over her shoulder was tried first
 * (screenshots, 20 Dec): a chibi head is half her height and her hat is a
 * metre across, so from anywhere behind her the hat took a third of the frame
 * and her name label sat on the picture. So the view goes in to her eyes the
 * way every first-person ride's does (`Game.sweepView`'s `'to'`), and she and
 * her balloons dissolve as it arrives (`watchFade.ts`) — all but the hand
 * holding the remote. You see her sit down, then you are watching.
 *
 * **Raised** ({@link VIEW_RISE}) because her pets are as tall as she is to the
 * eyes — a pet's head is level with hers — so from her eyes any pet between
 * her and the telly is in the middle of the picture. Jim, 21 Dec 2026: *"it is
 * ok if the pets go in front of the tv a bit, don't shrink them, just don't
 * make them completely obscure it, like 10% coverage is fine most of the time
 * and 20% when they get excited"*. From this high the row's heads come to the
 * bottom of the picture; the numbers are measured on screen (PR #1006).
 *
 * **Set back**, and further the wider the window ({@link viewBack}): on a
 * window wider than tall — fitted by its height — further back the telly and
 * the row of pets in front of it stack into a wide picture. On a phone held
 * upright — fitted by its width — the telly fills the width from anywhere.
 * Her head is faded out, so the view still is hers. (Set when the remote was
 * framed with them in her hand; it is in the screen's corner now, out of the
 * fit — {@link SuiteTv.fitRemoteToCorner}.)
 */
const VIEW_RISE = 1.1;
/** Set back this far on a window this tall (width over height) or taller… */
const VIEW_BACK_TALL = 0.6;
const TALL_ASPECT = 0.5;
/** …and this far on one this wide or wider; in between, in between. */
const VIEW_BACK_WIDE = 2.2;
const WIDE_ASPECT = 1.6;
/** Her eyes, raised: the view before it is set back. */
const VIEW_FROM = new Vector3(SUITE_TV_SOFA_X, SEATED_ROOT_Y + KID_EYE_HEIGHT + VIEW_RISE, SUITE_TV_SOFA_Z - SEAT_FORWARD);

/** How far behind her eyes the view stands, for a window of this shape (width over height). */
function viewBack(aspect: number): number {
  const wide = Math.min(1, Math.max(0, (aspect - TALL_ASPECT) / (WIDE_ASPECT - TALL_ASPECT)));
  return VIEW_BACK_TALL + (VIEW_BACK_WIDE - VIEW_BACK_TALL) * wide;
}
/** The glass's four corners, the suite's local metres: what the view is fitted to. */
const SCREEN_CORNERS: readonly Vector3[] = [-1, 1].flatMap((across) =>
  [-1, 1].map(
    (upDown) =>
      new Vector3(
        SUITE_TV_X + (across * TV_SCREEN_WIDTH) / 2,
        TV_SCREEN_Y + (upDown * TV_SCREEN_HEIGHT) / 2,
        SUITE_TV_Z + TV_SCREEN_Z,
      ),
  ),
);
const SCREEN_CENTRE = new Vector3(SUITE_TV_X, TV_SCREEN_Y, SUITE_TV_Z + TV_SCREEN_Z);
/**
 * **How much of the window the telly and her pets fill** — Jim, 20 Dec 2026,
 * on a phone: the telly should take up most of the screen, either way up.
 * With her pets on the floor in front of it, the two are fitted together to
 * the part of the window the subtitles and the remote leave
 * ({@link SuiteTv.frameIn}), filling this much of it across or up-and-down,
 * whichever runs out first, and centred in it.
 */
const PICTURE_FILL = 0.94;
/**
 * Rounds of measure-and-correct in {@link SuiteTv.fit}. Ten was not enough on
 * a phone held upright, looking down from over her head at a remote close
 * under the lens: it stopped with the picture short of the width and the
 * open top of the room showing over it. Forty is still under a millisecond.
 */
const FIT_ROUNDS = 40;
/**
 * The lens the fit may choose, as tangents of half its upright angle: never
 * narrower than 6° nor wider than 100°. A round that overshoots (a point of
 * the frame far off to one side, near the lens) is held to these rather than
 * flung out to a fish-eye the next round cannot climb back from.
 */
const MIN_TAN_HALF = Math.tan((6 * Math.PI) / 360);
const MAX_TAN_HALF = Math.tan((100 * Math.PI) / 360);

/**
 * **Her pets' row**, on the floor between her and the telly, facing it — at
 * their real size (Jim, 21 Dec 2026: *"don't shrink them"*). This far in front
 * of her eyes, so from {@link VIEW_RISE} their heads come to the picture's
 * bottom edge.
 */
const PET_ROW_AHEAD = 2.0;
/**
 * Clear floor between two pets in the row, metres, past their solid bodies
 * (`Parade.petBodyRadii`). Pets are solid to each other: spaced closer, the
 * second walks up onto the first (21 Dec: RiPika stood 0.56 m up on the
 * teddy's body, its head over a third of the picture).
 */
const PET_GAP = 0.1;
/** Places for this many: the parade's whole visible line. */
const PET_ROW_MAX = 8;
/**
 * **How high they jump on a big moment**, metres: lower than her copycat hop
 * (0.42), which at the top of the jump put a row of heads a fifth of the way
 * up the picture. This is the 20% Jim allowed when they get excited.
 */
const CHEER_HOP = 0.22;
/**
 * Seconds after she sits before her pets are sent to their row. The deep link
 * puts her on the sofa the moment it teleports her into the suite, and the
 * parade brings her line after her on its next frame
 * (`Parade.catchUpAfterTeleport`) — skipping any pet already sent to a place,
 * which would then be left behind in the park walking to it. A moment's wait
 * lets her line arrive first; in play it is the pets noticing she has sat down.
 */
const PETS_COME_AFTER = 0.3;

/**
 * **The remote is half as big again as a real one** — a chibi child's things
 * are (her hat is a metre across). This is its size in her hand, as she sits
 * and the view sweeps in; in the screen's corner it is the size the layout
 * gives it (`TvSubtitles.tvLayout`).
 */
const REMOTE_SCALE = 1.5;
const REMOTE_SIZE = new Vector3(REMOTE_SCALE, REMOTE_SCALE, REMOTE_SCALE);
/**
 * **Her fist, in the remote's own frame** (scaled, metres): under its bottom
 * end, the way a remote is held — the fist's top against the remote's back,
 * less a little so the fist closes round it.
 */
const REMOTE_HAND = new Vector3(
  0,
  -(TV_REMOTE_THICK * REMOTE_SCALE + KID_HAND_RADIUS * 0.8),
  TV_REMOTE_GRIP_Z * REMOTE_SCALE,
);
/**
 * And tipped up — its top end raised, pointed at the telly, its face turned
 * this far (radians) from flat towards the view — so the pictures on its
 * buttons are there to be seen and pressed, not edge on. Her facing is −Z, so
 * the tip is about +X.
 */
const REMOTE_TILT = 0.95;
const REMOTE_TURN = new Quaternion().setFromEuler(new Euler(REMOTE_TILT, 0, 0));
/**
 * **The remote in the screen's corner** ({@link SuiteTv.fitRemoteToCorner}):
 * stood up facing her — square on to her eye, not to the middle of the view,
 * or out in the corner the lens shows its side and it comes out squat — with
 * its top tipped back this far (radians), the way a remote held up to a
 * telly is, so it reads as a thing in a hand and not a picture of one.
 */
const CORNER_LEAN = 0.35;
const CORNER_TURN = new Quaternion().setFromEuler(new Euler(Math.PI / 2 - CORNER_LEAN, 0, 0));
/**
 * How far in front of the view it is put, metres, and sized down to suit:
 * nearer than anything else in the room in that corner (the view stands in
 * the air over the back of the sofa), so nothing is ever drawn over it.
 */
const CORNER_DISTANCE = 0.6;
/** The way a lens looks, in its own frame. */
const LENS_FORWARD = new Vector3(0, 0, -1);
/** Rounds of measure-and-correct to fit it in its box; it is near enough a straight line, so few. */
const CORNER_ROUNDS = 8;
/** Seconds for it to float from her hand to its corner as the view arrives. */
const REMOTE_TO_CORNER_SECONDS = 0.45;
/** The remote's eight corners, its own metres (`tvRemote.ts`'s frame): what is fitted into the corner's box. */
const REMOTE_CORNERS: readonly Vector3[] = [-TV_REMOTE_WIDTH / 2, TV_REMOTE_WIDTH / 2].flatMap((x) =>
  [-TV_REMOTE_THICK, TV_REMOTE_KEY_PROUD].flatMap((y) =>
    [-TV_REMOTE_LENGTH / 2, TV_REMOTE_LENGTH / 2].map((z) => new Vector3(x, y, z)),
  ),
);

/** A press: down in this long, back up in this long, and the rainbow's flash this long (the HIGHLIGHT RULE's half second). */
const PRESS_DOWN = 0.08;
const PRESS_UP = 0.22;
const FLASH_SECONDS = 0.5;
/** How much the rainbow swells at the top of its flash. */
const FLASH_SWELL = 0.35;
/** The telly-off button: seconds from its press to her getting up, so the press is seen. */
const OFF_DELAY = 0.22;
/** All of the window: before the subtitles have said where everything goes. */
const WHOLE_WINDOW: ScreenBox = { left: 0, top: 0, right: 1, bottom: 1 };

/** One show on the remote: what it is, and how it is made. */
interface Channel {
  readonly id: TvShowId;
  /** Drawn from the real park, which must be in the scene to warm or draw it. */
  readonly park: boolean;
  make(tv: SuiteTv): TvShow;
}

/** The shows on the remote, in its order — its buttons' left to right, and the keys 1, 2 and 3. */
const CHANNELS: readonly Channel[] = [
  { id: 'axolotls', park: false, make: () => createAxolotlShow() },
  { id: 'parkTour', park: true, make: (tv) => createParkTourShow(() => tv.parkView) },
  { id: 'keebKerb', park: false, make: () => createKeebKerbShow() },
];

/** The keys for the channels, by `KeyboardEvent.code`: the number row's and the keypad's, in {@link CHANNELS}' order. */
const CHANNEL_KEYS: readonly (readonly string[])[] = [
  ['Digit1', 'Numpad1'],
  ['Digit2', 'Numpad2'],
  ['Digit3', 'Numpad3'],
];

/**
 * **Up and down on the remote** — Jim, 21 Dec 2026: *"while watching tv, up
 * and down controller/keyboard input should change the button on the
 * remote, and hitting the action button should change channel"*. The
 * movement input (stick, d-pad, arrow keys, W/S, merged by `InputSystem`)
 * moves the highlighted button one step per push: a push past
 * {@link STEER_FIRE} moves it, and it must come back inside
 * {@link STEER_REARM} before the next push counts (the Cute-o-dex's and the
 * book reader's numbers), so a stick never skips a button. Held, it steps on
 * again after {@link STEER_REPEAT_AFTER} and then every
 * {@link STEER_REPEAT_EVERY}.
 */
const STEER_FIRE = 0.6;
const STEER_REARM = 0.3;
const STEER_REPEAT_AFTER = 0.5;
const STEER_REPEAT_EVERY = 0.3;

/** Her pets, as the telly asks them to come and watch: the parade, through the hotel (`PetParadeLink`). */
export interface TvPets {
  /** Her pets to these places, in line order; returns how many went. */
  sendPetsToTable(places: readonly PetTablePlace[]): number;
  /** Each one's solid radius, in line order. */
  petBodyRadii(): readonly number[];
  /** Everybody back into the line. */
  callPetsBackFromTable(): void;
  /** The ones at their places react: a hop no higher than `hopHeight`, or a happy face. */
  cheerPetsAtPlaces(kind: TvCue, hopHeight: number): number;
}

/** What `Game` is told when she sits down to watch, and `null` when she gets up. */
export interface TvWatch {
  /** The view to sweep to. */
  readonly camera: PerspectiveCamera;
  /** What is said on the telly: for the subtitles. */
  readonly subtitles: TvSubtitleModel;
  /** Cut straight to the view rather than sweeping — behind an iris already (the deep link). The view is her eyes: hide her. */
  readonly instant: boolean;
  /** Fits the view so the telly and her pets fill the layout's `clear` box, and the remote its corner. */
  frameIn(layout: TvLayout): void;
  /** Each frame: the view has arrived at the telly (true), or is still on its way — the remote goes to its corner once it has. */
  viewArrived(arrived: boolean): void;
  /** A tap at this point of the window (−1..1 each way, up positive): true if it pressed one of the remote's buttons. */
  tap(ndcX: number, ndcY: number, by?: Player): boolean;
  /** The mouse is over this point of the window, or has gone (`null`). */
  hover(point: { readonly ndcX: number; readonly ndcY: number } | null): void;
  /** True while the mouse is over one of the remote's buttons: the cursor is a pointer (the HIGHLIGHT RULE). */
  pointing(): boolean;
  /** E, Enter or the pad's X (`InteractRouter`'s claim): presses the highlighted button, as A and Space do in {@link SuiteTv.update}. */
  pressFocused(by?: Player): void;
  /** The parts of her kept whole while the rest of her dissolves: the remote, while it is still in her hand. */
  keep(): readonly Object3D[];
}

/**
 * Where along the row each of her line sits, metres from the row's middle,
 * from their solid radii in line order: the first in the middle, the next
 * either side of it, outwards, each {@link PET_GAP} clear of its neighbour —
 * and the whole row then centred under the picture.
 */
export function petRowOffsets(radii: readonly number[]): number[] {
  const offsets: number[] = [];
  let left = 0;
  let right = 0;
  radii.forEach((radius, slot) => {
    if (slot === 0) {
      offsets.push(0);
      left = -radius;
      right = radius;
    } else if (slot % 2 === 1) {
      offsets.push(left - PET_GAP - radius);
      left -= PET_GAP + 2 * radius;
    } else {
      offsets.push(right + PET_GAP + radius);
      right += PET_GAP + 2 * radius;
    }
  });
  const middle = (left + right) / 2;
  return offsets.map((offset) => offset - middle);
}


/** The Watch TV chip is a picture of the telly itself (`ui/thingIcon.ts`), as `tvSet.ts` builds it. */
const TV_THING: ModelThing = {
  kind: 'model',
  id: 'hotel:tv',
  build: () => ({ root: createBigTv().root }),
  view: { yaw: 0.3, pitch: 0.1 },
};

export class SuiteTv {
  /** Her comfy view of the screen. */
  readonly camera = new PerspectiveCamera(30, 16 / 9, 0.1, 200);
  /** Set by the hotel from `Game`'s seam. */
  onWatch: ((watch: TvWatch | null) => void) | null = null;
  /** The real park, for the park tour — `Game`'s, through the hotel. */
  parkView: ParkView | null = null;
  /** Her pets, to come and watch — the parade, set by the hotel. */
  pets: () => TvPets | null = () => null;

  private readonly screenMaterial: ShaderMaterial;
  private readonly setOn: (on: boolean) => void;
  private readonly sofaModel: Group;
  /** Whoever is sat watching; player one, while nobody is (every unconverted caller's, and each check's). */
  private player: Player | null = null;
  /** Player one: who {@link player} is between watches. */
  private first: Player | null = null;
  /** The child sat watching, when she was named: null for player one by an old call, and while nobody watches. */
  private sat: Actor | null = null;
  private seated = false;
  /** The other child, sat beside her and watching the same telly (two players). */
  private beside: Actor | null = null;
  /** With two players, who player one is: a press of hers names nobody. Null with one player. Set by the hotel. */
  firstChild: () => Actor | null = () => null;
  /** Two players: a child has sat down beside the one watching, or got up and left her to it. */
  onBeside: ((actor: Actor, sat: boolean) => void) | null = null;
  /** The watch is in her own half of a shared screen (`TvInPane`), said by the hotel: her own "back" gets her up. */
  inHerHalf = false;

  private readonly shows = new Map<TvShowId, TvShow>();
  /** Shows whose programs are compiled, and so may be drawn. */
  private readonly warmShows = new Set<TvShowId>();
  private readonly warming = new Set<TvShowId>();
  private channel: TvShowId = 'axolotls';
  private target: WebGLRenderTarget | null = null;
  /** Seconds since the picture was last drawn. */
  private sincePicture = Infinity;
  /** 0 off to 1 fully up: the picture fades up from the plum glass. */
  private glow = 0;
  /** The window, CSS pixels, from {@link resize}. */
  private size = { width: 16, height: 9 };
  /** Where in the window the telly and her pets may go ({@link frameIn}). */
  private clear: ScreenBox = WHOLE_WINDOW;
  /** And the remote, once it is out of her hand: the bottom corner ({@link fitRemoteToCorner}). */
  private remoteBox: ScreenBox | null = null;
  /** The least the picture may be drawn at ({@link fit}). */
  private leastPicture: ScreenBox | null = null;

  /** Seconds she has been sat: her pets are sent to their row only after {@link PETS_COME_AFTER}. */
  private seatedFor = 0;
  /** Her pets' places in the row in front of the telly ({@link petRow}), and what they were laid out for. */
  private row: readonly PetTablePlace[] = [];
  private rowFor = '';

  /** The remote, made the first time she sits down: in her hand, then in the screen's corner. */
  private remote: TvRemoteHandle | null = null;
  /** The suite, which the remote is in once it has left her hand. */
  private readonly room: Group;
  /** The view has arrived at the telly (`Game`, {@link TvWatch.viewArrived}): the remote is on its way to its corner. */
  private arrived = false;
  /** 0 in her hand to 1 in its corner. */
  private toCorner = 0;
  /** Seconds since each button was pressed, while it is still coming back up and flashing. */
  private readonly pressed = new Map<TvRemoteButtonId, number>();
  /** The telly-off button was pressed: she gets up once it has gone down. */
  private offIn = Number.NaN;
  /** Whose press of the red button it was, where it is known: with two watching it gets her up, and the other watches on. */
  private offBy: Player | null = null;
  /** Where the mouse is, if it is over the window, and the button under it. */
  private readonly pointer = new Vector2();
  private hasPointer = false;
  private hovered: TvRemoteButtonId | null = null;
  /** The button up and down have moved to, which the action button presses: the channel that is on, until she moves it. */
  private focused: TvRemoteButtonId = 'axolotls';
  /** The movement input has come back to the middle since its last step ({@link STEER_REARM}). */
  private steerArmed = true;
  /** Seconds the push has been held since its last step, for the repeat. */
  private steerHeld = 0;
  private readonly raycaster = new Raycaster();
  private readonly handAt = new Vector3();
  private readonly remoteAt = new Vector3();
  private readonly gripAt = new Vector3();
  private readonly remoteWorld = new Matrix4();
  private readonly remoteLocal = new Matrix4();
  private readonly turnNow = new Quaternion();
  private readonly sizeNow = new Vector3();
  /** The remote in its corner, in the world, for the view as last fitted ({@link fitRemoteToCorner}). */
  private readonly cornerAt = new Vector3();
  private readonly cornerTurn = new Quaternion();
  private readonly cornerSize = new Vector3(1, 1, 1);

  private readonly holder: RideHolder = {
    holding: 'the telly sofa',
    letGo: () => {
      const first = this.beside?.player.rideHolder === this.holder ? this.beside.player : this.player;
      if (first) this.getUp(first);
    },
    // Her pets walk over and sit in a row in front of the telly to watch it
    // with her (Jim, 20 Dec 2026) — `row`, sent every frame she is sat,
    // as the banquet sends them to their table. Nothing carries anyone.
    companion: 'not a ride',
  };

  /** The second child sat down has a holder of her own: letting go of it gets her up and nobody else. */
  private readonly besideHolder: RideHolder = {
    holding: 'the telly sofa',
    letGo: () => {
      for (const actor of [this.beside, this.sat]) if (actor && actor.player.rideHolder === this.besideHolder) this.getUp(actor.player);
    },
    companion: 'not a ride',
  };

  private readonly subtitles: TvSubtitleModel = {
    subtitle: () => (this.seated && this.glow >= 1 ? this.show(this.channel).subtitle() : null),
    pictureTallPerWide: TV_SCREEN_HEIGHT / TV_SCREEN_WIDTH,
  };

  constructor(shell: Group, props: HotelProps) {
    this.room = shell;
    // The rug the corner is arranged on, from in front of the bench to behind the sofa.
    const mat = rug(6.4, SUITE_TV_SOFA_Z - SUITE_TV_Z + 0.8, PALETTE.markerMint, PALETTE.blossomWhite);
    mat.position.set(SUITE_TV_X, 0, (SUITE_TV_Z + TV_HALF_Z + SUITE_TV_SOFA_Z + 0.9) / 2);
    shell.add(mat);

    // The telly, solid as its bench and its bezel.
    const tv = createBigTv();
    this.setOn = tv.setOn;
    this.screenMaterial = screenMaterial();
    tv.screen.material.dispose();
    (tv.screen as unknown as { material: ShaderMaterial }).material = this.screenMaterial;
    props.place(shell, SUITE, tv.root, {
      x: SUITE_TV_X,
      z: SUITE_TV_Z,
      halfX: TV_HALF_X,
      halfZ: TV_HALF_Z,
      top: TV_TOP,
      drawn: tv.solids,
      what: 'the big telly',
    });

    // The sofa, as drawn (`sofaPlan`): a seat she steps onto, a back she jumps.
    this.sofaModel = sofa(SOFA_WIDTH, PALETTE.markerLilac, PALETTE.blossomWhite);
    props.place(shell, SUITE, this.sofaModel, {
      x: SUITE_TV_SOFA_X,
      z: SUITE_TV_SOFA_Z,
      spin: SOFA_SPIN,
      ...sofaPlan(SOFA_WIDTH),
      what: 'the telly sofa',
    });
  }

  attachPlayer(player: Player): void {
    this.first = player;
    if (!this.seated) this.player = player;
  }

  /** The child sat watching, when she was named as she sat down: her controls, her pets and her picture are the telly's for now. */
  get watcher(): Actor | null {
    return this.sat;
  }

  /** Whether `player` is sat watching: either child. */
  isWatching(player: Player): boolean {
    return this.seated && (this.player === player || this.beside?.player === player);
  }

  /** Nobody is watching any more: the telly is player one's to be asked about again. */
  private vacate(): void {
    this.sat = null;
    this.player = this.first;
  }

  /** True while she is sat watching. */
  get watching(): boolean {
    return this.seated;
  }

  /**
   * True while the telly wants the park in the scene: the park tour is on.
   * `World` keeps the garden attached while this says so (`DrawnSpaces`) — at
   * any other time she is in the hotel and the park is out of the graph.
   */
  get showsPark(): boolean {
    return this.seated && this.parkView !== null && this.channelOf(this.channel).park;
  }

  /** The sofa's tap target, in the suite: "Watch TV". Nothing while she is already watching — the remote is the way. */
  zones(): InteractZone[] {
    const x = SUITE.originX + SUITE_TV_SOFA_X;
    const z = SUITE.originZ + SUITE_TV_SOFA_Z;
    return [
      {
        id: 'hotel-tv-sofa',
        label: 'the telly sofa',
        x,
        y: 1,
        z,
        pickRadius: 1.9,
        standX: x,
        standZ: SUITE.originZ + STAND_Z,
        standRadius: 2.2,
        verb: 'Watch',
        highlight: highlightObject(this.sofaModel),
        // One telly: while one child watches, the other is offered the place beside her, and the same show.
        everyone: true,
        actions: (by) =>
          (this.seated && (!this.sat || this.beside !== null || (by ?? this.firstChild()) === null)) || (by?.player ?? this.first)?.riding
            ? []
            : [{ id: 'primary', label: 'Watch TV', glyph: 'tv', thing: TV_THING, run: (who) => this.sitDown(false, who ?? by) }],
      },
    ];
  }

  /**
   * Onto the sofa, the remote in her hand, the telly on, the view to the
   * screen. `instant` cuts to the view instead of sweeping — for the deep
   * link, which arrives behind an iris.
   */
  sitDown(instant: boolean, who?: Actor): void {
    const by = who ?? this.firstChild() ?? undefined;
    const player = by?.player ?? this.first;
    if (player && by && this.seated) this.sitBeside(by);
    if (!player || player.riding || this.seated) return;
    this.player = player;
    this.sat = by ?? null;
    player.beginRide(this.holder);
    player.setRidePose(
      SUITE.originX + SUITE_TV_SOFA_X,
      SEATED_ROOT_Y,
      SUITE.originZ + SUITE_TV_SOFA_Z - SEAT_FORWARD,
      SEATED_FACING,
    );
    // After `beginRide`, which resets it to 'seated' (a fairground ride's).
    player.ridePosture = 'watching';
    this.seated = true;
    this.glow = 0;
    this.sincePicture = Infinity;
    this.offIn = Number.NaN;
    this.seatedFor = 0;
    this.pressed.clear();
    this.focused = this.channel;
    this.steerArmed = true;
    this.steerHeld = 0;
    this.arrived = false;
    this.toCorner = 0;
    this.show(this.channel).rewind();
    this.seekForTesting();
    this.setOn(true);
    player.model.leftArm.add(this.remoteHandle().root);
    this.onWatch?.({
      camera: this.camera,
      subtitles: this.subtitles,
      instant,
      frameIn: (layout) => this.frameIn(layout),
      viewArrived: (arrived) => {
        this.arrived = arrived;
      },
      tap: (ndcX, ndcY, by) => this.tap(ndcX, ndcY, by),
      hover: (point) => {
        this.hasPointer = point !== null;
        if (point) this.pointer.set(point.ndcX, point.ndcY);
      },
      pointing: () => this.seated && this.hovered !== null,
      pressFocused: (by) => this.pressFocused(by),
      keep: () => this.kept(),
    });
  }

  /**
   * **The other child, on the sofa beside her**: the same telly, the same
   * show, and the remote is whoever's presses it. The first budges up, and
   * the one picture of it is for both (`TvInPane`). Each gets up by herself;
   * the one left goes on watching, with the remote ({@link getUp}).
   */
  private sitBeside(by: Actor): void {
    const { player } = by;
    if (!this.sat || this.beside || player.riding || this.sat === by) return;
    this.beside = by;
    const holder = this.sat.player.rideHolder === this.holder ? this.besideHolder : this.holder;
    player.beginRide(holder);
    player.ridePosture = 'watching';
    this.place();
    this.onBeside?.(by, true);
  }

  /** Whoever is sat, each in her place: one in the middle, or two side by side. */
  private place(): void {
    const apart = this.beside ? SIT_APART : 0;
    for (const [player, x] of [[this.player, -apart], [this.beside?.player, apart]] as const) {
      player?.setRidePose(SUITE.originX + SUITE_TV_SOFA_X + x, SEATED_ROOT_Y, SUITE.originZ + SUITE_TV_SOFA_Z - SEAT_FORWARD, SEATED_FACING);
    }
  }

  /** One of two up off the sofa, and the other goes on watching: the remote, the pets' row and the telly are hers. Alone, {@link standUp}. */
  getUp(player: Player): void {
    const { beside, sat } = this;
    if (!beside || !sat) {
      if (this.player === player) this.standUp();
      return;
    }
    const up = beside.player === player ? beside : sat;
    if (up.player !== player) return;
    this.beside = null;
    if (up === sat) {
      this.pets()?.callPetsBackFromTable();
      this.row = [];
      this.rowFor = '';
      this.seatedFor = 0;
      this.sat = beside;
      this.player = beside.player;
    }
    if (player.riding) {
      player.endRide({ x: SUITE.originX + SUITE_TV_SOFA_X + (up === sat ? -SIT_APART : SIT_APART), y: 0, z: SUITE.originZ + STAND_Z, facing: SEATED_FACING });
    }
    this.place();
    this.onBeside?.(up, false);
  }

  /** The telly and her pets are fitted into the layout's clear box from now on ({@link PICTURE_FILL}), and the remote into its corner. */
  frameIn(layout: TvLayout): void {
    const { clear, remote, picture } = layout;
    this.leastPicture = picture.right > picture.left && picture.bottom > picture.top ? picture : null;
    this.clear = clear.right > clear.left && clear.bottom > clear.top ? clear : WHOLE_WINDOW;
    this.remoteBox = remote.right > remote.left && remote.bottom > remote.top ? remote : null;
    this.fit();
  }

  /**
   * The `/hotel-tv` deep link's arrival, behind its iris: in front of the sofa
   * as any way into a room puts her (`teleportTo`, which brings her pets and
   * the camera along), then straight down onto it with the telly on.
   */
  arriveAndSit(): void {
    const player = this.first;
    if (!player || player.riding) return;
    player.teleportTo(SUITE.originX + SUITE_TV_SOFA_X, 0, SUITE.originZ + STAND_Z, SEATED_FACING);
    this.sitDown(true);
  }

  /** Up off the sofa, in front of it, the telly off, the view back to her. A safe no-op when she is not sat. With two watching, both. */
  standUp(): void {
    if (!this.seated) return;
    if (this.beside) this.getUp(this.beside.player);
    const player = this.player;
    this.leave();
    if (player?.riding) {
      player.endRide({ x: SUITE.originX + SUITE_TV_SOFA_X, y: 0, z: SUITE.originZ + STAND_Z, facing: SEATED_FACING });
    }
    this.onWatch?.(null);
    this.vacate();
  }

  /**
   * **A test link** (`/hotel-tv?filmEnd=8`): the film starts that many seconds
   * from its end, so the ending can be seen without sitting through it all.
   * Nothing a child can reach; the watch still has to be played out.
   */
  private seekForTesting(): void {
    const left = new URLSearchParams(window.location.search).get('filmEnd');
    if (left === null) return;
    const seconds = Number(left === '' ? 8 : left);
    if (Number.isFinite(seconds)) this.show(this.channel).seekToEnd?.(seconds);
  }

  /** Changes over to `id`, from the start of its loop. */
  pick(id: TvShowId): void {
    if (!CHANNELS.some((channel) => channel.id === id)) return;
    if (id === this.channel) return;
    this.channel = id;
    this.show(id).rewind();
    this.glow = 0;
    this.sincePicture = Infinity;
  }

  /**
   * **A button on the remote, pressed** — by a tap on it, or by its key. It
   * dips and flashes (the HIGHLIGHT RULE's flash on use); a channel's cuts
   * the telly over at once, and the red one gets her up once it has gone down
   * (whoever pressed it, with two watching: one child never ends the other's film).
   */
  press(id: TvRemoteButtonId, by: Player | null = null): void {
    if (!this.seated) return;
    this.focused = id;
    this.pressed.set(id, 0);
    if (id === 'off') {
      if (Number.isNaN(this.offIn)) {
        this.offIn = OFF_DELAY;
        this.offBy = by;
      }
      return;
    }
    this.pick(id);
  }

  /** The highlighted button, pressed: by A or Space here, or E, Enter or X through `InteractRouter`. */
  pressFocused(by: Player | null = null): void {
    this.press(this.focused, by);
  }

  /**
   * The frame's clock: up and down move the highlight on the remote, A or
   * Space presses it (the Cute-o-dex's and the book reader's arrangement), a
   * step sideways gets her up; the show runs on, her pets watch, the remote is
   * held.
   */
  update(dt: number, input: PlayerControls): void {
    if (!this.seated) return;
    const { beside } = this;
    if (beside && !beside.player.riding) this.getUp(beside.player);
    else if (beside && this.player && !this.player.riding) this.getUp(this.player);
    const player = this.player;
    // Something else ended the sit (`Player.letGo`, a change of space).
    if (!player?.riding) {
      this.leave();
      this.onWatch?.(null);
      this.vacate();
      return;
    }
    const hers = this.beside ? this.beside.controls : null;
    if (this.wantsUp(input)) {
      this.getUp(player);
      if (!this.seated || !hers) return;
    }
    if (hers && this.beside && this.wantsUp(hers)) this.getUp(this.beside.player);
    // Either child's push moves the light on the remote, and either's press works it.
    const push = input.manualMoveActive ? input.moveY : 0;
    const other = hers?.manualMoveActive ? hers.moveY : 0;
    this.steer(Math.abs(other) > Math.abs(push) ? other : push, dt);
    if (input.justPressed('jump')) this.pressFocused(this.player);
    else if (hers?.justPressed('jump')) this.pressFocused(this.beside?.player);
    CHANNELS.forEach((channel, i) => {
      if (CHANNEL_KEYS[i]?.some((code) => input.keyJustPressed(code) || hers?.keyJustPressed(code))) this.press(channel.id);
    });
    if (!Number.isNaN(this.offIn)) {
      this.offIn -= dt;
      if (this.offIn <= 0) {
        this.offIn = Number.NaN;
        if (this.beside && this.offBy) {
          // The light goes back to what the other is watching, not the button that gets her up too.
          this.focused = this.channel;
          this.getUp(this.offBy);
        } else {
          this.standUp();
          return;
        }
      }
    }
    const show = this.show(this.channel);
    show.advance(dt);
    // One whole showing, start to end, is a deed (`secret.axolotlFilm`).
    if (show.takeFinished?.() === true && this.channel === 'axolotls') {
      discoverSecret('secret.axolotlFilm', this.sat?.store);
      if (this.beside) discoverSecret('secret.axolotlFilm', this.beside.store);
    }
    this.sincePicture += dt;
    if (this.warmShows.has(this.channel)) this.glow = Math.min(1, this.glow + dt / WARM_UP_SECONDS);
    this.screenMaterial.uniforms.glow!.value = this.glow;

    // Her pets, in their row, every frame (`petRow`), and cheering the show's big moments.
    this.seatedFor += dt;
    const cue = show.takeCue();
    const pets = this.pets();
    if (pets && this.seatedFor >= PETS_COME_AFTER) {
      if (this.petRow(pets.petBodyRadii())) this.fit();
      pets.sendPetsToTable(this.row);
      if (cue && this.glow >= 1) pets.cheerPetsAtPlaces(cue, CHEER_HOP);
    }

    if (this.arrived) this.toCorner = Math.min(1, this.toCorner + dt / REMOTE_TO_CORNER_SECONDS);
    // Asked afresh: one of two may have got up this frame, and the remote is the other's.
    if (this.player) this.holdRemote(this.player);
    this.animateButtons(dt);
  }

  /** `input`'s child has had enough: a step aside, or, in her own half, her own "back" (the game's Escape is not the telly's there). */
  private wantsUp(input: PlayerControls): boolean {
    const moveX = input.manualMoveActive ? input.moveX : 0;
    const moveY = input.manualMoveActive ? input.moveY : 0;
    return (Math.abs(moveX) >= STEER_FIRE && Math.abs(moveX) > Math.abs(moveY)) || (this.inHerHalf && input.justPressed('cancel'));
  }

  /** Fits her comfy view to the window, either way up — see {@link fit}. */
  resize(width: number, height: number): void {
    this.size = { width: Math.max(1, width), height: Math.max(1, height) };
    this.fit();
  }

  /**
   * The remote, while it is in her hand: all of her that stays whole while
   * the rest dissolves (`watchFade.ts`) — her hand goes with the rest, and the
   * remote floats out of it to its corner as the view arrives. Once it has
   * left her hand it is not hers at all, but the room's, so nothing.
   */
  private kept(): readonly Object3D[] {
    const remote = this.remote;
    if (!this.player || !remote || !this.seated || this.toCorner > 0) return [];
    return [remote.root];
  }

  /** Off the sofa's state: the telly off, the remote out of her hand, her pets back in her line. */
  private leave(): void {
    this.seated = false;
    this.setOn(false);
    this.glow = 0;
    this.screenMaterial.uniforms.glow!.value = 0;
    this.offIn = Number.NaN;
    this.hovered = null;
    this.remote?.root.removeFromParent();
    this.pets()?.callPetsBackFromTable();
    this.row = [];
    this.rowFor = '';
  }

  /**
   * **Her pets' row on the floor in front of the telly** — Jim, 20 Dec 2026:
   * *"the pets should sit in front of the TV, in view below the screen"*.
   * One row, {@link PET_ROW_AHEAD} in front of her and centred on the telly,
   * sat facing the screen, spaced by their own sizes ({@link petRowOffsets}).
   * Laid out again only when her line changes (a pet put away, or a new one),
   * so the places a pet is walking to stay the same objects from frame to
   * frame. True when it was laid out again.
   */
  private petRow(radii: readonly number[]): boolean {
    const line = radii.slice(0, PET_ROW_MAX);
    const key = line.map((radius) => radius.toFixed(3)).join(',');
    if (key === this.rowFor) return false;
    this.rowFor = key;
    const z = SUITE_TV_SOFA_Z - SEAT_FORWARD - PET_ROW_AHEAD;
    this.row = petRowOffsets(line).map((offset) => {
      const x = SUITE_TV_SOFA_X + offset;
      return {
        x: SUITE.originX + x,
        y: 0,
        z: SUITE.originZ + z,
        facing: Math.atan2(SUITE_TV_X - x, SUITE_TV_Z + TV_SCREEN_Z - z),
        bowl: false,
      };
    });
    return true;
  }

  /** The remote, made once. */
  private remoteHandle(): TvRemoteHandle {
    return (this.remote ??= createTvRemote());
  }

  /**
   * **The remote** — on her fist as she sits, wherever the arm holding it has
   * put it, turned to face her so its buttons are there to be read and
   * pressed ({@link REMOTE_TILT}): a child of the arm, so it is hers, turned
   * here each frame against the arm's own turn. Then, as the view arrives,
   * floating out of her hand to the screen's bottom corner
   * ({@link fitRemoteToCorner}), where it is the room's and stays while she
   * watches.
   */
  private holdRemote(player: Player): void {
    const remote = this.remoteHandle();
    const arm = player.model.leftArm;
    arm.updateWorldMatrix(true, false);
    arm.localToWorld(this.handAt.set(0, -KID_HAND_DROP, 0));
    this.remoteAt.copy(this.handAt).sub(this.gripAt.copy(REMOTE_HAND).applyQuaternion(REMOTE_TURN));
    this.turnNow.copy(REMOTE_TURN);
    this.sizeNow.copy(REMOTE_SIZE);
    let holder: Object3D = arm;
    if (this.toCorner > 0 && this.remoteBox) {
      const k = smoothstep(0, 1, this.toCorner);
      this.remoteAt.lerp(this.cornerAt, k);
      this.turnNow.slerp(this.cornerTurn, k);
      this.sizeNow.lerp(this.cornerSize, k);
      holder = this.room;
      holder.updateWorldMatrix(true, false);
    }
    if (remote.root.parent !== holder) holder.add(remote.root);
    this.remoteWorld.compose(this.remoteAt, this.turnNow, this.sizeNow);
    this.remoteLocal.copy(holder.matrixWorld).invert().multiply(this.remoteWorld);
    this.remoteLocal.decompose(remote.root.position, remote.root.quaternion, remote.root.scale);
    remote.root.updateMatrixWorld(true);
  }

  /**
   * **The remote's place in the screen's bottom corner** (`TvSubtitles.tvLayout`'s
   * remote box): stood up facing the view, tipped back a little
   * ({@link CORNER_LEAN}), {@link CORNER_DISTANCE} in front of it and sized
   * to fill the box against its bottom right. Measure-and-correct on the real
   * projection, as {@link fit} is, so the lens and the lean are in the answer.
   * Run straight after every fit — the view it is placed in front of.
   */
  private fitRemoteToCorner(): void {
    const box = this.remoteBox;
    if (!box) return;
    const camera = this.camera;
    const want = { x0: box.left * 2 - 1, x1: box.right * 2 - 1, y0: 1 - box.bottom * 2, y1: 1 - box.top * 2 };
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
    const world = new Matrix4();
    const at = new Vector3();
    const ray = new Vector3();
    const toEye = new Quaternion();
    let x = (want.x0 + want.x1) / 2;
    let y = (want.y0 + want.y1) / 2;
    let size = REMOTE_SCALE / 10;
    for (let round = 0; round < CORNER_ROUNDS; round += 1) {
      ray.set(x * tanHalf * camera.aspect, y * tanHalf, -1);
      this.cornerAt.copy(ray).multiplyScalar(CORNER_DISTANCE).applyMatrix4(camera.matrixWorld);
      toEye.setFromUnitVectors(LENS_FORWARD, ray.normalize());
      this.cornerTurn.copy(camera.quaternion).multiply(toEye).multiply(CORNER_TURN);
      world.compose(this.cornerAt, this.cornerTurn, this.cornerSize.setScalar(size));
      const got = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (const corner of REMOTE_CORNERS) {
        at.copy(corner).applyMatrix4(world).project(camera);
        got.x0 = Math.min(got.x0, at.x);
        got.x1 = Math.max(got.x1, at.x);
        got.y0 = Math.min(got.y0, at.y);
        got.y1 = Math.max(got.y1, at.y);
      }
      // As big as the box allows, whichever way runs out first, and across to its bottom right.
      const grow = Math.min((want.x1 - want.x0) / Math.max(1e-6, got.x1 - got.x0), (want.y1 - want.y0) / Math.max(1e-6, got.y1 - got.y0));
      size *= grow;
      x += want.x1 - ((got.x1 - got.x0) * grow) / 2 - (got.x0 + got.x1) / 2;
      y += want.y0 + ((got.y1 - got.y0) * grow) / 2 - (got.y0 + got.y1) / 2;
    }
    ray.set(x * tanHalf * camera.aspect, y * tanHalf, -1);
    this.cornerAt.copy(ray).multiplyScalar(CORNER_DISTANCE).applyMatrix4(camera.matrixWorld);
    toEye.setFromUnitVectors(LENS_FORWARD, ray.normalize());
    this.cornerTurn.copy(camera.quaternion).multiply(toEye).multiply(CORNER_TURN);
    this.cornerSize.setScalar(size);
  }

  /**
   * The buttons: each pressed one dipping in and back, the one under the mouse
   * found, and the rainbow on the highlighted one (up and down's), the one
   * under the mouse and any just pressed — swelling for a moment as it is (the HIGHLIGHT
   * RULE's flash on use).
   */
  private animateButtons(dt: number): void {
    const remote = this.remote;
    if (!remote) return;
    this.hovered = null;
    if (this.hasPointer) {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      this.hovered = this.buttonAt();
    }
    const lit: HighlightTarget[] = [];
    let swell = 1;
    for (const button of remote.buttons) {
      let since = this.pressed.get(button.id);
      if (since !== undefined) {
        since += dt;
        if (since >= FLASH_SECONDS) this.pressed.delete(button.id);
        else this.pressed.set(button.id, since);
      }
      const dip = since === undefined ? 0 : since < PRESS_DOWN ? since / PRESS_DOWN : Math.max(0, 1 - (since - PRESS_DOWN) / PRESS_UP);
      button.mesh.position.y = button.restY - TV_REMOTE_PRESS_DEPTH * dip;
      const flashing = since !== undefined;
      // One rainbow for where up and down have got to — the channel that is
      // on until she moves it — so it is plain which button the action
      // button will press; the mouse's own, wherever it is.
      if (flashing || button.id === this.hovered || button.id === this.focused) lit.push(highlightObject(button.mesh));
      if (flashing) swell = Math.max(swell, 1 + FLASH_SWELL * Math.sin((Math.PI * (since ?? 0)) / FLASH_SECONDS));
    }
    lightUp('tv-remote', lit, swell);
  }

  /**
   * Up and down, one button a push, held to step on: +Y is up the screen,
   * which is up the remote, towards the red button at its top. It stops at
   * either end rather than going round.
   */
  private steer(moveY: number, dt: number): void {
    const push = Math.abs(moveY);
    if (push < STEER_REARM) {
      this.steerArmed = true;
      this.steerHeld = 0;
      return;
    }
    if (push < STEER_FIRE) return;
    if (this.steerArmed) {
      this.steerArmed = false;
      this.steerHeld = 0;
    } else {
      this.steerHeld += dt;
      if (this.steerHeld < STEER_REPEAT_AFTER) return;
      this.steerHeld -= STEER_REPEAT_EVERY;
    }
    const order = this.remoteHandle().buttons.map((button) => button.id);
    const at = Math.max(0, order.indexOf(this.focused));
    const to = Math.min(order.length - 1, Math.max(0, at + (moveY > 0 ? -1 : 1)));
    this.focused = order[to] ?? this.focused;
  }

  /** The tap, on the remote: true if it pressed a button. Anywhere else does nothing — the red button or a step sideways gets her up. */
  private tap(ndcX: number, ndcY: number, by: Player | null = null): boolean {
    if (!this.seated || !this.remote) return false;
    this.raycaster.setFromCamera(this.pointer.set(ndcX, ndcY), this.camera);
    const id = this.buttonAt();
    if (id) this.press(id, by);
    return id !== null;
  }

  /** The button whose (generous) tap target the raycaster's ray meets first, or null. */
  private buttonAt(): TvRemoteButtonId | null {
    const remote = this.remote;
    if (!remote || !remote.root.parent) return null;
    let best: TvRemoteButtonId | null = null;
    let nearest = Infinity;
    for (const button of remote.buttons) {
      const hit = this.raycaster.intersectObject(button.hit, false)[0];
      if (hit && hit.distance < nearest) {
        nearest = hit.distance;
        best = button.id;
      }
    }
    return best;
  }

  /**
   * Where her pets are to be framed: the floor under each, so the whole of a
   * small one is in the picture and not only the tops of the big ones' heads.
   * Held within the telly's width, so a long row is framed up and down but
   * never shrinks the telly to fit its ends in — on a phone held upright they
   * run off the sides.
   */
  private petCorners(): Vector3[] {
    const corners: Vector3[] = [];
    const left = SUITE.originX + SUITE_TV_X - TV_SCREEN_WIDTH / 2;
    const right = SUITE.originX + SUITE_TV_X + TV_SCREEN_WIDTH / 2;
    for (const place of this.row) {
      corners.push(new Vector3(Math.min(right, Math.max(left, place.x)), 0, place.z));
    }
    return corners;
  }

  /**
   * **The telly and her pets fitted into the clear part of the window**
   * ({@link PICTURE_FILL}): from behind her eyes, the lens widened or
   * narrowed until both span that much of the clear box, and turned until
   * they sit in its middle — then narrowed further if the picture is still
   * smaller than the layout's least (`TvLayout.picture`). A few rounds of measure-and-correct on the real
   * projection, rather than a formula, so the slight look down is in the
   * answer too. Then the remote is put in its corner of the view this makes.
   */
  private fit(): void {
    const camera = this.camera;
    const origin = new Vector3(SUITE.originX, 0, SUITE.originZ);
    const aspect = this.size.width / this.size.height;
    camera.aspect = aspect;
    camera.position.copy(VIEW_FROM).add(origin);
    camera.position.z += viewBack(aspect);
    const centre = SCREEN_CENTRE.clone().add(origin);
    const glass = SCREEN_CORNERS.map((corner) => corner.clone().add(origin));
    const distance = camera.position.distanceTo(centre);
    /** A box of the window in the lens's own terms, −1..1 across and up. */
    const lensBox = (box: ScreenBox): { x0: number; x1: number; y0: number; y1: number } => ({
      x0: box.left * 2 - 1,
      x1: box.right * 2 - 1,
      y0: 1 - box.bottom * 2,
      y1: 1 - box.top * 2,
    });
    let framed: readonly Vector3[] = [...glass, ...this.petCorners()];
    let want = lensBox(this.clear);
    let fill = PICTURE_FILL;
    const aim = centre.clone();
    const right = new Vector3();
    const up = new Vector3();
    const at = new Vector3();
    let tanHalf = Math.tan(((camera.fov || 30) * Math.PI) / 360);
    const span = (points: readonly Vector3[]): { x0: number; x1: number; y0: number; y1: number } => {
      const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (const point of points) {
        at.copy(point).project(camera);
        box.x0 = Math.min(box.x0, at.x);
        box.x1 = Math.max(box.x1, at.x);
        box.y0 = Math.min(box.y0, at.y);
        box.y1 = Math.max(box.y1, at.y);
      }
      return box;
    };
    let got = { x0: 0, x1: 0, y0: 0, y1: 0 };
    const look = (): void => {
      camera.fov = (Math.atan(tanHalf) * 360) / Math.PI;
      camera.lookAt(aim);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      got = span(framed);
    };
    const settle = (): void => {
      for (let round = 0; round < FIT_ROUNDS; round += 1) {
        look();
        // Off-centre by this much: turn towards it, in metres at the glass.
        right.setFromMatrixColumn(camera.matrixWorld, 0);
        up.setFromMatrixColumn(camera.matrixWorld, 1);
        const growX = ((want.x1 - want.x0) * fill) / Math.max(1e-6, got.x1 - got.x0);
        const growY = ((want.y1 - want.y0) * fill) / Math.max(1e-6, got.y1 - got.y0);
        const offX = (got.x0 + got.x1) / 2 - (want.x0 + want.x1) / 2;
        // Middle of the box up and down — unless it is the width that runs out
        // (a phone held upright): then to its top, the side margin above it, and
        // not the middle, which showed the open top of the room (the suite has
        // no ceiling, for the park's camera) over the telly.
        const marginY = (((want.x1 - want.x0) * (1 - fill)) / 2) * aspect;
        const offY = growX < growY ? got.y1 - (want.y1 - marginY) : (got.y0 + got.y1) / 2 - (want.y0 + want.y1) / 2;
        aim.addScaledVector(right, offX * tanHalf * aspect * distance).addScaledVector(up, offY * tanHalf * distance);
        // And the lens: all of it to fill its share of the box, whichever way runs out first.
        tanHalf = Math.min(MAX_TAN_HALF, Math.max(MIN_TAN_HALF, tanHalf / Math.min(growX, growY)));
      }
      look();
    };
    settle();
    // Too small a picture that way (a window wider than tall, the telly and
    // her pets fitted by its height): zoom in on the picture alone, to its
    // least box — as wide, at its top — and her pets go down off the bottom
    // of the screen as far as they must. The view stays where it is.
    const least = this.leastPicture;
    framed = glass;
    look();
    if (least && got.x1 - got.x0 < (least.right - least.left) * 2) {
      want = lensBox(least);
      fill = 1;
      settle();
    }
    this.fitRemoteToCorner();
  }

  /**
   * The picture, drawn before the park is — `Game.draw` calls this every
   * frame. Costs nothing while nobody is watching. Leaves the renderer's
   * target and clear colour as it found them.
   */
  render(renderer: WebGLRenderer): void {
    if (!this.seated) return;
    this.target ??= screenTarget(PICTURE_WIDTH, PICTURE_HEIGHT);
    const parkHere = this.parkView?.available() ?? false;
    for (const channel of CHANNELS) if (parkHere || !channel.park) this.warmUp(renderer, channel.id);
    if (!this.warmShows.has(this.channel) || this.sincePicture < 1 / PICTURE_FPS) return;
    if (this.channelOf(this.channel).park && !parkHere) return;
    const previous = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new Color());
    const clearAlpha = renderer.getClearAlpha();
    try {
      this.sincePicture = 0;
      this.show(this.channel).draw(renderer, this.target);
      this.screenMaterial.uniforms.picture!.value = this.target.texture;
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clear, clearAlpha);
    }
  }

  dispose(): void {
    for (const show of this.shows.values()) show.dispose();
    this.target?.dispose();
    this.screenMaterial.dispose();
    lightUp('tv-remote', []);
    this.remote?.dispose();
  }

  private channelOf(id: TvShowId): Channel {
    const channel = CHANNELS.find((candidate) => candidate.id === id) ?? CHANNELS[0];
    if (!channel) throw new Error('SuiteTv: no channels');
    return channel;
  }

  private show(id: TvShowId): TvShow {
    let show = this.shows.get(id);
    if (!show) {
      show = this.channelOf(id).make(this);
      this.shows.set(id, show);
    }
    return show;
  }

  /** Compiles a show's programs off the frame, once; it is drawn only after. */
  private warmUp(renderer: WebGLRenderer, id: TvShowId): void {
    if (this.warmShows.has(id) || this.warming.has(id) || !this.target) return;
    this.warming.add(id);
    void this.show(id)
      .warm(renderer, this.target)
      .then(
        () => this.warmShows.add(id),
        (error: unknown) => {
          console.error(`SuiteTv: the ${id} show could not warm`, error);
          this.warmShows.add(id);
        },
      )
      .finally(() => this.warming.delete(id));
  }
}

/**
 * A target three draws into exactly as it draws the screen — see the class
 * header. `isXRRenderTarget` is the switch three reads for "tone map and
 * encode as for the screen"; RGBA8 storage keeps the GPU from encoding a
 * second time on the way in.
 */
function screenTarget(width: number, height: number): WebGLRenderTarget {
  const target = new WebGLRenderTarget(width, height, {
    samples: 4,
    colorSpace: SRGBColorSpace,
    internalFormat: 'RGBA8',
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  (target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  return target;
}

/**
 * The glass: the show's bytes straight through, faded up from the switched-off
 * plum by `glow`. Unlit, untouched by fog, tone mapping or encoding — the
 * picture was made finished (see {@link screenTarget}).
 */
function screenMaterial(): ShaderMaterial {
  return notToon('picture', new ShaderMaterial({
    name: 'hotel.bigTv.glass',
    uniforms: {
      picture: { value: null },
      glow: { value: 0 },
      // The switched-off colour as the screen's own bytes, not a linear colour.
      off: { value: [((OFF_SCREEN >> 16) & 255) / 255, ((OFF_SCREEN >> 8) & 255) / 255, (OFF_SCREEN & 255) / 255] },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D picture;
      uniform float glow;
      uniform vec3 off;
      varying vec2 vUv;
      void main() {
        vec3 shown = glow > 0.0 ? texture2D(picture, vUv).rgb : off;
        gl_FragColor = vec4(mix(off, shown, glow), 1.0);
      }
    `,
    toneMapped: false,
    fog: false,
  }));
}
