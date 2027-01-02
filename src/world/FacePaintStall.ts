import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { KeeperFace } from './KeeperFaces';
import { lazyView } from '../boot/lazyView';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { OverlayPause } from '../core/overlayPause';
import { PALETTE } from '../core/palette';
import { STALL_PLACEMENTS, STALL_STANDS_BY_ID } from '../minigames/stallPlacement';
import {
  FACE_PAINT_AWNING_TILT,
  FACE_PAINT_AWNING_Y,
  FACE_PAINT_AWNING_Z,
  FACE_PAINT_BACK_WALL_HEIGHT,
  FACE_PAINT_BACK_WALL_THICKNESS,
  FACE_PAINT_POST_HEIGHT,
  FACE_PAINT_COUNTER_BOARD_Y,
  FACE_PAINT_STALL_DEPTH,
  FACE_PAINT_STALL_WIDTH,
} from '../minigames/boothFootprint';
import { Rng } from '../core/mathUtils';
import { ART } from '../art/style/artPalette';
import { addOutline, decal, solid, toonMaterial } from '../art/style/materials';
import {
  createFacePaintOverlay,
  FACE_PAINT_DESIGNS,
  type FacePaintDesign,
  type FacePaintControl,
  type FacePaintOverlayHandle,
} from '../art/style/faces';
import { createKeeper } from '../art/models/keeper';
import { KEEPER_LOOKS } from '../art/models/keeperLooks';
import { attachFacePaint, KID_FACE } from '../art/models/kid';
import { clothesOf } from '../entities/kidLook';
import { isFacePaintDesign } from '../entities/kidDressing';
import { pressAction, takenChip, type InteractZone } from './interact';
import { someoneIsHere, type Actor, type ParkPlayers } from './players';
import { highlightObject } from './highlight';
import { placeOnSphere, standOnSphere, terrainHeight } from './terrain';
import type { Physics, SolidShape } from '../physics/Physics';
import type { FrameContext, GameSystem } from '../core/types';
import type { Player } from '../entities/Player';
import { gameStore } from '../state';
import type { CharacterStore } from '../state/store';
import { playOpenChime, playSurpriseChime } from '../ui/chime';
import { setDataFlag } from '../ui/dataFlag';
import { queuePictureWarm, thingIcon, type IconThing } from '../ui/thingIcon';
import { FacePaintPanel, type FacePaintLook } from '../ui/FacePaintPanel';
import { paintedNpcFaces, registerFacePaintStall } from '../entities/npc/wanderDriver';
import { notToon } from '../art/style/notToon';

/**
 * The face-painting stall — a striped booth in the garden where the player
 * (and, occasionally, a passing child) gets a cute design painted on.
 *
 * FILE OWNERSHIP (parallel PRs in flight — see the handoff note this PR
 * shipped with): this file, the additive face-paint section at the bottom of
 * `art/style/faces.ts`, `ui/FacePaintPanel.ts`, one wiring block in
 * `World.ts`, one additive block in `entities/npc/wanderDriver.ts`, and the
 * additive `PlayerState.facePaint` field. Nothing else.
 *
 * This is deliberately NOT a mini-game (contrast
 * `minigames/stalls.ts`, which this file borrows *placement conventions* from — facing
 * the counter down +Z, staying clear of anchor plots, a straight-line stand
 * point — but not one line of code, since importing from `minigames/` into
 * `world/` would be a backwards layering dependency). Walking up / tapping
 * opens a small HUD picker right here in the park; there is no separate
 * world to wipe to.
 *
 * See `paintOverlay` below for how a design ends up on the player's actual
 * face, and the additive block in `wanderDriver.ts` for how a background
 * child gets one too.
 */

// ---------------------------------------------------------------- placement

/**
 * On the lawn west of the fountain plaza, mirroring the rail racer stall's own
 * placement across the X axis (`minigames/stalls.ts`'s `STALLS[0].position`,
 * `[9.8, -4.8]`) — same distance from the plaza, opposite side, so the two
 * stalls read as a matched pair of fairground booths rather than one being an
 * afterthought. Checked against `world/anchors.ts` (nearest plot, `ballPit` at
 * `[-9, -15]`, is over 10 m away) and the hand-authored wall runs in
 * `Scenery.ts` (nearest, the `[-10, 2]`–`[-4, 1]` wood run, is ~6.8 m away).
 * Confirmed clear by eye in the running game (see PROGRESS-FACEPAINT.md).
 */
/**
 * Position, yaw and stand point all come from `minigames/stallPlacement.ts`,
 * which is the one table `world/paths.ts` grows its spurs from. This booth
 * used to derive its own from `placedEntry` plus two local constants, and a
 * booth whose stand point only it knows about is a booth the path network
 * cannot lead to — the bug behind issue #114. One table, one formula.
 */
/** A view: the stall follows the layout the park's driver decided. */
const FACE_PAINT_PLACEMENT: (typeof STALL_PLACEMENTS)['facePaint'] = lazyView(() => STALL_PLACEMENTS.facePaint);
// Read inside functions only, never at module scope: a plan-view read while
// this module is being imported forces the whole plan to solve synchronously
// inside whatever boot slice imported it — measured by `check:park-boot` as
// one 3031 ms lump (181 dropped frames) before these became functions.
const stallX = (): number => FACE_PAINT_PLACEMENT.position[0];
const stallZ = (): number => FACE_PAINT_PLACEMENT.position[1];
const stallFacing = (): number => FACE_PAINT_PLACEMENT.facing;

/** The booth's body, owned by `boothFootprint.ts` — the claim and the mesh both read the same two numbers. */
const STALL_WIDTH = FACE_PAINT_STALL_WIDTH;
const STALL_DEPTH = FACE_PAINT_STALL_DEPTH;
/** How close counts as "at the stall" for the proximity/interact check. */
const REACH = 3.2;

// ---------------------------------------------------------------- npc paint

/**
 * How many background children may show a paint decal at once. Matches
 * `MAX_CONCURRENT_PAINTED` in `wanderDriver.ts`'s additive block — see the
 * comment there for why the two numbers have to agree.
 */
const NPC_DECAL_POOL = 4;
/** Generic skull radius for the decal's curvature — nobody stands close enough to notice it's approximate. */
const NPC_DECAL_RADIUS = 0.6;
/** Rough head height above the feet for an average-scaled background child. */
const NPC_HEAD_OFFSET = 1.3;

/** Scratch for `updateNpcDecals` — one for the whole module, never for a caller to keep. */
const _flat = /* @__PURE__ */ new Vector3();

/** The counter's middle, and how deep its top is, in the booth's own frame. */
const COUNTER_Z = 0.75;
const COUNTER_DEPTH = 0.7;
/** How long the world-side cutscene (painter leans in, sparkles) lasts. */
const PAINTING_DURATION = 1.6;
const SPARKLE_COUNT = 7;

export class FacePaintStall implements GameSystem {
  readonly name = 'facePaintStall';
  /**
   * **The booth, and nothing that is anywhere else.** It is the stall's rainbow
   * outline and its pick box (`world/pickBox.ts`), so everything under it is
   * measured as the stall — see {@link npcDecalRoot} for what used to be here
   * and must not be.
   */
  readonly group = new Group();
  /**
   * **The painted faces worn by children wandering the park** — a root of
   * their own, at an identity transform, so each decal's position is simply
   * where the child's head is (the Library's `kidsRoot` is the same shape).
   *
   * They used to hang off {@link group}, "cheaper than a pool of their own",
   * and that made the booth's pick box everything between the booth and the
   * furthest painted child: on park 5 it grew from 3.8 m across at boot to
   * 63 m x 60 m by 90 s, and taps on open ground across the middle of the
   * park selected the stall from up to 57 m away instead of walking her
   * (#797). A thing placed elsewhere in the world is not part of the thing
   * that owns it.
   */
  readonly npcDecalRoot = new Group();

  private readonly standX: number;
  private readonly standZ: number;

  private panel: FacePaintPanel | null = null;
  /**
   * **Player one's picker with two players**: in her own half, as a second
   * child's is in hers, and not over the whole page (where it hid the other
   * child's half from her). Made the first time she opens it; never with one
   * player, whose picker is the page's {@link panel} as ever.
   */
  private halfPanel: FacePaintPanel | null = null;
  private readonly sparkles: Mesh[] = [];
  private readonly sparkleBase: { angle: number; radius: number; rise: number }[] = [];
  private readonly sparkleRng = new Rng(0xface9a17);

  private readonly npcDecals: FacePaintOverlayHandle[] = [];

  /** Where the painter looks. */
  readonly keeperFaces: KeeperFace[] = [];
  private readonly painterUpper: Group;
  /**
   * The booth's drawn parts it is solid as (#891), noted by {@link buildBooth}
   * and made solid by {@link buildCollision}. Meshes, never a group: static
   * batching takes a merged mesh off its parent, and a group walked
   * afterwards would come back empty.
   */
  private readonly drawnSolids: { readonly parts: readonly Mesh[]; readonly shape: SolidShape; readonly what: string }[] = [];
  /**
   * `FrameContext.elapsed` as of the last frame. Kept because the DOM click
   * handlers (`pickDesign`) fire between frames and still need the clock.
   */
  private frameElapsed = 0;

  private player: Player | null = null;
  private playerOverlay: FacePaintControl | null = null;

  /**
   * `frameElapsed` when the painting moment began, or `null` when nobody is
   * mid-paint.
   *
   * Deliberately an *absolute* stamp on `FrameContext.elapsed` rather than an
   * accumulator fed by `dt`. This cutscene is the one thing in the park that
   * runs **while the park is paused** — and it is paused by this very object
   * ({@link pickerPause}), which means `Game` has already zeroed `frameContext.dt`
   * by the time `update` is called. An accumulator therefore never advances,
   * the cutscene never ends, and the park stays paused forever with no way
   * out. (This was the shipped face-paint freeze.) `elapsed` keeps running at
   * real speed through a pause on purpose — see `Game.update` — so it is the
   * only clock here that works. `MiniGameHost` sidesteps the same trap by
   * taking the loop's raw delta; see the comment above its `update` call.
   */
  private paintingStartedAt: number | null = null;
  /** The park stands still while the picker is up: re-derived from `uiOpen` every frame (`core/overlayPause.ts`). */
  private readonly pickerPause = new OverlayPause();
  /** Everybody in the park: whoever presses is painted (`players/`). */
  private players: ParkPlayers | null = null;
  /** The child at the stall: one at a time, first come, first served. Null for player one, and while nobody is. */
  private serving: Actor | null = null;
  /** What is a second child's own here: her picker, and the paint on her own face. None with one player. */
  private readonly others = new Map<Actor, Hers>();

  private hint: HTMLElement | null = null;
  /** Each child's own hint with two players, in her own part of the screen ({@link hintFor}). Empty with one. */
  private readonly hints = new Map<Actor, HTMLElement>();

  constructor(physics: Physics) {
    this.group.name = 'facePaintStall';

    const ground = terrainHeight(stallX(), stallZ());
    this.group.position.set(stallX(), ground, stallZ());
    this.group.rotation.y = stallFacing();
    // Back wall, counter, awning, posts, mirror and painter are all children of
    // this one group, so the whole booth leans as one rigid piece. Leaning any
    // part on its own would rotate it about its own centre and tear the booth
    // apart — the awning would part company with the posts holding it up.
    standOnSphere(this.group);

    const stand = STALL_STANDS_BY_ID.get('facePaint');
    if (!stand) throw new Error('FacePaintStall: no stand point in STALL_PLACEMENTS.facePaint');
    this.standX = stand.x;
    this.standZ = stand.z;

    this.painterUpper = this.buildBooth();
    this.buildCollision(physics);
    this.npcDecalRoot.name = 'facePaintNpcDecals';
    addNpcDecalPoolInto(this.npcDecalRoot, this.npcDecals);
    this.buildSparklePool();

    registerFacePaintStall(stallX(), stallZ(), this.standX, this.standZ);
  }

  /**
   * Builds the stall's HUD (the picker panel and the proximity hint) into the
   * overlay root.
   *
   * **Not done in the constructor**, and this is load-bearing: `Hud`'s own
   * constructor starts with `uiRoot.innerHTML = ''`, and `World` — and so this
   * stall — is built well before the HUD is (see `Game`'s constructor, which
   * spells the rule out: everything that puts DOM in the overlay has to come
   * after the HUD). Appending from here meant the panel and hint were wiped
   * out of the document a few lines later, so pressing interact at the stall
   * paused the park and then showed absolutely nothing. Called by
   * `World.mountUi`, from `Game`, at the right moment.
   *
   * Until it is called the stall is simply inert: it stands there and can be
   * walked around, but cannot be used.
   */
  mountUi(uiRoot: HTMLElement): void {
    if (this.panel) return;
    this.panel = new FacePaintPanel(uiRoot, {
      onPick: (design) => this.pickDesign(design),
      onWashOff: () => this.washOff(),
      onClose: () => this.closePanel(),
    });
    this.hint = buildHint(uiRoot);
  }

  /** True while the picker or the painting moment owns **player one's** screen. Mirrors `Shopping.uiOpen`. */
  get uiOpen(): boolean {
    return (this.firstPanel()?.isOpen ?? false) || (this.paintingStartedAt !== null && this.serving === null);
  }

  /** Player one's picker: the page's, or with two players the one in her own half ({@link halfPanel}). */
  private firstPanel(make = false): FacePaintPanel | null {
    const screen = this.players?.shared ? this.players.first.screen : null;
    if (!screen || !this.panel) return this.panel;
    if (!this.halfPanel && make) {
      this.halfPanel = new FacePaintPanel(
        screen.overlay(),
        { onPick: (design) => this.pickDesign(design), onWashOff: () => this.washOff(), onClose: () => this.closePanel() },
        screen.buttons,
      );
    }
    return this.halfPanel ?? this.panel;
  }

  /** Somebody is at the stall: any child's picker is up, or the painter is painting. */
  private get inUse(): boolean {
    return this.paintingStartedAt !== null || this.pickerOpen;
  }

  /**
   * Some child's picker is up. With two players it is over her own half of
   * the screen, so the two are not one picture meanwhile (`PlayerMenus.control`):
   * the other child would be standing under it.
   */
  get pickerOpen(): boolean {
    if (this.firstPanel()?.isOpen) return true;
    for (const hers of this.others.values()) if (hers.panel?.isOpen) return true;
    return false;
  }

  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }

  /**
   * Gives the stall the player, and puts the overlay mesh on their actual head.
   *
   * The overlay is built by `art/models/kid.ts`'s `attachFacePaint` — the same
   * call the picker's preview makes on its own little model, so what the child
   * is shown and what she ends up wearing cannot drift apart (GAME_DESIGN.md's
   * PREVIEW RULE). This used to be six lines here, working from copies of the
   * kid's skull radius and head tilt.
   */
  attachPlayer(player: Player): void {
    this.player = player;

    const overlay = attachFacePaint(player.model);
    this.playerOverlay = overlay;

    const saved = gameStore.get().player.facePaint;
    overlay.setDesign(isFacePaintDesign(saved) ? saved : null);
  }

  interactZones(): InteractZone[] {
    return [
      {
        id: 'stall:facePaint',
        label: 'Face Painting!',
        x: stallX(),
        y: terrainHeight(stallX(), stallZ()),
        z: stallZ(),
        pickRadius: REACH,
        standX: this.standX,
        standZ: this.standZ,
        // GAME_DESIGN.md's HIGHLIGHT RULE: the booth itself outlines in
        // rainbow when it is selected (see `world/highlight.ts`).
        highlight: highlightObject(this.group),
        // Whoever presses is painted: her own picker, over her own part of the screen.
        everyone: true,
        actions: (by) =>
          // One painter, one child at a time: the other is told whose turn it is.
          this.inUse && (by?.index ?? 0) !== (this.serving?.index ?? 0)
            ? takenChip(someoneIsHere(this.serving ?? this.players?.first))
            : pressAction('Face Painting!', (by) => this.paintAt(undefined, by), 'brush', stallFacePaint(storeOf(by))),
      },
    ];
  }

  update(context: FrameContext): void {
    const { elapsed } = context;
    this.frameElapsed = elapsed;

    // A gentle idle sway on the painter, whether or not anyone is nearby —
    // the same "nothing is ever quite still" rule the stall sign/awning
    // follow everywhere else in the park.
    this.painterUpper.rotation.z = Math.sin(elapsed * 1.4) * 0.03;
    this.painterUpper.rotation.x = Math.sin(elapsed * 0.9) * 0.02;

    this.updateNpcDecals();
    this.updatePaintingCutscene(elapsed);
    // Only the real pause stops both children: with two, her picker is over her own half and the other plays on.
    this.pickerPause.sync(this.uiOpen && !this.players?.shared);
    this.paintOthers();

    const panel = this.panel;
    if (!this.player || !panel) return;

    // With two players the hint is each child's own, in her own part of the screen.
    if (this.players?.shared) {
      setHintVisible(this.hint, false);
      for (const actor of this.players.all) this.hintFor(actor);
      return;
    }

    const dx = context.playerPosition.x - this.standX;
    const dz = context.playerPosition.z - this.standZ;
    const inRange = Math.hypot(dx, dz) <= REACH;
    const busy = this.uiOpen;

    setHintVisible(this.hint, inRange && !busy);

    // The press itself is not read here any more. It arrives through this
    // stall's own chip action (issue #122): a `Math.hypot(...) <= REACH` test
    // sitting beside every other system's own proximity test, all racing for
    // the same key, is exactly how a press landed on the wrong thing.
  }

  /**
   * **One child's own hint, with two players**: up in her own part of the
   * screen while she stands at the stall and nobody's picker or painting has
   * it, with the paint on her own face in its picture. Made the first time
   * she comes near.
   */
  private hintFor(actor: Actor): void {
    const { screen, player } = actor;
    if (!screen) return;
    const near = Math.hypot(player.position.x - this.standX, player.position.z - this.standZ) <= REACH;
    let hint = this.hints.get(actor);
    if (!hint) {
      if (!near) return;
      hint = buildHint(screen.overlay(), actor.store);
      this.hints.set(actor, hint);
    }
    const was = hint.dataset.show;
    setHintVisible(hint, near && !this.inUse && !player.riding, actor.store);
    // Just come up: a child with keys or a controller has nothing to tap, and her chip names her button.
    const words = hint.lastElementChild;
    if (words && was !== hint.dataset.show) {
      const device = screen.overlay().dataset.input;
      words.textContent = device === 'keyboard' || device === 'gamepad' ? 'Time for face painting!' : 'Tap for face painting!';
    }
  }

  /** Its picker is up, or only just put away: it wants its frames wherever she is. */
  get painting(): boolean {
    return this.inUse || this.pickerPause.holdingPause;
  }

  /**
   * Another stall's paint, chosen and put on just as here: the Penguin House's.
   * **For `by`** (player one where none is named): her picker, her face, her
   * save. One child at a time.
   *
   * The gates are re-checked rather than trusted from when the chip was drawn:
   * a chip pressed from across the park walks her over first, and the painter
   * may have picked up somebody else in the meantime.
   */
  paintAt(designs?: readonly FacePaintDesign[], by?: Actor): void {
    const her = by?.player ?? this.player;
    if (!her || !this.panel) return;
    if (this.inUse || her.riding) return;
    this.openPanel(designs, by);
  }

  /** The picker `by` chooses from: player one's, or a second child's own, made in her part of the screen the first time. */
  private panelOf(by?: Actor | null, make = false): FacePaintPanel | null {
    if (!by || by.index === 0) return this.firstPanel(make);
    const hers = this.hersOf(by);
    if (!hers.panel && make && by.screen) {
      hers.panel = new FacePaintPanel(
        by.screen.overlay(),
        { onPick: (design) => this.pickDesign(design, by), onWashOff: () => this.washOff(by), onClose: () => this.closePanel(by) },
        by.screen.buttons,
      );
    }
    return hers.panel;
  }

  private hersOf(by: Actor): Hers {
    let hers = this.others.get(by);
    if (!hers) {
      hers = { panel: null, model: null, paint: null, wearing: undefined, give: null };
      this.others.set(by, hers);
    }
    return hers;
  }

  /**
   * **The paint on a second child's own face**, kept to what her own save
   * says: put on her as she joins, and again should her model be rebuilt.
   * Player one's is put on by {@link attachPlayer}. One turn of nothing with
   * one player.
   */
  private paintOthers(): void {
    const all = this.players?.all;
    if (!all || all.length < 2) return;
    for (let i = 1; i < all.length; i += 1) {
      const actor = all[i]!;
      // Her own save, once she has one here (`players/Actor.ts`: not at attach).
      if (!actor.screen) continue;
      const hers = this.hersOf(actor);
      const { model } = actor.player;
      const saved = actor.store.get().player.facePaint;
      if (hers.model === model && hers.wearing === saved) continue;
      if (hers.model !== model) hers.paint = attachFacePaint(model);
      hers.model = model;
      hers.wearing = saved;
      hers.paint?.setDesign(isFacePaintDesign(saved) ? saved : null);
    }
  }

  /**
   * `/face-paint`: stands her at the counter, facing the painter, and opens the
   * picker — for the deep link, because the stall stands somewhere different on
   * every seed and walking there first is a hunt. False while she is on a ride
   * or before the stall's HUD is built, so the link can ask again.
   */
  requestOpen(): boolean {
    if (!this.player || !this.panel || this.player.riding) return false;
    this.player.teleport(this.standX, this.standZ, Math.atan2(stallX() - this.standX, stallZ() - this.standZ));
    if (!this.uiOpen) this.openPanel();
    return true;
  }

  dispose(): void {
    this.panel?.dispose();
    this.halfPanel?.dispose();
    for (const hers of this.others.values()) hers.panel?.dispose();
    this.hint?.remove();
    for (const hint of this.hints.values()) hint.remove();
    this.hints.clear();
    disposeGroup(this.group);
    disposeGroup(this.npcDecalRoot);
  }

  // -------------------------------------------------------------- internals

  private openPanel(designs?: readonly FacePaintDesign[], by?: Actor): void {
    const panel = this.panelOf(by, true);
    if (!panel) return;
    const store = storeOf(by);
    const current = store.get().player.facePaint;
    this.serving = by && by.index > 0 ? by : null;
    if (this.serving) {
      // Her buttons are the picker's, and nothing in the park is hers to press, until it is closed. The other child plays on.
      const hers = this.hersOf(this.serving);
      hers.give ??= by?.screen?.takeControls({ press: () => by.screen?.buttons.press(), second: () => by.screen?.buttons.pressSecond() }) ?? null;
    }
    panel.openWith(isFacePaintDesign(current) ? current : null, playerLook(store), designs);
    playOpenChime();
  }

  private closePanel(by?: Actor): void {
    this.panelOf(by)?.close();
    const hers = by ? this.others.get(by) : null;
    hers?.give?.();
    if (hers) hers.give = null;
  }

  private pickDesign(design: FacePaintDesign, by?: Actor): void {
    const panel = this.panelOf(by);
    if (!panel) return;
    this.paintingStartedAt = this.frameElapsed;
    this.spawnSparkles();
    panel.showPaintingMoment(design, () => this.finishPainting(design, by));
  }

  /** On her own face and in her own save: a second child's is put on her by {@link paintOthers}, from that save. */
  private finishPainting(design: FacePaintDesign, by?: Actor): void {
    storeOf(by).setFacePaint(design);
    if (!by || by.index === 0) this.playerOverlay?.setDesign(design);
    this.panelOf(by)?.setWearing(design);
    playSurpriseChime();
  }

  private washOff(by?: Actor): void {
    storeOf(by).setFacePaint(null);
    if (!by || by.index === 0) this.playerOverlay?.setDesign(null);
    this.closePanel(by);
    playOpenChime();
  }

  /**
   * Painter leans in over the counter and a few sparkles rise, in world space.
   *
   * Driven off the absolute `elapsed` clock (see `paintingStartedAt`), so it
   * still finishes while the park is paused — which it always is, because this
   * object pauses it.
   */
  private updatePaintingCutscene(elapsed: number): void {
    const startedAt = this.paintingStartedAt;
    if (startedAt === null) return;

    const t = Math.min(1, (elapsed - startedAt) / PAINTING_DURATION);
    // Ease in, hold, ease out: lean forward for the first half, back for the second.
    const lean = t < 0.5 ? t * 2 : (1 - t) * 2;
    this.painterUpper.rotation.x = Math.sin(elapsed * 0.9) * 0.02 + lean * 0.16;
    this.painterUpper.position.z = lean * 0.22;

    for (let i = 0; i < this.sparkles.length; i += 1) {
      const sparkle = this.sparkles[i];
      const base = this.sparkleBase[i];
      if (!sparkle || !base) continue;
      const phase = Math.min(1, t + i * 0.05);
      const rise = phase * base.rise;
      const fade = Math.sin(phase * Math.PI);
      sparkle.visible = fade > 0.02;
      sparkle.position.set(Math.cos(base.angle) * base.radius, 1.55 + rise, Math.sin(base.angle) * base.radius);
      sparkle.scale.setScalar(0.4 + fade * 0.9);
      sparkle.rotation.y = elapsed * 3 + base.angle;
      const material = sparkle.material as MeshBasicMaterial;
      material.opacity = fade;
    }

    if (t >= 1) {
      this.paintingStartedAt = null;
      this.painterUpper.position.z = 0;
      for (const sparkle of this.sparkles) sparkle.visible = false;
    }
  }

  /**
   * Positions the small pool of painted-NPC decals from `wanderDriver.ts`'s
   * registry.
   *
   * Each decal belongs to a painted child who has since wandered anywhere in
   * the park, so it lives under {@link npcDecalRoot}, which stands at the
   * world's origin unturned: a world position *is* its position, and the
   * booth's own frame — translated, turned and leaned onto the sphere — never
   * comes into it. (They used to hang off the booth's group, which meant
   * inverting its world matrix here every frame, and made the booth's pick box
   * reach every painted child in the park — #797.)
   *
   * The head stands along *its own* local up, which is why the transform comes
   * from `placeOnSphere` at the child's own (x, z).
   */
  private updateNpcDecals(): void {
    const faces = paintedNpcFaces();
    for (let i = 0; i < this.npcDecals.length; i += 1) {
      const slot = this.npcDecals[i];
      const face = faces[i];
      if (!slot) continue;
      if (!face) {
        slot.mesh.visible = false;
        continue;
      }
      _flat.set(face.x, terrainHeight(face.x, face.z) + NPC_HEAD_OFFSET, face.z);
      placeOnSphere(_flat, face.yaw, slot.mesh.position, slot.mesh.quaternion);
      slot.setDesign(face.design);
    }
  }

  private spawnSparkles(): void {
    for (let i = 0; i < this.sparkleBase.length; i += 1) {
      this.sparkleBase[i] = {
        angle: this.sparkleRng.range(0, Math.PI * 2),
        radius: this.sparkleRng.range(0.18, 0.42),
        rise: this.sparkleRng.range(0.35, 0.6),
      };
    }
  }

  private buildSparklePool(): void {
    const material = notToon('spark', new MeshBasicMaterial({
      color: PALETTE.markerLemon,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }));
    for (let i = 0; i < SPARKLE_COUNT; i += 1) {
      const sparkle = decal(new Mesh(new OctahedronGeometry(0.07, 0), material.clone()));
      sparkle.visible = false;
      sparkle.renderOrder = 5;
      // Part of the booth: `updatePaintingCutscene` rises them over the
      // counter in the booth's own frame, within half a metre of its middle,
      // so they belong under its group (and inside its pick box) — unlike the
      // painted children's decals, which have a root of their own.
      this.group.add(sparkle);
      this.sparkles.push(sparkle);
      this.sparkleBase.push({ angle: 0, radius: 0.3, rise: 0.4 });
    }
  }

  /** Builds the booth prop. Returns the painter's upper body (for the sway/lean animation). */
  private buildBooth(): Group {
    const halfWidth = STALL_WIDTH / 2;

    const creamMaterial = toonMaterial(PALETTE.buildingWall);
    const woodMaterial = toonMaterial(PALETTE.wood);
    const stripeAMaterial = toonMaterial(PALETTE.markerPink);
    const stripeBMaterial = toonMaterial(ART.miniLilac);
    const boardMaterial = toonMaterial(PALETTE.woodLight);

    // --- back wall + counter -------------------------------------------------
    const back = solid(new Mesh(new RoundedBoxGeometry(STALL_WIDTH, FACE_PAINT_BACK_WALL_HEIGHT, FACE_PAINT_BACK_WALL_THICKNESS, 1, 0.06), creamMaterial));
    back.position.set(0, FACE_PAINT_BACK_WALL_HEIGHT / 2, -0.85);
    this.group.add(back);
    addOutline(back, 0.016);

    const counter = solid(new Mesh(new RoundedBoxGeometry(STALL_WIDTH - 0.3, 0.85, 0.55, 1, 0.08), woodMaterial));
    counter.position.set(0, 0.42, COUNTER_Z);
    this.group.add(counter);
    addOutline(counter, 0.016);

    const counterTop = solid(new Mesh(new RoundedBoxGeometry(STALL_WIDTH - 0.1, 0.1, COUNTER_DEPTH, 1, 0.05), boardMaterial));
    counterTop.position.set(0, FACE_PAINT_COUNTER_BOARD_Y, COUNTER_Z);
    this.group.add(counterTop);
    this.drawnSolids.push({ parts: [back], shape: 'box', what: 'stall booth' }, { parts: [counter, counterTop], shape: 'box', what: 'stall booth' });

    // --- corner posts, candy-striped ------------------------------------------
    const postHeight = FACE_PAINT_POST_HEIGHT;
    // **A post has no foot cap, because it can never be seen.** The foot stands
    // on the ground, so a closed bottom disc lies in the ground's own plane —
    // and its outline hull's copy, pushed 12 mm down and drawn `BackSide`,
    // faces *up* into it (`check:coplanar`: `facePaintStall | terrain`,
    // 0.028 m² at a 7.8 mm stand-off on seed 2 at its recorded restart, where
    // the booth is seated on ground that lies flat under a post). A hidden face
    // is deleted, never nudged (ART_DIRECTION §7) — the same fix the rail
    // race's trestle trunk took.
    // The top cap stays: it is buried in the knob, so it fights nothing.
    // three.js builds the torso, then the top cap, then the bottom cap, one
    // triangle per radial segment; the cut is made before `addOutline`, which
    // copies this geometry, so the hull loses its foot too.
    const postSegments = 10;
    const postGeometry = new CylinderGeometry(0.09, 0.1, postHeight, postSegments);
    {
      const index = postGeometry.getIndex();
      const capIndices = postSegments * 3;
      if (!index || index.count !== postSegments * 6 + 2 * capIndices) {
        throw new Error(`FacePaintStall.ts: the post cylinder has ${index?.count ?? 0} indices, not torso + two caps`);
      }
      postGeometry.setIndex(Array.from(index.array.subarray(0, index.count - capIndices)));
      postGeometry.clearGroups();
    }
    for (const side of [-1, 1] as const) {
      const post = solid(new Mesh(postGeometry, creamMaterial));
      post.position.set(side * (halfWidth - 0.1), postHeight / 2, 0.9);
      this.group.add(post);
      addOutline(post, 0.012);

      for (let i = 0; i < 4; i += 1) {
        const ring = decal(
          new Mesh(new TorusGeometry(0.105, 0.032, 6, 12), i % 2 === 0 ? stripeAMaterial : stripeBMaterial),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(side * (halfWidth - 0.1), 0.3 + i * 0.5, 0.9);
        this.group.add(ring);
      }

      const knob = solid(new Mesh(new SphereGeometry(0.12, 10, 5), stripeAMaterial));
      knob.position.set(side * (halfWidth - 0.1), postHeight + 0.06, 0.9);
      this.group.add(knob);
      this.drawnSolids.push({ parts: [post, knob], shape: 'hull', what: 'stall booth' });
    }

    // --- striped awning --------------------------------------------------------
    const awning = new Group();
    awning.position.set(0, FACE_PAINT_AWNING_Y, FACE_PAINT_AWNING_Z);
    awning.rotation.x = -FACE_PAINT_AWNING_TILT;
    this.group.add(awning);

    const stripes = 7;
    const stripeWidth = STALL_WIDTH / stripes;
    const awningDepth = STALL_DEPTH * 0.8;
    const awningParts: Mesh[] = [];
    this.drawnSolids.push({ parts: awningParts, shape: 'box', what: 'stall awning' });
    for (let i = 0; i < stripes; i += 1) {
      const x = -halfWidth + (i + 0.5) * stripeWidth;
      const material = i % 2 === 0 ? stripeAMaterial : stripeBMaterial;
      const cloth = solid(new Mesh(new RoundedBoxGeometry(stripeWidth, 0.09, awningDepth, 1, 0.03), material));
      cloth.position.set(x, 0, 0);
      awning.add(cloth);

      const scallop = solid(
        new Mesh(new CylinderGeometry(0.16, 0.16, stripeWidth * 0.96, 10, 1, false, 0, Math.PI), material),
      );
      scallop.rotation.z = Math.PI / 2;
      scallop.position.set(x, -0.08, awningDepth / 2);
      awning.add(scallop);
      awningParts.push(cloth, scallop);
    }

    // The painted name board that used to hang over the counter is gone — the
    // family found in-world signs hard to read (28 July 2026), and the sign card
    // that replaced it is gone too (10 August 2026): the booth's "Paint my face!"
    // chip is now the whole of it. The awning and the bunting are what make this
    // read as a fairground booth; a blank board would only have read as a bug.

    // --- mirror on the back wall ---------------------------------------------
    const mirrorFrame = solid(new Mesh(new TorusGeometry(0.36, 0.06, 6, 16), toonMaterial(ART.miniLilac)));
    mirrorFrame.position.set(halfWidth - 0.75, 1.55, -0.77);
    this.group.add(mirrorFrame);
    const mirrorGlass = decal(
      new Mesh(new CylinderGeometry(0.34, 0.34, 0.02, 10), toonMaterial(PALETTE.buildingWindow, { emissive: PALETTE.buildingWindow, emissiveIntensity: 0.15 })),
    );
    mirrorGlass.rotation.x = Math.PI / 2;
    mirrorGlass.position.set(halfWidth - 0.75, 1.55, -0.75);
    this.group.add(mirrorGlass);
    const mirrorShine = decal(
      new Mesh(new RingGeometry(0.05, 0.12, 16, 1, 0, Math.PI * 0.6), toonMaterial(0xffffff, { transparent: true, opacity: 0.55, depthWrite: false })),
    );
    mirrorShine.rotation.x = Math.PI / 2;
    mirrorShine.rotation.z = 0.6;
    mirrorShine.position.set(halfWidth - 0.62, 1.68, -0.745);
    this.group.add(mirrorShine);

    // --- paint pots on the counter ---------------------------------------------
    const potColours = [PALETTE.markerPink, PALETTE.markerLemon, PALETTE.markerMint, PALETTE.markerLilac];
    potColours.forEach((colour, index) => {
      const pot = solid(new Mesh(new CylinderGeometry(0.1, 0.09, 0.16, 10), toonMaterial(PALETTE.buildingWall)));
      const px = -halfWidth + 0.4 + index * ((STALL_WIDTH - 0.8) / (potColours.length - 1));
      pot.position.set(px, 0.99, 0.62);
      this.group.add(pot);
      addOutline(pot, 0.01);

      const dab = solid(new Mesh(new SphereGeometry(0.075, 10, 5), toonMaterial(colour)));
      dab.scale.set(1, 0.6, 1);
      dab.position.set(px, 1.07, 0.62);
      this.group.add(dab);
    });

    // A paintbrush, resting in the last pot.
    const lastPotX = -halfWidth + 0.4 + (potColours.length - 1) * ((STALL_WIDTH - 0.8) / (potColours.length - 1));
    const brushHandle = solid(new Mesh(new CylinderGeometry(0.018, 0.018, 0.42, 6), toonMaterial(PALETTE.wood)));
    brushHandle.position.set(lastPotX + 0.06, 1.28, 0.6);
    brushHandle.rotation.z = 0.5;
    this.group.add(brushHandle);
    const brushTip = solid(new Mesh(new SphereGeometry(0.035, 8, 5), toonMaterial(PALETTE.markerPink)));
    brushTip.scale.set(1, 1.6, 1);
    brushTip.position.set(lastPotX - 0.14, 1.08, 0.6);
    brushTip.rotation.z = 0.5;
    this.group.add(brushTip);

    return this.buildPainter();
  }

  /** The painter, standing behind the counter. */
  private buildPainter(): Group {
    const painter = createKeeper({ look: KEEPER_LOOKS.painter });
    // As tall as there is room for under the awning, beret and all.
    painter.root.scale.setScalar(0.85);
    painter.root.position.set(-0.6, 0, -0.26);
    this.group.add(painter.root);
    this.keeperFaces.push(new KeeperFace({ ...painter, front: COUNTER_Z + COUNTER_DEPTH / 2 - painter.root.position.z, turn: [-1.2, 1.2], counter: 3, serving: () => this.uiOpen }));
    return painter.body as Group;
  }

  /** The booth's solids. */
  private buildCollision(physics: Physics): void {
    // **As solid as it is drawn** (#891): the back wall and the counter are
    // boxes, the corner posts round, the awning one box leaning with the
    // cloth. Open at the sides, as drawn — no wall where nothing stands.
    // The pots and the brush on the counter, the mirror on the back wall and
    // the painter (a person, and people are soft) are not solid.
    physics.ownedBy('booth', () => {
      for (const { parts, shape, what } of this.drawnSolids) physics.solid(parts, shape, what);
    });
  }
}

// ------------------------------------------------------------------ helpers


/**
 * How the player looks right now, for the picker's preview to wear.
 *
 * Read fresh on every open rather than captured once: she may have bought a
 * hat since her last visit, and the preview is only worth having if the face
 * in it is recognisably hers.
 *
 * The hat is resolved through `wornHatUid` exactly as `entities/WornHat.ts`
 * does — a uid names a *purchase*, and the catalogue id it carries is what
 * names a model. No pet: the camera rests on the face here, where a pet stood
 * at her feet is never in shot, so building one every time a design is hovered
 * would be work nobody sees (`shopItem('')` is null, which the preview reads
 * as "no pet").
 */
export function playerLook(store: CharacterStore = gameStore): FacePaintLook {
  const state = store.get();
  const worn = state.inventory.find((item) => item.uid === state.wornHatUid);
  const keychain = state.inventory.find((item) => item.uid === state.wornKeychainUid);
  return {
    skin: state.player.skinColour,
    hair: state.player.hairColour,
    hairStyle: state.player.hairStyle,
    outfit: state.player.outfitColour,
    outfitArms: state.player.outfitArmsColour,
    clothes: clothesOf(state.player),
    eye: state.player.eyeColour,
    backpack: state.player.backpackKind,
    backpackColour: state.player.backpackColour,
    shoes: state.player.shoeKind,
    shoesColour: state.player.shoeColour,
    hatId: worn?.id ?? '',
    hatColour: state.player.hatColours[worn?.id ?? ''] ?? null,
    petId: '',
    glasses: state.player.glassesKind,
    glassesFrame: state.player.glassesFrameColour,
    glassesLens: state.player.glassesLensColour,
    wheelchair: state.player.wheelchair,
    // The camera never leaves the face here, so a worn keyring is never
    // actually in shot — populated for real anyway, rather than left `''`,
    // because this function's whole point is "how she really looks", and a
    // preview that quietly drops what she is wearing on her bag is exactly
    // the small drift GAME_DESIGN.md's PREVIEW RULE exists to prevent.
    keychainId: keychain?.id ?? '',
  };
}

function addNpcDecalPoolInto(root: Group, out: FacePaintOverlayHandle[]): void {
  for (let i = 0; i < NPC_DECAL_POOL; i += 1) {
    const overlay = createFacePaintOverlay(NPC_DECAL_RADIUS, { size: 256, spreadX: 1.6, spreadY: 1.6, eyes: KID_FACE });
    // Placed on a painted child's head every frame, or hidden: a handle, so
    // the browser's static passes leave it live (`world/staticBatch.ts`,
    // `world/staticFreeze.ts`) should this root ever be handed to one.
    overlay.mesh.userData.followsAHead = true;
    root.add(overlay.mesh);
    out.push(overlay);
  }
}

/**
 * **What the stall's chip and hint are pictures of** (`ui/thingIcon.ts`; Jim,
 * 21 Dec 2026: *"all the stalls also do this"*): face paint, on a face — the
 * design she is wearing, or with a bare face the first on the stall's board.
 * Every design's picture is made in one go, so changing hers never makes one
 * mid-walk.
 */
function stallFacePaint(store: CharacterStore = gameStore): IconThing & { readonly kind: 'facePaint' } {
  const worn = store.get().player.facePaint;
  const design: FacePaintDesign = isFacePaintDesign(worn) ? worn : (FACE_PAINT_DESIGNS[0] ?? 'tiger');
  return { kind: 'facePaint', design };
}

function buildHint(uiRoot: HTMLElement, store: CharacterStore = gameStore): HTMLElement {
  const hint = document.createElement('div');
  hint.className = 'pill facepaint-hint';
  hint.dataset.show = 'false';
  const words = document.createElement('span');
  words.textContent = 'Tap for face painting!';
  const paint = stallFacePaint(store);
  // The drawn brush until its picture is made, with the others, before the park is shown.
  const icon = thingIcon(null, 'brush');
  hint.append(icon, words);
  queuePictureWarm([
    () => {
      const made = thingIcon(paint, 'brush');
      made.dataset.thing = paint.design;
      if (icon.isConnected) icon.replaceWith(made);
    },
  ]);
  uiRoot.append(hint);
  return hint;
}

function setHintVisible(hint: HTMLElement | null, visible: boolean, store: CharacterStore = gameStore): void {
  if (!hint) return;
  // Called every frame: written only when it changes (`ui/dataFlag.ts`).
  if (setDataFlag(hint, 'show', visible ? 'true' : 'false') && visible) {
    // Shown afresh: her paint may have changed since, so the picture is hers.
    const design = stallFacePaint(store);
    const icon = hint.firstElementChild;
    if (icon instanceof HTMLElement && icon.dataset.thing !== design.design) {
      const fresh = thingIcon(design, 'brush');
      fresh.dataset.thing = design.design;
      icon.replaceWith(fresh);
    }
  }
}

function disposeGroup(root: Group): void {
  root.traverse((object) => {
    const mesh = object as Partial<Mesh>;
    mesh.geometry?.dispose();
  });
}

/** What is a second child's own at the stall. */
interface Hers {
  /** Her own picker, in her part of the screen: made the first time she opens it. */
  panel: FacePaintPanel | null;
  /** The model her paint was last put on: a rebuilt one wants it again. */
  model: unknown;
  paint: FacePaintControl | null;
  /** What her save said the last time it was put on her. */
  wearing: string | null | undefined;
  /** Gives her controls back to the park (`ActorScreen.takeControls`), while her picker has them. */
  give: (() => void) | null;
}

/** The store of the child a thing is done for: her own, or player one's where nobody is named. */
function storeOf(by?: Actor): CharacterStore {
  return by?.store ?? gameStore;
}
