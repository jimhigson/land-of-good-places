import { Raycaster, Sphere, Vector2, Vector3, type Ray } from 'three';
import type { FrameContext, GameSystem } from '../core/types';
import type { IsoCamera } from '../core/IsoCamera';
import type { Player } from '../entities/Player';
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
 * - **Hover.** A mouse over a zone selects it, which is also what turns the
 *   cursor into a pointer (GAME_DESIGN's HIGHLIGHT RULE asks for both, and doing
 *   it here means one decision with two effects).
 *
 * Tap and hover both set the same *sticky* selection, and that is deliberate:
 * the chips are DOM buttons floating over the canvas, so moving the mouse from
 * the item towards its chip leaves the canvas and drops the hover. If hover
 * alone held the selection, the chips would vanish exactly as you reached for
 * them. Sticky is dropped when a tap misses everything, when the zone stops
 * offering actions, or when you walk up to something else.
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
}

/** A tapped chip whose thing is too far away to use from here: walk, then run. */
interface PendingCommit {
  readonly zoneId: string;
  readonly actionId: string;
  age: number;
}

export class Selection implements GameSystem {
  readonly name = 'selection';

  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly scratchSphere = new Sphere();
  private readonly scratchPoint = new Vector3();
  private readonly onScreen = new Vector3();
  /** What a ray must hit to pick a zone that names an object — `world/pickBox.ts` owns what that covers. */
  private readonly pickBoxes = new PickBoxes();

  private hasCursor = false;
  private sticky: InteractZone | null = null;
  /**
   * **What proximity held when a tap chose {@link sticky}** — that zone's id,
   * or `null` if she was standing at nothing — so that "walking up to
   * something else" (which drops a tapped pick) means *the proximity pick
   * changed since the tap*, not merely *differs from it*. `undefined` whenever
   * the sticky pick came from hover, or there is none: hover never outranks a
   * different proximity pick (see {@link refreshSticky}).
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

  private readonly player: Player;
  private readonly camera: IsoCamera;
  /**
   * The park canvas, so that pointing at something usable also turns the
   * cursor into a pointer. The rule lives in `style.css`
   * (`#game-canvas[data-hover]`); this only says when.
   */
  private readonly canvas: HTMLCanvasElement;
  private readonly deps: SelectionDeps;

  constructor(
    player: Player,
    camera: IsoCamera,
    /**
     * The park canvas, so that pointing at something usable also turns the
     * cursor into a pointer. The rule lives in `style.css`
     * (`#game-canvas[data-hover]`); this only says when.
     */
    canvas: HTMLCanvasElement,
    deps: SelectionDeps,
  ) {
    this.player = player;
    this.camera = camera;
    this.canvas = canvas;
    this.deps = deps;
  }

  /** The one selected thing, or null. Read by `Highlights` and `ActionChips`. */
  get selected(): InteractZone | null {
    return this.current;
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
    this.ndc.set(ndcX, ndcY);
    this.hasCursor = true;
  }

  clearCursor(): void {
    this.hasCursor = false;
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

    this.ndc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndc, this.camera.camera);
    const zone = this.pickRay(this.raycaster.ray);

    if (!zone) {
      // A tap on open ground is also "never mind that": it puts the selection
      // away, so the chips do not hang about over something she has walked off.
      this.dropSticky();
      return false;
    }

    this.sticky = zone;
    // A tap is a choice made where she stands: it outlives what she is
    // standing at, until she walks up to something else (`refreshSticky`).
    this.tapBaseline = this.proximity?.id ?? null;
    this.pending = null;
    // On a phone there is no hover at all, so this burst is the only thing that
    // tells a child her tap landed on the thing she aimed at.
    this.deps.flash(zone);
    return true;
  }

  /**
   * On to the next thing she could use that way on the screen (`dy` is down), as
   * a tap on it would: for a view of several things with a controller or the
   * arrows (the keyring rack). With nothing chosen yet, the middle one.
   */
  step(dx: number, dy: number): void {
    if (this.deps.blocked()) return;
    const camera = this.camera.camera;
    const from = this.sticky ? this.onScreen.set(this.sticky.x, this.sticky.y, this.sticky.z).project(camera) : this.onScreen.set(0, 0, 0);
    const { x, y } = from;
    let best: InteractZone | null = null;
    let least = Infinity;
    for (const zone of this.deps.zones()) {
      if (zone.id === this.sticky?.id || !this.selectable(zone)) continue;
      const at = this.onScreen.set(zone.x, zone.y, zone.z).project(camera);
      if (Math.abs(at.x) > 1 || Math.abs(at.y) > 1) continue;
      const ahead = this.sticky ? (at.x - x) * dx - (at.y - y) * dy : 0;
      if (this.sticky && ahead <= 0.01) continue;
      const off = this.sticky ? Math.abs((at.x - x) * dy) + Math.abs((at.y - y) * dx) : Math.hypot(at.x, at.y);
      const cost = ahead + off * 2;
      if (cost < least) {
        least = cost;
        best = zone;
      }
    }
    if (!best) return;
    this.sticky = best;
    this.tapBaseline = this.proximity?.id ?? null;
    this.pending = null;
    this.deps.flash(best);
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
  commitZone(zone: InteractZone, action: ZoneAction): void {
    this.notePress();
    if (this.withinReach(zone) || this.ridingInReach(zone)) {
      this.pending = null;
      action.run();
      this.deps.flash(zone);
      return;
    }

    this.pending = { zoneId: zone.id, actionId: action.id, age: 0 };
    this.deps.walkTo(zone.standX, standYOf(zone), zone.standZ);
  }

  /**
   * **A press on a chip that has just gone** — `ui/ActionChips.ts`, inside its
   * zone's {@link InteractZone.lateTapSeconds}. Runs now, wherever she stands:
   * a zone opts in only when its action copes with the distance itself. Not
   * while something else has the screen.
   */
  commitLate(zone: InteractZone, action: ZoneAction): void {
    if (this.deps.blocked()) return;
    this.notePress();
    this.pending = null;
    action.run();
    this.deps.flash(zone);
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
    const hovered = this.hoverPick(zones);
    this.proximity = this.pickNearby(zones);
    this.refreshSticky(zones, hovered);

    let chosen = this.sticky ?? this.proximity;
    let actions = chosen ? actionsOnShow(chosen.actions?.() ?? []) : [];
    const low = chosen !== null && topPriority(actions) < ACTION_PRIORITY.ordinary;
    // On a ride, or with anything better to offer, the wait has not begun.
    // Walking to a chip she pressed is still using it.
    this.quietFor = (chosen && !low) || this.pending || this.player.riding ? 0 : this.quietFor + context.dt;
    if (low && this.quietFor < LOW_PRIORITY_WAIT) {
      chosen = null;
      actions = [];
    }
    this.lowShownFor = low && chosen && chosen.id === this.current?.id ? this.lowShownFor + context.dt : 0;
    this.current = chosen;
    this.currentActions = actions;
    this.lastSelected = chosen;

    this.setPointerCursor(hovered !== null || this.deps.pointsAtOther?.() === true);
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
    const primary =
      this.currentActions.find((action) => action.id === PRIMARY_ACTION) ?? this.currentActions[0];
    if (primary) this.commit(primary);
  }

  /**
   * F, R or pad X: runs the chip that many after the first, if it is showing —
   * the same path as a press on that chip.
   */
  handleOtherChipPress(after: 1 | 2): void {
    if (!this.lowShowing) this.notePress();
    if (this.deps.blocked() || !this.current) return;
    const primary =
      this.currentActions.find((action) => action.id === PRIMARY_ACTION) ?? this.currentActions[0];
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
    const action = zone.actions?.().find((candidate) => candidate.id === pending.actionId);
    if (!action) return;
    action.run();
    this.deps.flash(zone);
  }

  /** Drops a sticky selection that has gone stale, and keeps the object identity fresh. */
  private refreshSticky(zones: readonly InteractZone[], hovered: InteractZone | null): void {
    // Hovering the thing a tap already chose keeps the tap's standing: on a
    // desktop the mouse is still over what was just clicked.
    if (hovered && hovered.id !== this.sticky?.id) {
      this.sticky = hovered;
      this.tapBaseline = undefined;
    }

    const sticky = this.sticky;
    if (!sticky) return;

    // Zones are rebuilt every frame, so hold the id rather than the object.
    const live = zones.find((zone) => zone.id === sticky.id);
    if (!live || !this.selectable(live) || onlyLowPriority(live)) {
      this.dropSticky();
      return;
    }
    // Walking up to something else is a choice, and it wins over whatever was
    // tapped a moment ago. A hovered pick never outranks a different proximity
    // pick; a tapped one does, for as long as proximity still holds what it
    // held when she tapped — see `tapOutlives`. A low priority one never does:
    // it is not something she walked up to.
    if (this.proximity && this.proximity.id !== live.id && !onlyLowPriority(this.proximity) && !this.tapOutlives(this.proximity)) {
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
    this.proximity = null;
    this.current = null;
    this.currentActions = [];
    this.setPointerCursor(false);
  }

  /** Only ever written on a change: the cursor is a style recalc, every frame is not. */
  private setPointerCursor(on: boolean): void {
    const want = on ? 'true' : 'false';
    if (this.canvas.dataset.hover === want) return;
    this.canvas.dataset.hover = want;
  }

  /** A zone worth selecting: it has something you could do to it right now. */
  private selectable(zone: InteractZone): boolean {
    if (this.player.riding && !zone.selectableWhileRiding) return false;
    const actions = zone.actions?.();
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

      const priority = topPriority(zone.actions?.() ?? []);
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
      const heldPriority = topPriority(held.actions?.() ?? []);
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
   * What the mouse is over, or null when there is no mouse or it is over
   * nothing selectable. Not gated on `player.riding` for the same reason
   * {@link handleTap} isn't — {@link pickRay} already filters through
   * {@link selectable}, which is the one place `selectableWhileRiding` is
   * enforced.
   */
  private hoverPick(zones: readonly InteractZone[]): InteractZone | null {
    if (!this.hasCursor) return null;
    this.raycaster.setFromCamera(this.ndc, this.camera.camera);
    return this.pickRay(this.raycaster.ray, zones);
  }

  /**
   * The selectable zone under a ray, or null.
   *
   * Tested against the target's pick box where it names an object — so a tall
   * shop front can be pointed at anywhere up its awning; `world/pickBox.ts`
   * says what that box covers — and against the zone's own `pickRadius` sphere
   * otherwise. Nearest hit along the ray wins.
   */
  private pickRay(ray: Ray, zoneList?: readonly InteractZone[]): InteractZone | null {
    const zones = zoneList ?? this.deps.zones();
    const { position } = this.player;
    let best: InteractZone | null = null;
    let bestDistance = Infinity;

    for (const zone of zones) {
      if (!this.selectable(zone)) continue;
      const dx = zone.x - position.x;
      const dz = zone.z - position.z;
      // Cheap, and it is also what keeps the building's interior — six hundred
      // metres away in its own space — out of the park's picking.
      if (dx * dx + dz * dz > MAX_PICK_DISTANCE * MAX_PICK_DISTANCE) continue;

      const hit = this.intersect(ray, zone);
      if (hit === null || hit >= bestDistance || onlyLowPriority(zone)) continue;
      best = zone;
      bestDistance = hit;
    }
    return best;
  }

  /**
   * Distance along the ray to this zone, or null for a miss: to the nearest of
   * its {@link InteractZone.pickParts}' boxes where it names them, else to its
   * highlight's box, else into its own sphere.
   */
  private intersect(ray: Ray, zone: InteractZone): number | null {
    if (zone.pickParts) {
      const hit = this.pickBoxes.nearestHit(ray, zone.pickParts);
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
