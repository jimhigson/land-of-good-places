import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  SphereGeometry,
  Vector3,
} from 'three';
import { lazyView } from '../boot/lazyView';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../core/palette';
import { STALL_PLACEMENTS, STALL_STANDS_BY_ID } from '../minigames/stallPlacement';
import {
  KEYCHAIN_CART_BOARD_Y,
  KEYCHAIN_PARASOL_RADIUS,
  KEYCHAIN_PARASOL_Y,
  KEYCHAIN_PARASOL_Z,
  KEYCHAIN_STALL_DEPTH,
  KEYCHAIN_STALL_WIDTH,
} from '../minigames/boothFootprint';
import { CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES } from '../core/constants';
import type { ContentFrame, FramedSubject } from '../core/contentFrame';
import { TALLEST_CHILD_HEIGHT } from '../art/models/kid';
import { DEG } from '../core/mathUtils';
import { ART } from '../art/style/artPalette';
import { addOutline, solid, toonMaterial } from '../art/style/materials';
import { KEYCHAIN_KINDS, createKeychain, type KeychainKind } from '../art/models/keychains';
import { pressAction, takenChip, type InteractZone, type ZoneAction } from './interact';
import { someoneIsHere, type Actor, type ParkPlayers } from './players';
import type { IconThing } from '../ui/thingIcon';
import { highlightObject } from './highlight';
import { StallView, type StallThing, type ViewCamera } from './StallView';
import { standOnSphere, terrainHeight } from './terrain';
import { screenBasis3DAt } from './up';
import type { Physics, SolidShape } from '../physics/Physics';
import type { FrameContext, GameSystem } from '../core/types';
import type { Player } from '../entities/Player';
import { gameStore, discoverSecret, type InventoryItem } from '../state';
import type { CharacterStore } from '../state/store';
import { shopWords } from '../state/wording';
import { playOpenChime, playSurpriseChime } from '../ui/chime';
import { keychainItems, type ShopItem } from './building/shops/catalogue';

/**
 * The keychain stall — a little cart in the garden where the player collects
 * keyrings and picks which one dangles off her backpack.
 *
 * `world/FacePaintStall.ts`'s sibling, built the same way and for the same
 * reason (see that file's own header): a *garden* stall that hands something
 * over without being a mini-game, borrowing placement conventions from
 * `minigames/stallPlacement.ts` but not one line of code from `minigames/`
 * itself — importing `minigames/` into `world/` would be backwards layering.
 *
 * ## The rack is the picker
 *
 * No list and no panel: pressing the cart moves the camera in on the rack and
 * each keyring is pressed itself. Jim's rulings, 23-24 August 2026:
 *
 * - *"I like this much better than the menu style - let's keep it this way."*
 * - *"You should still be able to 'enter' the shop, but the menu is the camera
 *   zooming in on the wares and select by clicking or tapping the one you
 *   want."* So the cart is **one** zone ({@link shopEntryZone}) until it is
 *   opened, and six after: never both at once, as they stand on one small cart
 *   (`check:tap-spacing` opens the view to see the six).
 * - *"the player is now non-controllable, but they can turn around to show you
 *   the new charm on their bag when you choose one. So, in view: only the
 *   charms, and the player's model."* Hence the screen behind the cart
 *   ({@link buildViewBackdrop}), and `World.update` puts the crowd and the lamp
 *   posts away meanwhile.
 * - *"make Eleri stand next to the short edge of the table, looking at the
 *   table"*, *"on the far side of the stall, not the near side"*
 *   ({@link VIEW_STAND_SIDE}).
 *
 * **How it is worked — the shot, the lit keyring, her turn, the ways out — is
 * `StallView.ts`'s**, which the castle's mall stalls use too. Here is what is
 * on this cart, and what each chip does.
 *
 * Collected, not chosen for the moment: pressing one she has not got collects
 * it (price 0) and wears it; one she has is worn; the one on her comes off.
 */

// ---------------------------------------------------------------- placement

/** A view: the stall follows the layout the park's driver decided. */
const KEYCHAIN_PLACEMENT: (typeof STALL_PLACEMENTS)['keychain'] = lazyView(() => STALL_PLACEMENTS.keychain);
// Read inside functions only, never at module scope: this was the one read
// that forced the whole plan to solve synchronously inside the boot slice
// that imported it — `check:park-boot`'s 3 s lump (see FacePaintStall.ts).
const stallX = (): number => KEYCHAIN_PLACEMENT.position[0];
const stallZ = (): number => KEYCHAIN_PLACEMENT.position[1];
const stallFacing = (): number => KEYCHAIN_PLACEMENT.facing;

/** A garden cart, not a walk-in booth — smaller than the face-paint counter. */
/** The booth's body, owned by `boothFootprint.ts` — the claim and the mesh both read the same two numbers. */
const STALL_WIDTH = KEYCHAIN_STALL_WIDTH;
const STALL_DEPTH = KEYCHAIN_STALL_DEPTH;
/** How close counts as "at the stall" for the proximity/interact check. */
const REACH = 3.1;

/**
 * How far behind the counter the pop-up screen stands, in metres along the
 * camera's own away-from-viewer axis — past the cart's own footprint
 * (`STALL_WIDTH`/`STALL_DEPTH`, both under 2.2 m) with real clearance, and on
 * the opposite side from the stand point ({@link KeychainShop.standLocalZ},
 * which sits on the *camera-facing* side — see {@link KeychainShop.buildViewBackdrop}),
 * so the two can never collide however either is retuned later.
 */
const BACKDROP_OFFSET = 2.4;

/**
 * How wide and tall the screen is built, in metres.
 *
 * The camera is orthographic (ARCHITECTURE.md), so a flat panel's occluding
 * power does not fall off with distance the way a perspective one's would —
 * only whether it is *big enough* matters, not how far back it stands. Sized
 * generously past the widest real frame this view itself is ever framed at
 * (`CAMERA_VIEW_HEIGHT` / `KEYCHAIN_VIEW_ZOOM` gives ~3.5 m tall at the zoom
 * this view holds; width grows with the screen's own aspect ratio, so this
 * errs large rather than tuning to one browser window) — cheap to overshoot,
 * expensive to leave a gap nobody notices until a wide screen finds it.
 */
const BACKDROP_WIDTH = 42;

/**
 * How tall the screen is built, centred on {@link KeychainShop.groundY} itself
 * (see {@link KeychainShop.buildViewBackdrop} — there is deliberately no
 * separate "centre height" to tune). Pushing the screen back along the away
 * axis ({@link BACKDROP_OFFSET}) shifts its apparent position on screen —
 * the camera is pitched (`CAMERA_PITCH_DEGREES`) — by an amount not worth
 * deriving by hand and re-checking on every future change to either
 * constant: massively over-tall, centred where it already visibly stands
 * (ground level), is robust to that shift in either direction instead of
 * chasing it with a second number.
 */
const BACKDROP_HEIGHT = 24;

/** Thin on purpose — this is a backdrop, not a wall anyone can stand behind. */
const BACKDROP_THICKNESS = 0.4;

/**
 * Tap/hit radius for one keyring's own zone, in metres — deliberately small (a
 * keyring at the display scale is ~15-20 cm wide); the precise hit test is
 * {@link highlightObject}'s real silhouette box, so this only sizes the
 * fallback sphere a hover ray uses when it misses that box, and the coarse
 * circle `check:tap-spacing` measures separation with.
 */
const KEYRING_PICK_RADIUS = 0.16;

// -------------------------------------------------------- rack composition

/**
 * How big a keyring stands on the rack's own counter — independent of
 * `art/models/keychains.ts`'s `KEYCHAIN_WORN_SCALE` (the scale a keyring gets
 * once actually worn on the bag; that file's own header explains why the two
 * do not have to match). Was a bare `1.5`. Jim, 24 August 2026, looking at
 * the locked shop view: *"the charms displayed on the table should be about
 * 2.5x their current on-table size."* `1.5 * 2.5 = 3.75` — the same number as
 * `KEYCHAIN_WORN_SCALE`, but arrived at independently and not derived from it;
 * a future change to one is not expected to move the other.
 */
const RACK_KEYRING_SCALE = 3.75;

/**
 * The rack display grid: three columns, two rows — Jim, 24 August 2026,
 * confirming the layout once the keyrings above got too big for one row to
 * hold: *"six charms total ... 3 columns x 2 rows works."* `KEYCHAIN_KINDS`
 * reads left-to-right, back-row-then-front-row into this grid (see
 * {@link KeychainShop.buildCart}).
 */
const RACK_COLUMNS = 3;
const RACK_ROWS = 2;

/**
 * Where the **back** row sits, in local metres along the counter's depth axis.
 *
 * Unchanged through #418, deliberately. Jim, 25 August 2026: *"space them out a
 * bit more on the table in their y dimension (forward and backward on the
 * table)"* put the two rows `0.75` apart about {@link RACK_CENTRE_LOCAL_Z},
 * landing this row at `-0.395` — and that is as far back as it can safely go:
 * the canopy pole stands at `-STALL_DEPTH / 2 + 0.15` = `-0.6` and rises
 * through the keyrings' own height, so pushing this row towards the counter's
 * back edge would put the middle keyring inside it. #418 asked for the *front*
 * row to come forward ({@link rackFrontRowLocalZ}), which widens the gap from
 * the other end and leaves this constraint alone.
 */
const RACK_BACK_ROW_LOCAL_Z = -0.395;

/** Where the single-row rack used to sit; still the depth the composition centres on. */
const RACK_CENTRE_LOCAL_Z = -0.02;

/** The counter's own top surface depth — `buildCart`'s `top` mesh, one owner. */
const COUNTER_DEPTH = STALL_DEPTH - 0.06;

/**
 * How much clear counter is left in front of the front row's keyrings, in
 * metres.
 *
 * Not zero: the counter's top is a `RoundedBoxGeometry` whose edge curls away
 * over its last few millimetres, and every keyring carries an outline stroke
 * (`addOutline`) that sits proud of its own silhouette. Flush against the
 * measured edge would put both of those over the lip, which reads as a keyring
 * about to fall off rather than one standing at the front of the table.
 */
const COUNTER_EDGE_INSET = 0.04;

/**
 * **Where the front row stands: at the front edge of the table, derived from
 * the counter and the deepest keyring rather than typed.**
 *
 * Jim, 31 August 2026 (#418): *"the keyrings at the front overlap those at the
 * back, bring them forward to the front edge of the table so it is easier to
 * click one or the other."*
 *
 * Local `+Z` is the camera-facing side (the stand point is at `+3.1`), so
 * "forward" is `+Z` and the counter's front edge is at `COUNTER_DEPTH / 2`.
 * The row sits back from it by the **deepest** keyring's own half-depth, so the
 * straight line of the row is set by whichever charm needs the most room and
 * none of the six overhangs — `heart` and `strawberry` are half again as deep
 * as `rainbow`, so a single typed offset would either hang those two over the
 * edge or waste 0.12 m for all six.
 *
 * Measured from the built models at {@link RACK_KEYRING_SCALE} including their
 * lean, not from a table of sizes, for the reason `check:keyring-hang` exists
 * one file over: a number that misses the geometry looks exactly like every
 * other number in a diff.
 */
function rackFrontRowLocalZ(deepestHalfDepth: number): number {
  return COUNTER_DEPTH / 2 - COUNTER_EDGE_INSET - deepestHalfDepth;
}

/**
 * How far each keyring leans off square, in radians — alternating, so the grid
 * does not read as a static shelf of identical ranks.
 */
const RACK_LEAN = 0.18;

/**
 * How far outside the cart's short edge she stands for the locked view's own
 * composition — **not** {@link KeychainShop.standX}/{@link KeychainShop.standZ}
 * (the ordinary walk-up point the path network reaches, on the display's long
 * side). Jim, 24 August 2026: *"make Eleri stand next to the short edge of
 * the table, looking at the table."* {@link KeychainShop.openView} teleports
 * her here the instant the view opens, regardless of which side of the cart
 * she walked up from — so the shot composes the same way every time, not
 * only when she happened to approach from this side.
 */
const VIEW_STAND_CLEARANCE = 0.55;

/**
 * Which short edge she stands beside: `1` is the local `+X` end, `-1` the
 * local `-X` end. Named rather than inlined so the choice — picked by eye,
 * against a real screenshot of this game's one fixed camera angle, for how
 * the shot reads (PR #331) — is a single flag to flip if it ever needs
 * revisiting, not a sign buried in the stand-point maths.
 *
 * `-1`, not `1`: Jim, on the first composed shot (which used `1`): *"position
 * the camera so Eleri is on the far side of the stall, not the near side"* —
 * the camera looks past her at the rack instead of past the rack at her.
 * {@link viewStandX}/{@link viewStandZ} share the rack's own depth
 * ({@link RACK_CENTRE_LOCAL_Z}) and only differ from the rack's centre by
 * this flag's sign along local X, so which side reads as "near" the fixed
 * camera is entirely this sign (the rest of the geometry — angle, zoom,
 * tightness — is untouched, as
 * `StallView.compose` solves all of it off {@link viewStandX}/{@link viewStandZ}
 * rather than hard-coded per side).
 */
const VIEW_STAND_SIDE = -1;

/**
 * **How the locked view is framed, replacing two hand-tuned constants.**
 *
 * Jim, 24 August 2026, on this shot: *"the camera at the right distance so the
 * character and the stall both fit into the view with only a very small gap
 * around the edge of the screen."* That was answered with two numbers found by
 * screenshotting the built view — `VIEW_FOCUS_PLAYER_WEIGHT = 0.43` (how far
 * the focus was pulled from the rack towards her) and `KEYCHAIN_VIEW_ZOOM =
 * 4.25` — and the second one said so in its own comment: *"tuned by eye against
 * a real screenshot of the built view, not computed from the frustum maths."*
 *
 * The screenshot was of a desktop window, and that is issue #418. On a 390 × 844
 * phone in portrait, `IsoCamera.applyFrustum`'s height-led framing gives a
 * half-width of **1.294 m** where a 16:9 desktop gets 3.137 m. The six keyrings
 * spanned screen-right `[-0.55, +1.92]` about that focus, so `strawberry` sat
 * **0.63 m** outside the right edge and `rumi` 0.53 m outside — invisible, and
 * therefore unchoosable, on the one screen the game is most played on.
 *
 * Both numbers are now derived, in {@link KeychainShop.buildCart} and
 * {@link KeychainShop.viewContent}:
 *
 * - **The focus is the centre of the content**, not a weighting between two
 *   subjects. That is what the 0.43 was reaching for — its comment describes
 *   nudging *"until the gap either side of the two subjects came out even"* —
 *   and centring the box achieves it exactly rather than approximately. It is
 *   also the larger half of the fix: the content is only 2.46 m wide, so a
 *   centred frame needs 1.23 m of half-width against the 1.92 m an off-centre
 *   one demanded. Most of the overflow was composition, not distance.
 * - **The zoom is asked of the camera every frame** (`IsoCamera.zoomToFit`),
 *   because width and height do not run out on the same screen — see that
 *   method's own comment. A phone gets the pull-back it needs, a desktop keeps
 *   its tight shot, and a child turning her phone sideways reframes for free.
 *
 * `CAMERA_ZOOM_MAX` was raised specifically to make room for the old 4.25
 * constant; it stays where it is, as the ceiling a derived zoom is clamped to.
 */
const VIEW_MARGIN = 0.08;

/**
 * The height the child in shot is framed to, in metres — **the tallest the park
 * can build**, not the default one.
 *
 * `KID_HEIGHT` is 2.12 and would be the obvious choice; `TALLEST_CHILD_HEIGHT`
 * is 2.97, because a party hat adds 0.85 m and children wear hats in shops. A
 * frame sized to the average child crops the top off an above-average one, and
 * it does it only for the children who chose the tall hat — the worst possible
 * distribution for a bug. `kid.ts` keeps this honest: a procgen invariant
 * re-measures every hair × hat combination on every seed and fails if any built
 * child exceeds it, so this cannot go stale when a new hat lands.
 */
const VIEW_CHILD_HEIGHT = TALLEST_CHILD_HEIGHT;

/** One keyring on the rack (`StallView.ts`'s `StallThing`, and whose keyring it is). */
interface RackKeyring extends StallThing {
  readonly kind: KeychainKind;
  /** `shops/catalogue.ts`'s id for it: `keychain.${kind}`. */
  readonly id: string;
}

/**
 * **The rack's chip is a picture of a keyring on it** (`ui/thingIcon.ts`; Jim,
 * 21 Dec 2026: *"all the stalls also do this"*): the first one hung there.
 */
function firstKeyring(): IconThing | null {
  const item = keychainItems()[0];
  return item ? { kind: 'item', item } : null;
}

export class KeychainShop implements GameSystem {
  readonly name = 'keychainShop';
  readonly group = new Group();

  private readonly standX: number;
  private readonly standZ: number;
  private readonly groundY: number;
  /** {@link standX}/{@link standZ}, in the cart's own local frame — how far out in front of it counts as "arrived". */
  private readonly standLocalZ: number;

  /**
   * Where she stands for the locked view's own composition — beside the
   * cart's short edge, **not** {@link standX}/{@link standZ} (the ordinary
   * walk-up point on the display's long side). See {@link VIEW_STAND_CLEARANCE}'s
   * own doc comment.
   */
  private readonly viewStandX: number;
  private readonly viewStandZ: number;

  /** Every keyring stood on the counter, built once in {@link buildCart}. */
  private readonly rack: RackKeyring[] = [];
  /**
   * The cart's drawn parts it is solid as (#891), noted by {@link buildCart}
   * and made solid by {@link buildCollision}. Meshes, never a group: static
   * batching takes a merged mesh off its parent, and a group walked
   * afterwards would come back empty.
   */
  private readonly drawnSolids: { readonly parts: readonly Mesh[]; readonly shape: SolidShape; readonly what: string }[] = [];

  /**
   * **The screen axes this view frames against — the rig's, over this stall.**
   *
   * The camera never turns (ARCHITECTURE.md, "One camera angle, forever"), but
   * on the sphere it *leans*: `IsoCamera` carries its whole rig through the tilt
   * at its focus. This was a module constant, `screenBasis3D(yaw, pitch)` — the
   * flat basis, the shot at the park's centre — and the rack was framed about a
   * camera angle the game does not render: `check:keyring-view` measured a drift
   * of **6.07e-2** against `IsoCamera`'s own axes at scale 1.
   *
   * Solved once per stall, at the stall's own anchor, because the stall does not
   * move. The view's focus sits a little off that anchor; the check states the
   * residual that costs (the up field turns by distance / sphere radius).
   */
  readonly viewBasis = screenBasis3DAt(
    { x: stallX(), y: terrainHeight(stallX(), stallZ()), z: stallZ() },
    CAMERA_YAW_DEGREES * DEG,
    CAMERA_PITCH_DEGREES * DEG,
  );

  /** The pop-up privacy screen round the back of the cart — see {@link buildViewBackdrop}. */
  private readonly backdrop = new Group();

  /** Player one, for `/keychain-stall`. */
  private player: Player | null = null;
  /** Everybody in the park: whoever opens the rack is served. */
  private players: ParkPlayers | null = null;

  /** The rack looked into: the shot, the lit keyring, her turn, the way out (`StallView.ts`). */
  private readonly view: StallView<RackKeyring>;

  constructor(physics: Physics) {
    this.group.name = 'keychainShop';

    this.groundY = terrainHeight(stallX(), stallZ());
    this.group.position.set(stallX(), this.groundY, stallZ());
    this.group.rotation.y = stallFacing();
    // The cart, its canopy, the rack, the sparkle pool and the pop-up backdrop
    // are all children of this one group, so leaning the group is what keeps
    // them a single rigid object. Tilting any of them individually would swing
    // it about its own centre and pull the cart apart.
    standOnSphere(this.group);

    const stand = STALL_STANDS_BY_ID.get('keychain');
    if (!stand) throw new Error('KeychainShop: no stand point in STALL_PLACEMENTS.keychain');
    this.standX = stand.x;
    this.standZ = stand.z;
    [, this.standLocalZ] = this.toLocal(this.standX, this.standZ);

    // The locked view's own stand point: beside the cart's short edge
    // (`VIEW_STAND_SIDE`'s local +X end, or the -X end), out by
    // `VIEW_STAND_CLEARANCE` — see that constant's own doc comment for why
    // this is not `standX`/`standZ`.
    //
    // `VIEW_STAND_SIDE * (STALL_WIDTH / 2 + VIEW_STAND_CLEARANCE)`, **not**
    // `VIEW_STAND_SIDE * STALL_WIDTH / 2 + VIEW_STAND_CLEARANCE`: the earlier
    // form only mirrored the half-width through `VIEW_STAND_SIDE`, adding the
    // clearance unmirrored — harmless while the flag only ever held `1` (it
    // still pushed further out), but on `-1` it pulls the *opposite* way,
    // partly cancelling the half-width instead of extending past it. At this
    // file's actual constants that put her only 0.5 m out (`1.05 - 0.55`)
    // instead of the intended 1.6 m (`1.05 + 0.55`) — nearly on top of the
    // rack rather than beside it, which is what briefly turned this into a
    // literal on-camera face-plant into the keyrings once the flag was first
    // flipped for real (PR #331, 24 August 2026). Mirroring the whole sum
    // keeps the two sides at an equal, correct distance from the cart.
    [this.viewStandX, this.viewStandZ] = this.toWorld(
      VIEW_STAND_SIDE * (STALL_WIDTH / 2 + VIEW_STAND_CLEARANCE),
      RACK_CENTRE_LOCAL_Z,
    );

    this.view = new StallView<RackKeyring>({
      group: this.group,
      basis: this.viewBasis,
      margin: VIEW_MARGIN,
      pickRadius: KEYRING_PICK_RADIUS,
      holding: 'the keychain rack',
      closeLabel: 'Close the keyring rack',
      verb: 'Wear',
      // Her back to the camera, and the keyring on it.
      showFacing: CAMERA_YAW_DEGREES * DEG + Math.PI,
      backdrop: this.backdrop,
      actions: (keyring, by) => this.keyringActions(keyring, by),
    });
    this.buildCart();
    this.buildCollision(physics);
    this.buildViewBackdrop();
  }

  attachPlayer(player: Player): void {
    this.player = player;
    this.view.attachPlayer(player);
  }

  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }

  /** Called by `World.mountUi`, after the HUD exists. */
  mountUi(uiRoot: HTMLElement): void {
    this.view.mountUi(uiRoot);
  }

  /** The rack, looked into: what the camera and the controls ask. */
  get stallView(): StallView<RackKeyring> {
    return this.view;
  }

  get viewOpen(): boolean {
    return this.view.isOpen;
  }

  get viewFocus(): Readonly<Vector3> {
    return this.view.viewFocus;
  }

  get viewContent(): ContentFrame {
    return this.view.viewContent;
  }

  get viewRequiredContent(): ContentFrame {
    return this.view.viewRequiredContent;
  }

  get viewMargin(): number {
    return this.view.viewMargin;
  }

  get viewSubjects(): readonly FramedSubject[] {
    return this.view.viewSubjects;
  }

  get viewRequiredSubjects(): readonly FramedSubject[] {
    return this.view.requiredSubjects;
  }

  get viewClosestKeyringGap(): number {
    return this.view.closestGap;
  }

  viewZoom(camera: ViewCamera): number {
    return this.view.viewZoom(camera);
  }

  /**
   * Either the one "enter the shop" zone, or the six keyrings — never both at
   * once. See this file's own header for why, and `scripts/check-tap-spacing.mts`
   * / `test/procgen/parkFacts.ts` for how both states get checked even though
   * a single snapshot only ever shows one.
   */
  interactZones(by?: Actor): InteractZone[] {
    return this.view.serves(by) ? this.view.zones(by) : [this.shopEntryZone()];
  }

  update(context: FrameContext): void {
    this.view.update(context);
  }

  openView(by?: Actor): void {
    this.view.open(by);
  }

  closeView(): void {
    this.view.close();
  }

  /**
   * Opens the view straight away — the deep link's own entry point
   * (`Game.ts`'s `boardRide` table, `/keychain-stall`). A real walk-up would
   * press the chip after arriving at `standX`/`standZ`; this skips that,
   * since {@link openView} itself teleports her to the view's own composed
   * stand point the instant it opens regardless of where she started from.
   */
  requestOpen(): boolean {
    if (!this.player || this.player.riding) return false;
    // Player one by name, so its cross goes in her own part of the screen.
    this.beginView(this.players?.any ? this.players.first : undefined);
    return true;
  }

  dispose(): void {
    this.view.dispose();
    disposeGroup(this.group);
  }

  /**
   * The whole cart — the one "enter the shop" trigger (see this file's own
   * header). Standing this close and pressing E, or tapping the rack, opens
   * the zoomed picker; the six keyrings are not their own zones again until it
   * does. `highlight` names the whole group so the rainbow outline (and the
   * tap hit-test, which prefers a named object's real bounding box over
   * `pickRadius`) reads as "the cart", not a plain circle floating over it.
   */
  private shopEntryZone(): InteractZone {
    return {
      id: 'stall:keychain',
      label: 'Keyring Rack!',
      x: stallX(),
      y: this.groundY,
      z: stallZ(),
      pickRadius: REACH,
      standX: this.standX,
      standZ: this.standZ,
      standRadius: REACH,
      highlight: highlightObject(this.group),
      everyone: true,
      actions: (by) => {
        const her = by?.player ?? this.player;
        if (!her || her.riding || this.view.resting) return [];
        // One child at a time: the other is told whose turn it is.
        if (this.view.isOpen) return takenChip(someoneIsHere(this.view.occupant ?? this.players?.first));
        return pressAction('See the keyrings!', (by) => this.beginView(by), 'key', firstKeyring());
      },
    };
  }

  /** {@link shopEntryZone}'s run body: the chime, then the state flip. */
  private beginView(by?: Actor): void {
    if (this.view.isOpen) return;
    playOpenChime();
    this.openView(by);
  }

  // -------------------------------------------------------------- internals

  /**
   * "Wear the Star!" / "Collect the Heart!" / "Take off the RiPika!" — one
   * chip, evaluated live off the real inventory, exactly the way the train's
   * platform offers "Get off" only while it stands there (`ParkTrain.stationActions`).
   */
  private keyringActions(keyring: RackKeyring, by?: Actor): readonly ZoneAction[] {
    const item = keychainItems().find((entry) => entry.id === keyring.id);
    if (!item) return [];
    const shortName = item.displayName.replace(/ Keychain$/, '');

    // Her own things: what she wears and what she has.
    const state = storeOf(by).get();
    const wornId = state.inventory.find((entry) => entry.uid === state.wornKeychainUid)?.id;
    if (wornId === keyring.id) {
      return pressAction(`Take off the ${shortName}!`, (by) => this.takeOff(by), 'bag', { kind: 'item', item });
    }

    const owned = ownedKeychainIds(state.inventory).has(keyring.id);
    const verb = owned ? 'Wear' : shopWords().verb;
    return pressAction(`${verb} the ${shortName}!`, (by) => this.pickKeychain(keyring, by), item.icon, { kind: 'item', item });
  }

  /**
   * "I want that one" — for an owned keyring this only ever wears it; for an
   * unowned one it collects it first (`gameStore.buy`, price 0) and wears
   * the copy just bought, the same "it's yours, and it's on you" beat a
   * purchased jet pack gets (`CharacterStore.buy`'s own `wornJetpackUid` line).
   */
  private pickKeychain(keyring: RackKeyring, by?: Actor): void {
    const store = storeOf(by);
    const state = store.get();
    const existing = state.inventory.find((item) => item.id === keyring.id);
    if (existing) {
      store.setWornKeychain(existing.uid);
      store.tellAgain(keyring.id);
      this.view.show();
      return;
    }

    const item = keychainItems().find((entry) => entry.id === keyring.id);
    if (!item) return;
    const firstEver = ownedKeychainIds(state.inventory).size === 0;
    const acquisition = store.buy(shopItemToPurchase(item));
    if (acquisition.outcome !== 'kept') return; // price 0 never refuses, but the type still allows it

    store.setWornKeychain(acquisition.item.uid);
    if (firstEver) discoverSecret('secret.keychain', store);
    const { x, y, z } = keyring.root.position;
    this.view.sparkle({ x, y: y + 0.16, z });
    playSurpriseChime();
    this.view.show();
  }

  private takeOff(by?: Actor): void {
    storeOf(by).setWornKeychain(null);
    playOpenChime();
    this.view.show();
  }

  /**
   * Local → world, for this stall's own fixed position and yaw — one owner,
   * shared by {@link buildCollision}'s wall corners and {@link buildCart}'s
   * per-keyring zone positions, rather than the same trig written out twice.
   */
  private toWorld(localX: number, localZ: number): [number, number] {
    const sin = Math.sin(stallFacing());
    const cos = Math.cos(stallFacing());
    return [stallX() + localX * cos + localZ * sin, stallZ() - localX * sin + localZ * cos];
  }

  /** {@link toWorld}'s inverse — used once, to read {@link standLocalZ} off the stall's own proven-reachable stand point. */
  private toLocal(worldX: number, worldZ: number): [number, number] {
    const sin = Math.sin(stallFacing());
    const cos = Math.cos(stallFacing());
    const dx = worldX - stallX();
    const dz = worldZ - stallZ();
    return [cos * dx - sin * dz, sin * dx + cos * dz];
  }

  /**
   * The cart: a little two-wheeled trolley with a counter, and the six real
   * keyring models stood up on it as a display rack — the origin-at-the-base
   * convention `art/models/keychains.ts` was built for means they can stand
   * here with no offset maths at all. This rack is also the shop's whole
   * picker (see this file's own header): every keyring built here is handed
   * to {@link interactZones} as its own tappable, wearable thing.
   */
  private buildCart(): void {
    const halfWidth = STALL_WIDTH / 2;
    const woodMaterial = toonMaterial(PALETTE.wood);
    const trimMaterial = toonMaterial(ART.miniLilac);
    const topMaterial = toonMaterial(PALETTE.woodLight);
    const wheelMaterial = toonMaterial(ART.ink);

    const body = solid(new Mesh(new RoundedBoxGeometry(STALL_WIDTH, 0.55, STALL_DEPTH, 2, 0.05), woodMaterial));
    body.position.set(0, 0.55, 0);
    this.group.add(body);
    addOutline(body, 0.014);

    const top = solid(new Mesh(new RoundedBoxGeometry(STALL_WIDTH - 0.08, 0.06, STALL_DEPTH - 0.06, 2, 0.03), topMaterial));
    top.position.set(0, KEYCHAIN_CART_BOARD_Y, 0);
    this.group.add(top);

    // A cheerful trim band round the counter's skirt.
    const skirt = solid(new Mesh(new RoundedBoxGeometry(STALL_WIDTH - 0.04, 0.12, STALL_DEPTH - 0.04, 2, 0.04), trimMaterial));
    skirt.position.set(0, 0.32, 0);
    this.group.add(skirt);
    // The cart's body, solid right through to its top board, as one box. The
    // wheels are left out: they stand 11 cm proud of its front, and a box
    // round them would stand her off the counter by as much all the way up.
    this.drawnSolids.push({ parts: [body, top, skirt], shape: 'box', what: 'stall booth' });

    // Two wheels, so it reads as a cart she could push rather than a fixed
    // booth — a smaller, friendlier silhouette than the face-paint stall's.
    for (const side of [-1, 1] as const) {
      const wheel = solid(new Mesh(new CylinderGeometry(0.16, 0.16, 0.06, 10), wheelMaterial));
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * (halfWidth - 0.02), 0.16, STALL_DEPTH / 2 - 0.05);
      this.group.add(wheel);
      addOutline(wheel, 0.01);
    }

    // A parasol overhead — small, round, striped, so the cart still reads
    // clearly from the fixed isometric camera among the garden's foliage.
    const poleMaterial = toonMaterial(ART.cream);
    const pole = solid(new Mesh(new CylinderGeometry(0.03, 0.03, 1.35, 8), poleMaterial));
    pole.position.set(0, 1.55, KEYCHAIN_PARASOL_Z);
    this.group.add(pole);
    this.drawnSolids.push({ parts: [pole], shape: 'hull', what: 'stall parasol' });
    const canopyParts: Mesh[] = [];

    const canopyColours = [PALETTE.markerPink, ART.miniLilac];
    const wedges = 8;
    for (let i = 0; i < wedges; i += 1) {
      const angle0 = (i / wedges) * Math.PI * 2;
      const wedge = solid(
        new Mesh(
          new CylinderGeometry(KEYCHAIN_PARASOL_RADIUS, KEYCHAIN_PARASOL_RADIUS, 0.1, 1, 1, false, angle0, (Math.PI * 2) / wedges),
          toonMaterial(canopyColours[i % 2] ?? PALETTE.markerPink),
        ),
      );
      wedge.scale.set(1, 0.35, 1);
      wedge.position.set(0, KEYCHAIN_PARASOL_Y, KEYCHAIN_PARASOL_Z);
      this.group.add(wedge);
      canopyParts.push(wedge);
    }
    const canopyCap = solid(new Mesh(new SphereGeometry(0.06, 10, 5), poleMaterial));
    canopyCap.position.set(0, 2.24, KEYCHAIN_PARASOL_Z);
    this.group.add(canopyCap);
    // The canopy apart from its pole: one hull of both would be a cone from
    // the pole's foot out to the canopy's rim, over half the counter.
    canopyParts.push(canopyCap);
    this.drawnSolids.push({ parts: canopyParts, shape: 'hull', what: 'stall parasol' });

    // The six keyrings themselves, stood on the counter as a display rack —
    // {@link RACK_COLUMNS} x {@link RACK_ROWS}, at {@link RACK_KEYRING_SCALE}
    // (was one row at a smaller scale — see that constant's own doc comment
    // for why it grew and needed the second row), alternating a slight lean
    // so the grid does not read as a static shelf of identical ranks. Each
    // one's real world position is recorded into {@link rack} for
    // {@link interactZones} to build a tap target from.
    const rackWidth = STALL_WIDTH - 0.5;
    const keyringLocalY = 0.885;

    // The grid has exactly two named depths ({@link RACK_BACK_ROW_LOCAL_Z} and
    // {@link rackFrontRowLocalZ}), one held off the canopy pole and one set at
    // the counter's front edge — neither is interpolated, because neither is
    // free. So a seventh keyring kind would not open a third row, it would
    // silently stack on top of the front one, invisible in a diff and visible
    // only as two charms occupying one spot. Say so at build time instead.
    if (KEYCHAIN_KINDS.length !== RACK_COLUMNS * RACK_ROWS) {
      throw new Error(
        `KeychainShop: the rack is ${RACK_COLUMNS}x${RACK_ROWS} but there are ` +
          `${KEYCHAIN_KINDS.length} keyring kinds. Give every row its own depth in ` +
          `KeychainShop.ts before adding one.`,
      );
    }

    // Built and measured before any of them is placed, because where the front
    // row stands depends on the deepest of the six — see
    // {@link rackFrontRowLocalZ}. The wrapper carries the position/rotation
    // this keyring sits at on the rack and stays unscaled; `handle.root` — the
    // actual model, reset to identity local position/rotation — carries
    // RACK_KEYRING_SCALE as the wrapper's one child. See `RackKeyring.root`'s
    // own doc comment for why: scaling `handle.root` directly (the old code)
    // broke the highlight shell's own "nothing is ever scaled" invariant and
    // ballooned the rainbow outline to 3.75x size.
    const built = KEYCHAIN_KINDS.map((kind, index) => {
      const handle = createKeychain(kind);
      handle.root.position.set(0, 0, 0);
      handle.root.rotation.set(0, 0, 0);
      handle.root.scale.setScalar(RACK_KEYRING_SCALE);
      const wrapper = new Group();
      wrapper.add(handle.root);
      // The model's own box, in the wrapper's frame, taken while the wrapper is
      // still the identity — before the lean, the stall's facing or the
      // sphere's tilt. See `RackKeyring.ownBox`.
      wrapper.updateMatrixWorld(true);
      const ownBox = new Box3().setFromObject(wrapper);
      wrapper.rotation.y = (index % 2 === 0 ? 1 : -1) * RACK_LEAN;
      // At the origin with only its lean applied, so the box comes out in the
      // cart's own local frame — the frame `rackFrontRowLocalZ` insets from.
      wrapper.updateMatrixWorld(true);
      const box = new Box3().setFromObject(wrapper);
      return { kind, wrapper, ownBox, halfDepth: Math.max(-box.min.z, box.max.z) };
    });
    let deepestHalfDepth = 0;
    for (const one of built) deepestHalfDepth = Math.max(deepestHalfDepth, one.halfDepth);
    const frontRowLocalZ = rackFrontRowLocalZ(deepestHalfDepth);

    built.forEach(({ kind, wrapper, ownBox }, index) => {
      const column = index % RACK_COLUMNS;
      const row = Math.floor(index / RACK_COLUMNS);
      const tColumn = RACK_COLUMNS > 1 ? column / (RACK_COLUMNS - 1) : 0.5;
      const localX = -rackWidth / 2 + tColumn * rackWidth;
      // Back row where it has always been (the canopy pole is right behind it);
      // front row out at the table's front edge, per #418.
      const localZ = row === 0 ? RACK_BACK_ROW_LOCAL_Z : frontRowLocalZ;
      wrapper.position.set(localX, keyringLocalY, localZ);
      this.group.add(wrapper);

      // **Where the keyring is drawn**, read off the wrapper once the cart's
      // own transform is applied — never `toWorld(localX, localZ)` plus a
      // height up world Y. The cart is leaned onto the sphere
      // (`standOnSphere`, in the constructor), and a flat sum ignores that
      // lean: the tap zone then sits beside the charm it names, and the
      // screen spacing `viewZoom` frames against is the spacing of points
      // nobody draws. The lean is distance / sphere radius, so the error grew
      // with how far out the park put the stall: swept over every facing, a
      // stall 60 m out measured a closest gap of 0.193 m where the drawn rack
      // has 0.333 m, and the same stall on the far side 0.436 m — the seed's
      // placement, not the rack, decided whether a fingertip fit.
      this.group.updateMatrixWorld(true);
      const drawn = wrapper.getWorldPosition(new Vector3());
      // Same lateral offset as the keyring itself, but out at the stall's own
      // proven-clear stand depth — never the counter's own `localZ`, which
      // sits inside `buildCollision`'s walls (see `RackKeyring.standX`'s own
      // doc comment). Both keyrings in a column share one stand point: the
      // depth a child stands at to reach the counter does not change row to
      // row, only which column she is squared up to.
      const [standX, standZ] = this.toWorld(localX, this.standLocalZ);
      this.rack.push({
        kind,
        id: `keychain.${kind}`,
        // `stall:` prefixed, so `parkFacts.ts`'s `entrances` finds all six.
        zoneId: `stall:keychain:${kind}`,
        what: kind,
        root: wrapper,
        ownBox,
        x: drawn.x,
        y: drawn.y,
        z: drawn.z,
        standX,
        standZ,
      });
    });

    // Neither the keyrings nor her stand point ever move, so once is enough.
    this.group.updateMatrixWorld(true);
    this.view.compose(this.rack, { x: this.viewStandX, y: this.groundY, z: this.viewStandZ }, VIEW_CHILD_HEIGHT);
  }

  /** The cart's solids. */
  private buildCollision(physics: Physics): void {
    // **As solid as it is drawn** (#891): the cart's body, the parasol's pole
    // and its canopy. The keyrings on the counter are things she picks, not
    // things she bumps, and are not solid.
    physics.ownedBy('booth', () => {
      for (const { parts, shape, what } of this.drawnSolids) physics.solid(parts, shape, what);
    });
  }

  /**
   * A pop-up screen behind the cart — the "dedicated stripped-down scene"
   * this feature needs without actually needing a second scene.
   *
   * Jim, 24 August 2026, on the just-verified zoom: *"in view: only the
   * charms, and the player's model."* Measured against the real zoomed shot,
   * the rack's own garden setting — a lamp post, a hedge, a neighbouring
   * stall, a wandering NPC — filled a good third of the frame. The camera
   * never turns (ARCHITECTURE.md, "One camera angle, forever") and is
   * orthographic, so a single flat panel standing anywhere behind the
   * subject, facing back along the camera's own fixed direction, occludes
   * *everything* behind it in that direction — near or far, tall building or
   * low hedge, it makes no difference, because an orthographic ray does not
   * converge the way a perspective one does. That is what makes one plank of
   * geometry the cheap, robust fix here, rather than hiding the world's own
   * systems by hand: every system this stall does not know the name of would
   * silently stay visible, which is exactly the "a hole nobody notices"
   * failure shape CLAUDE.md's "anything that looks solid must be solid" is
   * about, aimed at a camera frame instead of a collider.
   *
   * `CAMERA_YAW_DEGREES` is the same constant every other camera-relative
   * thing in this codebase already reads (`entrance/arrivalSightline.ts`'s
   * `TOWARDS_CAMERA`, `Player.ts`'s own default facing) — turned round by π
   * to point *away* from the camera instead of towards it, then converted
   * into this stall's own local frame the same way {@link toWorld} does
   * (`Player.facing`'s `atan2(x, z)` convention: a direction with angle θ is
   * `(sin θ, cos θ)`, and `rotation.y = θ` turns an object's own local +Z to
   * point that way — so setting the panel's `rotation.y` to this angle turns
   * its thin axis, and therefore its wide face, to look straight back down
   * the camera's own line of sight).
   *
   * Offset from the counter along that same away direction
   * ({@link BACKDROP_OFFSET}) — the opposite side from the stand point, which
   * sits on the *camera-facing* side (positive {@link standLocalZ}), so
   * however either number is retuned later the two can never end up
   * intersecting.
   *
   * The mesh itself is built once, here, but {@link backdrop} is deliberately
   * left **unparented** until {@link openView} actually attaches it, and
   * {@link closeView} detaches it again — not merely hidden behind
   * `visible = false`. A screen this tall (`BACKDROP_HEIGHT`) sitting
   * permanently in the scene graph, even invisible, is real geometry a
   * procgen sweep can find: `test/procgen/invariants.ts`'s Sky Cruiser
   * flight-clearance check does exactly that, and did (CI, not a local
   * check — see this feature's own PR). Attached only while a child could
   * conceivably be looking at it is also the more honest description of
   * "pop-up": the rest of the time there is no screen there to trip over,
   * not an invisible one.
   */
  private buildViewBackdrop(): void {
    const awayFromCameraLocalAngle = CAMERA_YAW_DEGREES * DEG + Math.PI - stallFacing();
    const awayX = Math.sin(awayFromCameraLocalAngle);
    const awayZ = Math.cos(awayFromCameraLocalAngle);

    const wall = solid(
      new Mesh(
        new BoxGeometry(BACKDROP_WIDTH, BACKDROP_HEIGHT, BACKDROP_THICKNESS),
        toonMaterial(ART.miniLilac),
      ),
    );
    wall.rotation.y = awayFromCameraLocalAngle;
    wall.position.set(awayX * BACKDROP_OFFSET, 0, awayZ * BACKDROP_OFFSET);
    this.backdrop.add(wall);
    // Deliberately not `this.group.add(this.backdrop)` here — see this
    // method's own doc comment. `openView`/`closeView` own attaching it.
  }
}

// ------------------------------------------------------------------ helpers

function ownedKeychainIds(inventory: readonly InventoryItem[]): Set<string> {
  const owned = new Set<string>();
  for (const item of inventory) {
    if (item.kind === 'keychain') owned.add(item.id);
  }
  return owned;
}

/** `ShopItem` already satisfies `PurchaseSpec` with fields to spare — same call `SpookyHouse.collectCandy` makes. */
function shopItemToPurchase(item: ShopItem) {
  return {
    id: item.id,
    kind: item.kind,
    displayName: item.displayName,
    icon: item.icon,
    category: item.category,
    shopId: item.shopId,
    price: item.price,
    carryable: item.carryable,
  };
}

function disposeGroup(root: Group): void {
  root.traverse((object) => {
    const mesh = object as Partial<Mesh>;
    mesh.geometry?.dispose();
  });
}

/** The store of the child a thing is done for: her own, or player one's where nobody is named. */
function storeOf(by?: Actor): CharacterStore {
  return by?.store ?? gameStore;
}
