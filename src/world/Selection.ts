import { Matrix4, Raycaster, Sphere, Vector2, Vector3, type Camera, type Object3D, type Ray } from 'three';
import type { FrameContext, GameSystem } from '../core/types';
import type { IsoCamera } from '../core/IsoCamera';
import type { Player } from '../entities/Player';
import type { Actor } from './players/Actor';
import { PickBoxes } from './pickBox';
import {
  ACTION_PRIORITY,
  actionsOnShow,
  onlyLowPriority,
  PRIMARY_ACTION,
  reachDistance,
  standRadiusOf,
  standYOf,
  topPriority,
  ZONE_HEIGHT_TOLERANCE,
  type InteractZone,
  type ZoneAction,
} from './interact';

/**
 * The SELECTION RULE, as one system (GAME_DESIGN.md, 28 July 2026).
 *
 * *"Tapping or standing close to a world item selects it, showing the outline.
 * Once selected, the possible actions show over the item itself. Press a key or
 * tap the action to do it. So, actions need two taps if distant or one if
 * already close. Otherwise it is too easy to do things by mistake."*
 *
 * Exactly one thing in the park is selected at a time, and this decides which.
 * Everything downstream reads it and nothing re-derives it: `world/Highlights.ts`
 * draws the rainbow outline around it, `ui/ActionChips.ts` floats its actions
 * over it. One pick, one meaning — **outlined = selected = actions showing**.
 *
 * ### Three ways in
 *
 * - **Proximity.** The nearest zone whose stand radius holds the player. This is
 *   the old action pill's pick, hysteresis and all, promoted: it is what makes a
 *   thing you are standing at take one tap rather than two.
 * - **Tap.** A tap that lands on a zone selects it *and does not walk* — see
 *   {@link handleTap}. Selection is free; committing is what costs a walk.
 * - **Hover.** A mouse over a zone selects it for as long as it is over it, and
 *   turns the cursor into a hand; a click does it ({@link handleClick}). It
 *   wins over what she is standing at (Jim, 27 Dec 2026: *"hovering over any
 *   item in park or elsewhere that has an action associated should show the
 *   rainbow outline and also the name of the action, and show the hand cursor,
 *   and clicking then should perform the action"*). Off it, the outline and the
 *   chip go at once, back to what she is standing at.
 *
 * A tap's pick is *sticky*: it is dropped when a tap misses everything, when the
 * zone stops offering actions, or when she walks up to something else.
 *
 * ### At a stall
 *
 * While she is looking into a stall ({@link SelectionDeps.choosing}) there is
 * always one thing chosen, and the mouse and the arrows move the same choice: a
 * thing the mouse has been over stays chosen when it leaves, and a mouse at rest
 * does not take back what the arrows chose ({@link restPointer}).
 *
 * ### Committing
 *
 * {@link commit} is the whole of "two taps if distant, one if close": if the
 * player is already standing at the thing, the action runs now; otherwise she
 * walks there first (the ordinary routed walk — no second movement path) and it
 * runs on arrival, re-read from the zone's live action list so that a train
 * which has pulled out in the meantime simply does nothing.
 *
 * ### Priorities
 *
 * Every action has one (`ACTION_PRIORITY`), and only the highest on offer
 * shows: between zones in {@link pickNearby}, within one in
 * {@link actionsOnShow}. A low priority action additionally never beats a
 * tapped or hovered pick, cannot itself be pointed at, and shows only once she
 * has been left with nothing better, and has not pressed anything, for
 * {@link LOW_PRIORITY_WAIT} — see {@link quietFor}.
 *
 * While riding, "standing at the thing" is judged differently — see
 * {@link ridingInReach}: a `selectableWhileRiding` zone always runs *now*,
 * because a riding character cannot walk anywhere to begin with.
 */

/**
 * How much closer a *different* zone must be before it steals the selection —
 * the hysteresis band that stops a child standing between two stalls seeing the
 * chips flicker. **At most**: between two zones whose stands are close together
 * the band is narrower, never more than {@link HYSTERESIS_SHARE} of the gap
 * between them — see {@link Selection.hysteresisBand}.
 */
const HYSTERESIS_MARGIN = 0.6;

/**
 * **The most of the gap between two zones' stands the hysteresis band may
 * take: half of it.**
 *
 * The band is a distance *difference*: the held zone keeps the selection until
 * a rival's stand is that much nearer than its own. Walking the straight line
 * from one stand to the other, a band of `b` holds the old zone until she is
 * `b / 2` past the midpoint. So with `b` at most half the gap `g`, the hold ends
 * by three quarters of the way across, and **the last quarter of the gap — a
 * circle of `g / 4` round each stand — always belongs to that stand's own
 * zone**, whatever was selected before and wherever she came from. The middle
 * half is the band, so a child standing midway between two things still sees
 * no flicker.
 *
 * A fixed 0.6 m could not promise that. Two zones whose stands are 0.6 m apart
 * or closer never let go of each other: on the rival's own stand the rival is
 * exactly the gap nearer, never *more* than 0.6 m nearer. That is how the
 * Library's big readers' shelf, six books 0.6 m apart, came to open the book
 * of the stand she had just left at every stand she walked to (QA, PR #734).
 * Any pair at least 1.2 m apart keeps the full 0.6 m, as before.
 */
const HYSTERESIS_SHARE = 0.5;

/**
 * Nothing further than this from the player is worth pointing at. Matches
 * TapNavigator. Exported for `check:tap-open-ground`, which judges a tap
 * against the same zones the selection does.
 */
export const MAX_PICK_DISTANCE = 90;

/**
 * A walk that has not arrived within this long has plainly gone wrong.
 *
 * Only a backstop: a walk that is stuck is `TapNavigator`'s to notice — it
 * re-plans, then lets go, and `walking()` going false drops the press on its
 * own. This only ends a walk that keeps going and never arrives, so it must
 * outlast every real one. It was 12 s, and that cut off the press on the
 * Rail Race's platform: the climb alone, foot to top landing, is 8.7 s (seed
 * 0, 18 Dec 2026), and a tap or a map pick from across the park walks for
 * longer than 12 s before the stairs even start.
 */
const COMMIT_TIMEOUT = 60;

/**
 * **How long the button must have been left alone, with nothing better on
 * offer, before a low priority action takes it**, seconds. A small child
 * presses E again and again: the presses after the one that picked the flower
 * must not land on a prompt that has just slid in under her finger. Every
 * press starts the wait again, so it cannot appear while she is still at it.
 */
export const LOW_PRIORITY_WAIT = 1.2;

/**
 * And for this long after it does appear a press does nothing, seconds: a
 * finger already on its way down was not answering a prompt she had not seen.
 */
export const LOW_PRIORITY_GUARD = 0.35;

export interface SelectionDeps {
  /** Every interactable in the park this frame. */
  zones(): readonly InteractZone[];
  /** True while a panel, the book, the map or a sign owns the screen. Riding is NOT blocked. */
  blocked(): boolean;
  /** Walk there, routed, the way a tap on open ground would. */
  walkTo(x: number, y: number, z: number): void;
  /** True while that walk is still going. */
  walking(): boolean;
  /** "You touched it" — the HIGHLIGHT RULE's activation flash. */
  flash(zone: InteractZone): void;
  /**
   * Something that is not a zone is under the mouse and can be pressed — a
   * button on the hotel telly's remote, in her hand — so the cursor is a
   * pointer for it too. This class writes the cursor every frame, so anything
   * else that wants it says so here rather than writing it as well.
   */
  pointsAtOther?(): boolean;
  /** The camera the frame is drawn with, for the mouse: a ride's own, or the park's. */
  view?(): Camera;
  /** She is choosing among a stall's things (`world/StallView.ts`): see "At a stall" above. */
  choosing?(): boolean;
  /** Things only a mouse can point at: her companions, who are otherwise offered only when she looks at them. */
  pointedAtOnly?(): readonly InteractZone[];
  /** Is something drawn, and not part of `thing`, on the way along `ray` before `reach` metres? */
  hides?(ray: Ray, reach: number, thing: Object3D | null): boolean;
  /**
   * **Whose selection this is** (`players/Actor.ts`): every zone's actions are
   * asked for her and run for her. Absent, as in a check, they are asked for
   * nobody in particular, which every zone takes to mean player one.
   */
  by?(): Actor | undefined;
}

/** {@link Selection.step}: what a step to the side costs against one the way she pressed. */
const ACROSS_COSTS = 3;
/** What lies less than this far that way (halves of the screen's height), or this little of how far it is to the side, is beside it and not that way. */
const LEAST_ALONG = 0.02;
const LEAST_SLOPE = 0.3;
/** Going back, the one she came from may cost this much more than the best. */
const WAY_BACK = 1.4;

/** With the keys walking her and the mouse this long at rest, seconds, it is not pointing at anything. */
const POINTER_RESTS = 0.6;

/** A tapped chip whose thing is too far away to use from here: walk, then run. */
interface PendingCommit {
  readonly zoneId: string;
  readonly actionId: string;
  age: number;
  /** Clicked with a mouse: named and lit until she gets there. */
  readonly clicked: boolean;
}

export class Selection implements GameSystem {
  readonly name = 'selection';

  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly scratchSphere = new Sphere();
  private readonly scratchPoint = new Vector3();
  private readonly onScreen = new Vector3();
  private readonly steppedFrom = new Vector3();
  /** The last {@link step}: which way, from what to what. */
  private stepped: { readonly from: string; readonly to: string; readonly dx: number; readonly dy: number } | null = null;
  /** What a ray must hit to pick a zone that names an object — `world/pickBox.ts` owns what that covers. */
  private readonly pickBoxes = new PickBoxes();

  /** What the mouse is over: the park, the chip of what it was over in the park, or neither. */
  private pointing: 'park' | 'chip' | null = null;
  /** Where, so that only a real move of it counts as one. */
  private pointerX = NaN;
  private pointerY = NaN;
  /** Put to sleep ({@link restPointer}) until it moves. */
  private pointerRests = false;
  private pointerStill = 0;
  /** Asked again only when it, the view or the thing it was over has moved. */
  private pickAgain = true;
  private readonly pickedFrom = new Matrix4();
  private readonly pickedThrough = new Matrix4();
  private readonly pickedAt = new Vector3();
  private hovered: InteractZone | null = null;
  /** How far along its ray the last {@link pickRay} met what it picked, metres. */
  private pickedReach = Infinity;
  private sticky: InteractZone | null = null;
  /**
   * **What proximity held when a tap chose {@link sticky}** — that zone's id,
   * or `null` if she was standing at nothing — so that "walking up to
   * something else" (which drops a tapped pick) means *the proximity pick
   * changed since the tap*, not merely *differs from it*. `undefined` when
   * there is none.
   */
  private tapBaseline: string | null | undefined = undefined;
  private proximity: InteractZone | null = null;
  private current: InteractZone | null = null;
  private currentActions: readonly ZoneAction[] = [];
  /**
   * What was selected on the last frame the park was being played.
   *
   * The press that uses something is the same press that opens the panel over
   * it, and by the time this runs that frame we are already blocked. Flashing
   * what was selected a moment ago is what lets a shop or a stall confirm the
   * press that started it.
   */
  private lastSelected: InteractZone | null = null;
  private pending: PendingCommit | null = null;
  /** Seconds since anything better than a low priority action was on offer, or she pressed anything. */
  private quietFor = 0;
  /** Seconds the low priority action on show has been up; 0 when none is. */
  private lowShownFor = 0;
  private byMouse = false;

  private readonly player: Player;
  private readonly camera: IsoCamera;
  /**
   * The park canvas, so that pointing at something usable also turns the
   * cursor into a pointer. The rule lives in `style.css`
   * (`#game-canvas[data-hover]`); this only says when.
   */
  private readonly canvas: HTMLCanvasElement | null;
  private readonly deps: SelectionDeps;

  constructor(
    player: Player,
    camera: IsoCamera,
    /**
     * The park canvas, so that pointing at something usable also turns the
     * cursor into a pointer. The rule lives in `style.css`
     * (`#game-canvas[data-hover]`); this only says when.
     */
    canvas: HTMLCanvasElement | null,
    deps: SelectionDeps,
  ) {
    this.player = player;
    this.camera = camera;
    this.canvas = canvas;
    this.deps = deps;
  }

  /** The one selected thing, or null. Read by `Highlights` and `ActionChips`. */
  /** Whose selection this is, or undefined for nobody in particular (player one). */
  private get by(): Actor | undefined {
    return this.deps.by?.();
  }

  get selected(): InteractZone | null {
    return this.current;
  }

  /** Is it selected by a mouse on it, or by a click she is still walking to? */
  get pointedAtSelected(): boolean {
    return this.current !== null && this.byMouse;
  }

  /** Its actions this frame, in chip order. Empty whenever nothing is selected. */
  get actions(): readonly ZoneAction[] {
    return this.currentActions;
  }

  /** True while the player is standing close enough to use the selection from here. */
  get inReach(): boolean {
    return this.current !== null && (this.withinReach(this.current) || this.ridingInReach(this.current));
  }

  /**
   * Where the mouse is, in normalised device coordinates, or nothing if it has
   * left the canvas. Touch never calls this: a finger has no hover.
   */
  setCursor(ndcX: number, ndcY: number): void {
    // Browsers also say where it is when the page changes under it.
    const moved = ndcX !== this.pointerX || ndcY !== this.pointerY;
    if (!moved && this.pointing === 'park') return;
    this.pointerX = ndcX;
    this.pointerY = ndcY;
    this.pointing = 'park';
    this.pickAgain = true;
    if (!moved) return;
    this.pointerRests = false;
    this.pointerStill = 0;
  }

  /** The mouse has gone from the park onto the chip of what it is over: that stays chosen. */
  holdCursor(): void {
    this.pointing = this.hovered ? 'chip' : null;
  }

  clearCursor(): void {
    this.pointing = null;
    this.hovered = null;
  }

  /**
   * She is using something else: the mouse points at nothing until it moves.
   * `after`: only once it has been still this long, for the keys that walk her
   * while her other hand points.
   */
  restPointer(after = 0): void {
    if (this.pointerRests || this.pointerStill < after) return;
    this.pointerRests = true;
    this.hovered = null;
  }

  /** The keys or the stick are walking her: a mouse left lying is not pointing. */
  restPointerWalking(): void {
    this.restPointer(POINTER_RESTS);
  }

  /**
   * A click of the mouse on the park: what it is on is done, now if she is
   * there and after a walk if not ({@link commitZone}). False for a click on
   * nothing, which is the caller's: a place to walk to.
   */
  handleClick(ndcX: number, ndcY: number): boolean {
    return this.click(this.zoneClicked(ndcX, ndcY));
  }

  /**
   * **What a click of the mouse at this place would be on**, or null: the
   * hover's own pick ({@link pointedAt}), asked now, of a thing with something
   * to do. Changes nothing. With {@link click}, the two halves of
   * {@link handleClick}, for whoever has to say what a click would do before
   * it is made (`game/pointer/clickIntent.ts`).
   */
  zoneClicked(ndcX: number, ndcY: number): InteractZone | null {
    if (this.deps.blocked()) return null;
    this.ndc.set(ndcX, ndcY);
    const zone = this.pointedAt(this.deps.zones());
    return zone && this.primaryOf(zone) ? zone : null;
  }

  /** The mouse was clicked on `zone`, or on nothing: {@link handleClick}'s doing. */
  click(zone: InteractZone | null): boolean {
    if (this.deps.blocked()) return false;
    if (!this.deps.choosing?.()) this.dropSticky();
    if (!zone) return false;
    return this.use(zone);
  }

  /**
   * **What the mouse is over this frame**, or null: {@link zoneClicked}'s
   * answer for where the mouse is, from the one pick a frame the hover makes.
   * Null too while the mouse is not pointing ({@link pointerIdle}).
   */
  get hoveredZone(): InteractZone | null {
    const zone = this.hovered;
    return zone && this.primaryOf(zone) ? zone : null;
  }

  /** The mouse is off the park, or lying where it was left while she uses something else: it points at nothing. */
  get pointerIdle(): boolean {
    return this.pointing !== 'park' || this.pointerRests;
  }

  /** What a click on `zone` does: its first chip's action, or null for a thing with nothing to do. */
  primaryOf(zone: InteractZone): ZoneAction | null {
    return primaryOf(actionsOnShow(zone.actions?.(this.by) ?? [])) ?? null;
  }

  /** What `zone`'s first chip does, done, and at a stall it is the one that is lit. False if it has none. */
  use(zone: InteractZone): boolean {
    const action = this.primaryOf(zone);
    if (!action) return false;
    this.pending = null;
    if (this.deps.choosing?.()) this.choose(zone);
    this.commitZone(zone, action, true);
    return true;
  }

  /**
   * A tap landed on the park. Returns true if it selected something — in which
   * case the caller must **not** walk: selecting is free, and a distant tap that
   * both selected and walked would be the accidental-boarding bug in a new hat.
   *
   * Riding is deliberately **not** a blanket bail here, same as everywhere else
   * in this class (see this file's own header and `Game.ts`'s wiring comment) —
   * {@link pickRay} already runs every candidate through {@link selectable},
   * which is where `InteractZone.selectableWhileRiding` actually gets enforced.
   * A flat `|| this.player.riding` here used to skip that check entirely and
   * make the flag dead for tapping specifically: every existing rider (the
   * train's "Get off", the hotel lift) only ever needed *proximity* to pick
   * itself, so nobody tapping it while riding had ever exercised this path —
   * until `KeychainShop`'s locked view needed to tell six same-distance zones
   * apart by *where the tap landed*, which proximity alone cannot do (see that
   * file's own header). `TapNavigator.handleTap` still refuses to walk while
   * riding, so a tap on a non-selectable zone (or on open ground) while riding
   * still does nothing, exactly as before.
   */
  handleTap(ndcX: number, ndcY: number): boolean {
    if (this.deps.blocked()) return false;
    return this.tap(this.zoneTapped(ndcX, ndcY));
  }

  /** What a finger's tap at this place would land on, or null. Changes nothing. */
  zoneTapped(ndcX: number, ndcY: number): InteractZone | null {
    if (this.deps.blocked()) return null;
    this.ndc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndc, this.camera.camera);
    return this.pickRay(this.raycaster.ray);
  }

  /** A finger tapped `zone`, or nothing: {@link handleTap}'s doing. */
  tap(zone: InteractZone | null): boolean {
    if (this.deps.blocked()) return false;
    if (!zone) {
      // A tap on open ground is also "never mind that": it puts the selection
      // away, so the chips do not hang about over something she has walked off.
      this.dropSticky();
      return false;
    }

    if (zone.atOnce) return this.use(zone);
    this.choose(zone);
    this.pending = null;
    // On a phone there is no hover at all, so this burst is the only thing that
    // tells a child her tap landed on the thing she aimed at.
    this.deps.flash(zone);
    return true;
  }

  /**
   * On to the next thing she could use that way on the screen (`dy` is down), as
   * a tap on it would: for a view of several things, with the arrows, a stick or
   * a d-pad alike (Jim, 27 Dec 2026: *"it should follow how they are projected
   * on-screen"*). Of those that lie that way from the one that is lit, the one
   * {@link ACROSS_COSTS} scores best; with none, she stays; with nothing lit
   * yet, the middle one.
   */
  step(dx: number, dy: number): void {
    if (this.deps.blocked()) return;
    this.restPointer();
    const zones = this.deps.zones();
    const chosen = this.sticky ?? this.current;
    // The one she stepped here from, if this is the way back.
    const last = this.stepped;
    const back = last && chosen && last.to === chosen.id && last.dx === -dx && last.dy === -dy ? last.from : null;
    const from = chosen && this.middleOnScreen(chosen, this.steppedFrom);
    let best: InteractZone | null = null;
    let least = Infinity;
    let before: InteractZone | null = null;
    let beforeCosts = Infinity;
    for (const zone of zones) {
      if (zone.id === chosen?.id || !this.selectable(zone)) continue;
      const at = this.middleOnScreen(zone, this.onScreen);
      if (!at) continue;
      let cost = Math.hypot(at.x, at.y);
      if (from) {
        // flat-ok: a place on the screen, not in the park
        const along = (at.x - from.x) * dx - (at.y - from.y) * dy;
        // flat-ok: a place on the screen, not in the park
        const across = dx !== 0 && zone.inRow && chosen?.inRow ? 0 : Math.abs((at.x - from.x) * dy) + Math.abs((at.y - from.y) * dx);
        if (along <= Math.max(LEAST_ALONG, across * LEAST_SLOPE)) continue;
        cost = along + across * ACROSS_COSTS;
      }
      if (zone.id === back) {
        before = zone;
        beforeCosts = cost;
      }
      if (cost < least) {
        least = cost;
        best = zone;
      }
    }
    if (before && beforeCosts <= least * WAY_BACK) best = before;
    if (!best) return;
    this.choose(best);
    this.stepped = chosen && { from: chosen.id, to: best.id, dx, dy };
    this.pending = null;
    this.deps.flash(best);
  }

  /**
   * Where the middle of what is drawn of a thing is on the screen, in halves of
   * the screen's height both ways, or null off it.
   */
  private middleOnScreen(zone: InteractZone, into: Vector3): Vector3 | null {
    const camera = this.view();
    const drawn = zone.pickParts?.[0] ?? zone.highlight;
    const box = drawn ? this.pickBoxes.boxFor(drawn) : null;
    if (box) {
      let [left, right, foot, top] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let corner = 0; corner < 8; corner += 1) {
        // flat-ok: the eight corners of a box, each put on the screen
        into.set(corner & 1 ? box.max.x : box.min.x, corner & 2 ? box.max.y : box.min.y, corner & 4 ? box.max.z : box.min.z).project(camera);
        left = Math.min(left, into.x);
        right = Math.max(right, into.x);
        foot = Math.min(foot, into.y);
        top = Math.max(top, into.y);
      }
      into.set((left + right) / 2, (foot + top) / 2, 0);
    } else into.set(zone.x, zone.y, zone.z).project(camera);
    if (Math.abs(into.x) > 1 || Math.abs(into.y) > 1) return null;
    const { elements } = camera.projectionMatrix;
    into.x *= elements[5]! / elements[0]!;
    return into;
  }

  /** As a tap chooses: it outlives what she is standing at, until she walks up to something else ({@link refreshSticky}). */
  private choose(zone: InteractZone): void {
    this.sticky = zone;
    this.stepped = null;
    this.tapBaseline = this.proximity?.id ?? null;
  }

  /**
   * Do it: now if she is standing there, after a walk if she is not.
   *
   * The walk is the ordinary routed one — the same `TapNavigator` a tap on open
   * ground uses — so it goes round the scenery and can be taken over at any
   * moment by simply walking, which silently drops the commit.
   */
  commit(action: ZoneAction): void {
    const zone = this.current;
    if (!zone) return;
    if (this.lowShowing && this.lowShownFor < LOW_PRIORITY_GUARD) return;
    this.commitZone(zone, action);
  }

  /** Is what is on show a low priority action? */
  private get lowShowing(): boolean {
    return this.current !== null && topPriority(this.currentActions) < ACTION_PRIORITY.ordinary;
  }

  /**
   * She has pressed something — anything, a chip, the key, a card the router
   * gave the key to: a low priority action waits {@link LOW_PRIORITY_WAIT}
   * from now.
   */
  notePress(): void {
    this.quietFor = 0;
  }

  /**
   * {@link commit}, for a zone that was never the live selection.
   *
   * `ui/ParkMap.ts` is the one caller: a tap on the map names an attraction
   * directly (by finding it under the tapped point, via `world/interact.ts`'s
   * `pickInteractZone`) rather than by first standing at it or hovering it, so
   * there is no `this.current` for {@link commit} to read. The rest of
   * the machinery — walk if far, run now if close, drop silently if she is
   * redirected before arriving, re-read the action live so an attraction that
   * has gone unavailable while she walked simply does nothing — is exactly
   * {@link commit}'s, because {@link advancePending} looks the zone and its
   * actions up fresh by id every frame rather than trusting anything cached
   * here. Nothing before this needed a second "use this attraction" path; this
   * doesn't invent one either.
   */
  commitZone(zone: InteractZone, action: ZoneAction, clicked = false): void {
    this.notePress();
    // Another child has it (`players/Busy.ts`): the chip only says so.
    if (action.taken) return;
    if (this.withinReach(zone) || this.ridingInReach(zone)) {
      this.pending = null;
      action.run(this.by);
      this.deps.flash(zone);
      return;
    }

    this.pending = { zoneId: zone.id, actionId: action.id, age: 0, clicked };
    this.deps.walkTo(zone.standX, standYOf(zone), zone.standZ);
    if (clicked) this.deps.flash(zone);
  }

  update(context: FrameContext): void {
    if (this.deps.blocked()) {
      // **A walked press outlives whatever has the screen.** Not dropped here:
      // her walk is only held while it is up (the park is paused under every
      // one of them), and {@link advancePending} resolves the press when the
      // screen is hers again — on arrival, or at once if she is already there.
      // It used to be dropped, so a Cute-o-dex pop-up on the way up the Rail
      // Race's stairs left her standing on the platform, not riding (18 Dec 2026).
      this.clear();
      // `lastSelected` deliberately survives: the press that used the thing is
      // the press that opened the panel over it, and `handleInteractPress` —
      // which runs after this, from `InteractRouter` — is where that press gets
      // its confirmation flash.
      this.quietFor = 0;
      return;
    }

    this.advancePending(context.dt);

    const zones = this.deps.zones();
    this.proximity = this.pickNearby(zones);
    this.hovered = this.hover(zones, context.dt);
    if (this.hovered && this.deps.choosing?.() && this.hovered.id !== this.sticky?.id) this.choose(this.hovered);
    this.refreshSticky(zones);

    const pointed = this.hovered ?? this.walkingTo(zones);
    this.byMouse = pointed !== null;
    let chosen = pointed ?? this.sticky ?? this.proximity;
    let actions = chosen ? actionsOnShow(chosen.actions?.(this.by) ?? []) : [];
    const low = chosen !== null && topPriority(actions) < ACTION_PRIORITY.ordinary;
    // On a ride, or with anything better to offer, the wait has not begun.
    // Walking to a chip she pressed is still using it.
    this.quietFor = (chosen && !low) || this.pending || this.player.riding ? 0 : this.quietFor + context.dt;
    if (low && !this.hovered && this.quietFor < LOW_PRIORITY_WAIT) {
      chosen = null;
      actions = [];
    }
    this.lowShownFor = low && chosen && chosen.id === this.current?.id ? this.lowShownFor + context.dt : 0;
    this.current = chosen;
    this.currentActions = actions;
    this.lastSelected = chosen;

    this.setPointerCursor(this.hovered !== null || this.deps.pointsAtOther?.() === true);
  }

  /**
   * **A thing she was sent to is used on arrival** on a frame {@link update}
   * was blocked by a panel that lies beside her picture (her map,
   * `ScreenPanel.beside`): player one's map is no block at all, so hers is
   * used under it; a second child's has her buttons, and without this she
   * stood at the stall until she shut it.
   */
  arrive(dt: number): void {
    this.advancePending(dt);
  }

  dispose(): void {
    this.setPointerCursor(false);
    this.pickBoxes.clear();
  }

  /**
   * The E key, and the SELECTION RULE's "press the key ... to do it".
   *
   * Called by `world/InteractRouter.ts` and nowhere else, after this frame's
   * {@link update} has settled what is selected — so the action that runs is,
   * by construction, the one whose chip is on screen. That is the whole of
   * GitHub issue #122: *"E must act on exactly the item the chip shows."*
   *
   * {@link commit} does the rest of the rule — standing at it, it runs now;
   * selected from across the park, she walks there and it runs on arrival.
   *
   * ### Why this used to refuse to run an in-reach action
   *
   * It flashed and returned instead, because the system that owned the zone was
   * *also* watching this press with a proximity check of its own and had already
   * acted on it. Running it here as well would have fired twice — and on a tree
   * that meant climbing and instantly un-climbing, the double-fire hazard noted
   * on #103. Those rival readers are gone (`InputSystem.takeInteractPress` is
   * the only reader of the key now), so there is nothing left to double-fire
   * with, and the special case that worked around them goes with them.
   */
  handleInteractPress(): void {
    if (!this.lowShowing) this.notePress();
    if (this.deps.blocked()) {
      // A panel already had the screen when this press arrived, so there is
      // nothing in the park to run. Flashing whatever was selected last is the
      // gentlest possible "not now" — and it is once, because the flash clears
      // it.
      //
      // This used to be the *ordinary* path for opening a shop or a stall: the
      // owning system ran earlier in the frame, opened its panel, and by the
      // time the selection was consulted the screen was already blocked. Now
      // the panel is opened from here, so `commit` does the activation flash
      // itself and this is only the leftover case.
      if (this.lastSelected) this.deps.flash(this.lastSelected);
      this.lastSelected = null;
      return;
    }

    if (!this.current) return;
    const primary = primaryOf(this.currentActions);
    if (primary) this.commit(primary);
  }

  /**
   * F, R or pad X: runs the chip that many after the first, if it is showing —
   * the same path as a press on that chip.
   */
  handleOtherChipPress(after: 1 | 2): void {
    if (!this.lowShowing) this.notePress();
    if (this.deps.blocked() || !this.current) return;
    const primary = primaryOf(this.currentActions);
    const other = this.currentActions.filter((action) => action !== primary)[after - 1];
    if (other) this.commit(other);
  }

  // -------------------------------------------------------------- internals

  /** Runs a walked-to action once the walk lands, and gives up when it plainly has not. */
  private advancePending(dt: number): void {
    const pending = this.pending;
    if (!pending) return;

    pending.age += dt;
    if (pending.age > COMMIT_TIMEOUT) {
      this.pending = null;
      return;
    }
    // Still on her way. `walking()` goes false the moment the navigator arrives,
    // gives up, or is taken over by a hand on the controls.
    if (this.deps.walking()) return;
    this.pending = null;

    const zone = this.deps.zones().find((candidate) => candidate.id === pending.zoneId);
    if (!zone || !this.withinReach(zone)) return;

    // Re-read rather than remembered: by the time it is her turn the thing may
    // have changed (the train pulled out), and the action is not on offer any more.
    const action = zone.actions?.(this.by).find((candidate) => candidate.id === pending.actionId);
    if (!action) return;
    action.run(this.by);
    this.deps.flash(zone);
  }

  /** What a click is walking her to, for as long as it is on offer. */
  private walkingTo(zones: readonly InteractZone[]): InteractZone | null {
    if (!this.pending?.clicked) return null;
    const { zoneId } = this.pending;
    const zone = zones.find((one) => one.id === zoneId);
    return zone && this.selectable(zone) ? zone : null;
  }

  /** Drops a sticky selection that has gone stale, and keeps the object identity fresh. */
  private refreshSticky(zones: readonly InteractZone[]): void {
    const sticky = this.sticky;
    if (!sticky) return;

    // Zones are rebuilt every frame, so hold the id rather than the object.
    const live = zones.find((zone) => zone.id === sticky.id);
    if (!live || !this.selectable(live) || onlyLowPriority(live, this.by)) {
      this.dropSticky();
      return;
    }
    // Walking up to something else is a choice, and it wins over whatever was
    // tapped a moment ago. The tapped one outranks it only for as long as
    // proximity still holds what it held when she tapped — see `tapOutlives`. A low priority one never does:
    // it is not something she walked up to.
    if (this.proximity && this.proximity.id !== live.id && !onlyLowPriority(this.proximity, this.by) && !this.tapOutlives(this.proximity)) {
      this.dropSticky();
      return;
    }
    this.sticky = live;
  }

  /**
   * **Does a tapped pick outlive this proximity pick?** Only if proximity has
   * not changed since the tap: she chose the tapped thing over the one she was
   * standing at, and nothing she has done since says otherwise.
   *
   * It used to be dropped whenever proximity held *anything else*. So a child
   * standing at one thing could never select another by tapping it, contrary to
   * this file's own header ("dropped … when you walk up to something else").
   * Nobody noticed while no two things stood close together. The Library's big
   * readers' shelf has six books within one stand's reach: tapping the one she
   * wanted put the chip back on the book she was standing at, a frame later.
   */
  private tapOutlives(proximity: InteractZone): boolean {
    return this.tapBaseline !== undefined && this.tapBaseline === proximity.id;
  }

  private dropSticky(): void {
    this.sticky = null;
    this.tapBaseline = undefined;
  }

  private clear(): void {
    this.dropSticky();
    this.hovered = null;
    this.pickAgain = true;
    this.proximity = null;
    this.current = null;
    this.currentActions = [];
    this.setPointerCursor(false);
  }

  /** Only ever written on a change: the cursor is a style recalc, every frame is not. */
  private setPointerCursor(on: boolean): void {
    // A child with no mouse has no pointer to turn: the canvas's is the mouse player's alone.
    if (!this.canvas) return;
    const want = on ? 'true' : 'false';
    if (this.canvas.dataset.hover === want) return;
    this.canvas.dataset.hover = want;
  }

  /** A zone worth selecting: it has something you could do to it right now. */
  private selectable(zone: InteractZone): boolean {
    if (this.player.riding && !zone.selectableWhileRiding) return false;
    const actions = zone.actions?.(this.by);
    return actions !== undefined && actions.length > 0;
  }

  private withinReach(zone: InteractZone): boolean {
    const { position } = this.player;
    if (Math.abs(position.y - zone.y) > ZONE_HEIGHT_TOLERANCE) return false;
    return reachDistance(zone, position.x, position.z) <= standRadiusOf(zone);
  }

  /**
   * {@link commitZone}'s second way of counting as "already there" — a
   * `selectableWhileRiding` zone, while riding, is always in reach.
   *
   * `standX`/`standZ` on a zone like this describe the ordinary *walk-up*
   * point (`world/train/station.ts`'s platform, `KeychainShop.ts`'s
   * counter-front points) — a place `TapNavigator` routes a **walking**
   * character to. A riding character is not walking anywhere: `beginRide()`
   * hands her to the ride/view for exactly this reason, and
   * `TapNavigator.navigateTo` refuses outright while `player.riding` is true
   * (its own doc comment). So when `withinReach` says no for a zone the ride
   * itself opted into offering, the honest reading is not "walk closer" —
   * there is nowhere to walk to and no way to get there — it is "she's
   * exactly where the ride put her; that's what counts as reach here."
   * Without this, `commitZone` would queue a walk that can never start, time
   * out after {@link COMMIT_TIMEOUT}, and equip nothing — the exact shape of
   * the bug `KeychainShop.ts`'s locked keyring picker hit (PR #331): she is
   * teleported to one fixed point for the whole view, and every one of the
   * six keyrings' own walk-up points sit 3.2-3.9 m from it, well outside
   * their `standRadius`.
   *
   * Scoped to `selectableWhileRiding` zones specifically, not "riding, full
   * stop": that flag is already the one place in this codebase that decides
   * which zones are meant to be actionable mid-ride at all (see
   * `InteractZone.selectableWhileRiding`'s own doc comment) — a zone that
   * never opted in still needs a real, impossible-while-riding walk, exactly
   * as before.
   */
  private ridingInReach(zone: InteractZone): boolean {
    return this.player.riding && (zone.selectableWhileRiding ?? false);
  }

  /**
   * The nearest selectable zone the player is standing at, or null.
   *
   * Higher priority ({@link ACTION_PRIORITY}) wins before anything else. Then
   * higher {@link InteractZone.selectRank} wins outright — the old "an
   * interactable you can act on beats a sign you can read" precedence — and
   * equal ranks are settled by distance, with the current pick kept unless a
   * rival beats it by more than the {@link hysteresisBand} between the two.
   */
  private pickNearby(zones: readonly InteractZone[]): InteractZone | null {
    const { position } = this.player;
    let best: InteractZone | null = null;
    let bestPriority = -Infinity;
    let bestRank = -Infinity;
    let bestDistance = Infinity;
    /** The held zone as this frame rebuilt it (stands move: the lift doors follow the car), if still in reach. */
    let held: InteractZone | null = null;
    let heldDistance = Infinity;

    for (const zone of zones) {
      if (!this.selectable(zone)) continue;
      if (Math.abs(position.y - zone.y) > ZONE_HEIGHT_TOLERANCE) continue;
      const distance = reachDistance(zone, position.x, position.z);
      if (distance > standRadiusOf(zone)) continue;

      const priority = topPriority(zone.actions?.(this.by) ?? []);
      const rank = zone.selectRank ?? 0;
      if (zone.id === this.proximity?.id) {
        held = zone;
        heldDistance = distance;
      }
      const same = priority === bestPriority;
      if (priority > bestPriority || (same && (rank > bestRank || (rank === bestRank && distance < bestDistance)))) {
        best = zone;
        bestPriority = priority;
        bestRank = rank;
        bestDistance = distance;
      }
    }

    if (held && best && best.id !== held.id) {
      const heldRank = held.selectRank ?? 0;
      const heldPriority = topPriority(held.actions?.(this.by) ?? []);
      if (bestPriority <= heldPriority && bestRank <= heldRank && bestDistance >= heldDistance - this.hysteresisBand(held, best)) return held;
    }
    return best;
  }

  /**
   * **How much nearer `rival`'s stand must be than `held`'s before it takes the
   * selection**: {@link HYSTERESIS_MARGIN}, but never more than
   * {@link HYSTERESIS_SHARE} of the gap between the two stands. So on — or
   * within a quarter of that gap of — another zone's own stand, the zone she
   * held before always lets go, and midway between the two she still sees no
   * flicker.
   */
  private hysteresisBand(held: InteractZone, rival: InteractZone): number {
    const gap = Math.hypot(held.standX - rival.standX, held.standZ - rival.standZ);
    return Math.min(HYSTERESIS_MARGIN, HYSTERESIS_SHARE * gap);
  }

  /**
   * **What the mouse is over, or null.** One pick a frame at most, and only when
   * the mouse, the view or the thing itself has moved since the last.
   */
  private hover(zones: readonly InteractZone[], dt: number): InteractZone | null {
    if (this.pointing === null || this.pointerRests) return null;
    this.pointerStill += dt;

    const { matrixWorld, projectionMatrix } = this.view();
    const was = this.hovered;
    const now = was && (zones.find((zone) => zone.id === was.id) ?? this.deps.pointedAtOnly?.().find((zone) => zone.id === was.id) ?? null);
    if (this.pointing === 'chip') return now && this.selectable(now) ? now : null;

    const at = this.pickedAt;
    const thingMoved = now !== null && (at.x !== now.x || at.y !== now.y || at.z !== now.z);
    if (!this.pickAgain && !thingMoved && this.pickedFrom.equals(matrixWorld) && this.pickedThrough.equals(projectionMatrix)) {
      return now && this.selectable(now) ? now : null;
    }
    this.pickAgain = false;
    this.pickedFrom.copy(matrixWorld);
    this.pickedThrough.copy(projectionMatrix);
    this.ndc.set(this.pointerX, this.pointerY);
    const zone = this.pointedAt(zones);
    if (zone) this.pickedAt.set(zone.x, zone.y, zone.z);
    return zone;
  }

  private view(): Camera {
    return this.deps.view?.() ?? this.camera.camera;
  }

  /** What a mouse at {@link ndc} is on: what a tap there would pick and what only a mouse can, if she can see it. */
  private pointedAt(zones: readonly InteractZone[]): InteractZone | null {
    this.raycaster.setFromCamera(this.ndc, this.view());
    const { ray } = this.raycaster;
    let zone = this.pickRay(ray, zones, 'mouse');
    let reach = this.pickedReach;
    const other = this.deps.pointedAtOnly?.();
    const companion = other && other.length > 0 ? this.pickRay(ray, other, 'companion') : null;
    if (companion && (!zone || this.pickedReach < reach)) {
      zone = companion;
      reach = this.pickedReach;
    }
    if (!zone) return null;
    const thing = (zone.highlight ?? zone.outline?.[0])?.object ?? null;
    return (thing && !shown(thing)) || this.deps.hides?.(ray, reach, thing) ? null : zone;
  }

  /**
   * The selectable zone under a ray, or null.
   *
   * Tested against the target's pick box where it names an object — so a tall
   * shop front can be pointed at anywhere up its awning; `world/pickBox.ts`
   * says what that box covers — and against the zone's own `pickRadius` sphere
   * otherwise. Nearest hit along the ray wins.
   */
  private pickRay(ray: Ray, zoneList?: readonly InteractZone[], by: 'tap' | 'mouse' | 'companion' = 'tap'): InteractZone | null {
    const zones = zoneList ?? this.deps.zones();
    const { position } = this.player;
    let best: InteractZone | null = null;
    let bestDistance = Infinity;

    for (const zone of zones) {
      const dx = zone.x - position.x;
      const dz = zone.z - position.z;
      // Cheap, and it is also what keeps the building's interior — six hundred
      // metres away in its own space — out of the park's picking.
      if (dx * dx + dz * dz > MAX_PICK_DISTANCE * MAX_PICK_DISTANCE) continue;

      const hit = this.intersect(ray, zone, by !== 'tap');
      if (hit === null || hit >= bestDistance || !this.selectable(zone) || (by !== 'companion' && onlyLowPriority(zone, this.by))) continue;
      best = zone;
      bestDistance = hit;
    }
    this.pickedReach = bestDistance;
    return best;
  }

  /**
   * Distance along the ray to this zone, or null for a miss: to the nearest of
   * its {@link InteractZone.pickParts}' boxes where it names them, else to its
   * highlight's box, else into its own sphere. A mouse goes by its
   * {@link InteractZone.outline} before the sphere.
   */
  private intersect(ray: Ray, zone: InteractZone, byMouse: boolean): number | null {
    const parts = zone.pickParts ?? (byMouse && !zone.highlight ? zone.outline : undefined);
    if (parts) {
      const hit = this.pickBoxes.nearestHit(ray, parts);
      if (hit !== undefined) return hit;
    } else {
      const box = zone.highlight ? this.pickBoxes.boxFor(zone.highlight) : null;
      if (box) {
        const hit = ray.intersectBox(box, this.scratchPoint);
        return hit ? ray.origin.distanceTo(hit) : null;
      }
    }
    this.scratchSphere.center.set(zone.x, zone.y + zone.pickRadius * 0.5, zone.z);
    this.scratchSphere.radius = zone.pickRadius;
    const hit = ray.intersectSphere(this.scratchSphere, this.scratchPoint);
    return hit ? ray.origin.distanceTo(hit) : null;
  }
}

/** The one E runs, and a click. */
function primaryOf(actions: readonly ZoneAction[]): ZoneAction | undefined {
  return actions.find((action) => action.id === PRIMARY_ACTION) ?? actions.find((action) => !action.second);
}

/** Is it drawn at all: nothing over it put away? */
function shown(object: Object3D): boolean {
  for (let at: Object3D | null = object; at; at = at.parent) if (!at.visible) return false;
  return true;
}
