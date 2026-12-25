import { Vector3, type Camera, type Object3D } from 'three';
import { PLAYER_RADIUS } from '../core/constants';
import { isTouchDevice } from '../core/device';
import type { FrameContext, GameSystem } from '../core/types';
import type { Selection } from '../world/Selection';
import { PRIMARY_ACTION, type InteractZone, type ZoneAction } from '../world/interact';
import type { LabelIdentity, LabelView, ManagedLabel, ScreenRect } from './LabelManager';
import { iconSvg } from '../core/icons';
import { hasPicture, thingIconHtml, thingKey, type IconThing } from './thingIcon';

/**
 * The action chips — GAME_DESIGN.md's SELECTION RULE, step 2: *"once selected,
 * the possible actions show over the item itself"*.
 *
 * Little buttons floating over the selected thing: "Race the carts!", "Pick the
 * flower!", "Toys". They are plain `<button>`s, mounted in the ordinary
 * UI root, so the HIGHLIGHT RULE's rainbow hover/focus outline, the pointer
 * cursor and the activation flash all arrive for free from `style.css`'s global
 * rule and `ui/TapBurst.ts` — nothing here draws feedback of its own.
 *
 * They are positioned by projecting the item's world point to the screen every
 * frame, which is the same idea `NameLabel` and `SpeechBubble` use to keep a
 * label over a head. Those are sprites and these are DOM, for one reason: a
 * chip has to be *pressable*, and a sprite is not. The projection therefore
 * happens here rather than in three.js, through whichever camera the frame is
 * actually being drawn with — including a first-person ride camera, so that the
 * "Get off" chip is still there over the platform when a child is sitting in
 * the train looking at it.
 *
 * ### One box, not two (10 August 2026)
 *
 * There used to be a second box above the chips — a `SignCard` naming the thing
 * ("Reception", "The Rail Race!") with a line under it. The family's ruling that
 * day: *"the helpful text is a bit excessive… roll it into just the action."* So
 * the heading bubble is gone and the chip itself now carries the whole call to
 * action — "See the view", "Race the carts!" — which is why the labels below are
 * fuller than the old one-word verbs. One box, one thing to read.
 *
 * The DOM is rebuilt only when the action list actually changes, because that
 * changes about once a minute and the position changes sixty times a second.
 *
 * ### The chips are a label like any other (6 October 2026)
 *
 * They are the call to action for the selected item, and the `LabelManager`
 * decides whether they are drawn, exactly as it does for every pill and bubble
 * — which is how a chip goes away while its own action is talking (rule 1 in
 * `ui/LabelManager.ts`) instead of sitting on top of the answer. Their item is
 * the selected zone's id, so the reptile's "peep!" over the same exhibit is
 * the same item.
 *
 * ### Never over her (17 December 2026)
 *
 * Jim: *"we also need a new rule that the hints/buttons can't overlap the
 * playable. "Kick balls" often does."* GAME_DESIGN.md's PLAYER RULE. The kick's
 * chip floats over the balls at her feet, so from the park's camera it sat
 * square on her. So {@link place}, the one thing that puts a chip anywhere,
 * finishes every frame by measuring her on screen and, if the row would come
 * within {@link PLAYER_CLEARANCE_PX} of her, moving it to whichever side of her
 * is nearest — above, below, left or right — keeping to the side it is already
 * on unless another is much nearer. Every chip goes through here, so it holds
 * for every chip.
 */

/** How high above the item the chips float, as a floor and a ceiling in metres. */
const MIN_LIFT = 1.2;
const MAX_LIFT = 2.6;

/** How close to the edge of the screen a chip may be pushed, in CSS pixels. */
const EDGE_MARGIN = 14;

/** Keys the chips name, in order. The first is the ordinary interact key. */
import { chipKeyHtml, SECOND_PAD_BUTTON_LABEL, useKeyHtml } from './useKey';

const ACTION_KEYS = ['E', 'F', 'R'] as const;

/**
 * How many frames of where a moving chip was drawn {@link ActionChips.claimTap}
 * remembers — at 120 fps about half a second, which is as far back as any
 * `lateTapSeconds` reaches. Preallocated: this is written every frame.
 */
const RECENT_FRAMES = 64;

/** Slack round a remembered chip, CSS pixels: a fingertip, not a cursor. */
const CLAIM_SLACK_PX = 10;

/** Clear air kept between the chips and her, in CSS pixels — the PLAYER RULE. */
export const PLAYER_CLEARANCE_PX = 8;

/**
 * How much further, in CSS pixels, a chip will sit to stay on the side of her
 * it is already on — so a chip just level with her middle does not hop from one
 * side of her to the other as she walks.
 */
const SIDE_STICKINESS_PX = 40;

/** The sides of her a chip can be moved to. */
const SIDES = ['above', 'below', 'left', 'right'] as const;
export type Side = (typeof SIDES)[number];

/**
 * The character the chips must never cover. `Player` is one: her root sits at
 * her feet, its local +Y is her up, and its units are metres.
 */
export interface ChipAvoids {
  readonly group: Object3D;
  /** How tall she is right now, hat and all, in metres. */
  readonly topHeight: number;
}

export class ActionChips implements GameSystem, ManagedLabel {
  readonly name = 'actionChips';
  readonly identity: LabelIdentity = { id: 'action-chips', item: '', kind: 'callToAction' };

  private readonly root: HTMLElement;
  private readonly row: HTMLElement;
  private readonly buttons: HTMLButtonElement[] = [];
  private readonly projected = new Vector3();

  /** What is currently on screen, so a rebuild is only ever a real change. */
  private signature = '';
  /** There is a selection with actions, so the chips want to be drawn. */
  private wanted = false;
  /** The manager's verdict for this frame. */
  private granted = false;
  private shown = false;
  /** Where the row's top-left corner and size were put this frame, in CSS px. */
  private readonly laidOut: ScreenRect = { left: 0, top: 0, right: 0, bottom: 0 };
  /**
   * Sizes measured when the row is rebuilt rather than every frame — the row
   * only changes size when its words do, and these are layout reads.
   */
  private rowWidth = 0;
  private rowHeight = 0;
  /** Her on-screen rectangle this frame, CSS px — what the chips keep clear of. */
  private readonly her: ScreenRect = { left: 0, top: 0, right: 0, bottom: 0 };
  /** The side of her the row was moved to last frame, or null when it was not moved. */
  private side: Side | null = null;
  private readonly corner = new Vector3();
  private readonly spot = { x: 0, y: 0 };
  /** What the row was showing on the last frame it was wanted: the zone and its actions, for {@link late}. */
  private showing: { zone: InteractZone; actions: readonly ZoneAction[] } | null = null;
  /**
   * **A row that has just gone, still pressable** — for a zone with
   * `lateTapSeconds`, until `until` (`performance.now()` ms). A tap on it then
   * runs what it was showing (`Selection.commitLate`): the tap already on its
   * way down as a wild pet's "Catch it!" faded is still meant for that pet.
   */
  private late: { zone: InteractZone; actions: readonly ZoneAction[]; until: number } | null = null;
  /**
   * **Where a moving chip was drawn, frame by frame** — for a zone with
   * `lateTapSeconds` only, and for one zone at a time ({@link recentZone}):
   * a ring of {@link RECENT_FRAMES} rectangles and the `performance.now()` of
   * each. See {@link claimTap}.
   */
  private readonly recent = Array.from({ length: RECENT_FRAMES }, () => ({ left: 0, top: 0, right: 0, bottom: 0, at: -Infinity }));
  private recentNext = 0;
  private recentZone: InteractZone | null = null;
  private recentActions: readonly ZoneAction[] = [];

  private readonly selection: Selection;
  private readonly activeCamera: () => Camera;
  private readonly riding: () => boolean;
  private readonly player: ChipAvoids;

  constructor(
    container: HTMLElement,
    selection: Selection,
    /** The camera the frame is being rendered with — the iso one, or a ride's. */
    activeCamera: () => Camera,
    /** True while a ride owns the character — see {@link place}. */
    riding: () => boolean,
    /** Her, whom no chip may cover — see {@link keepClearOfHer}. */
    player: ChipAvoids,
  ) {
    this.selection = selection;
    this.activeCamera = activeCamera;
    this.riding = riding;
    this.player = player;
    this.root = document.createElement('div');
    this.root.className = 'action-chips';
    this.root.dataset.show = 'false';
    this.root.dataset.late = 'false';

    this.row = document.createElement('div');
    this.row.className = 'action-chip-row';

    this.root.append(this.row);
    container.append(this.root);
  }

  update(_context: FrameContext): void {
    const zone = this.selection.selected;
    const actions = this.selection.actions;
    if (this.late && performance.now() > this.late.until) this.setLate(null);

    if (!zone || actions.length === 0) {
      this.wanted = false;
      this.apply();
      return;
    }

    this.showing = { zone, actions };
    this.identity.item = zone.id;
    this.sync(actions);
    this.wanted = this.place(zone);
    this.apply();
    this.remember(zone, actions);
  }

  /**
   * **A tap on the park where a moving chip just was** counts as pressing it,
   * for a zone with `lateTapSeconds` (a wild pet's "Catch it!"). That chip
   * rides on a running creature, so it can move out from under a finger in
   * the moment the finger takes to come down — the tap then lands on the park
   * behind it and walks her somewhere instead (measured: a touch dispatched at
   * the chip's centre arrived as a walk marker at her feet). True if it was
   * claimed, and the caller must then do nothing else with the tap.
   */
  claimTap(ndcX: number, ndcY: number): boolean {
    const zone = this.recentZone;
    const seconds = zone?.lateTapSeconds ?? 0;
    const action = this.recentActions[0];
    if (!zone || seconds <= 0 || !action) return false;
    const width = this.root.parentElement?.clientWidth ?? window.innerWidth;
    const height = this.root.parentElement?.clientHeight ?? window.innerHeight;
    const x = (ndcX * 0.5 + 0.5) * width;
    const y = (1 - (ndcY * 0.5 + 0.5)) * height;
    const since = performance.now() - seconds * 1000;
    for (const rect of this.recent) {
      if (rect.at < since) continue;
      if (x < rect.left - CLAIM_SLACK_PX || x > rect.right + CLAIM_SLACK_PX) continue;
      if (y < rect.top - CLAIM_SLACK_PX || y > rect.bottom + CLAIM_SLACK_PX) continue;
      this.forgetRecent();
      this.setLate(null);
      this.selection.commitLate(zone, action);
      return true;
    }
    return false;
  }

  /** Writes this frame's chip into {@link recent}, while it is drawn for a zone that asked. */
  private remember(zone: InteractZone, actions: readonly ZoneAction[]): void {
    if (!this.shown || !((zone.lateTapSeconds ?? 0) > 0)) return;
    if (this.recentZone?.id !== zone.id) this.forgetRecent();
    this.recentZone = zone;
    this.recentActions = actions;
    const rect = this.recent[this.recentNext];
    if (!rect) return;
    rect.left = this.laidOut.left;
    rect.top = this.laidOut.top;
    rect.right = this.laidOut.right;
    rect.bottom = this.laidOut.bottom;
    rect.at = performance.now();
    this.recentNext = (this.recentNext + 1) % RECENT_FRAMES;
  }

  private forgetRecent(): void {
    for (const rect of this.recent) rect.at = -Infinity;
    this.recentZone = null;
    this.recentActions = [];
  }

  measure(_view: LabelView, out: ScreenRect): boolean {
    if (!this.wanted) return false;
    out.left = this.laidOut.left;
    out.top = this.laidOut.top;
    out.right = this.laidOut.right;
    out.bottom = this.laidOut.bottom;
    return true;
  }

  grant(shown: boolean): void {
    this.granted = shown;
    this.apply();
  }

  /** True while the chips are on screen — the manager's verdict, applied. */
  get drawn(): boolean {
    return this.shown;
  }

  dispose(): void {
    this.root.remove();
  }

  // -------------------------------------------------------------- internals

  private apply(): void {
    const visible = this.wanted && this.granted;
    if (this.shown === visible) return;
    this.shown = visible;
    this.root.dataset.show = visible ? 'true' : 'false';
    // Going away: a zone that asked for it stays pressable a moment longer.
    // Coming back: whatever is showing now is what a tap means.
    const seconds = this.showing?.zone.lateTapSeconds ?? 0;
    if (!visible && this.showing && seconds > 0) {
      this.setLate({ ...this.showing, until: performance.now() + seconds * 1000 });
    } else {
      this.setLate(null);
    }
  }

  /** Sets {@link late}, and with it whether the faded row still takes a tap (`style.css`). */
  private setLate(late: ActionChips['late']): void {
    this.late = late;
    const want = late ? 'true' : 'false';
    if (this.root.dataset.late !== want) this.root.dataset.late = want;
  }

  /** A chip pressed: what it shows now, or — faded a moment ago — what it was showing then. */
  private press(at: number): void {
    const late = this.late;
    if (!this.shown && late && performance.now() <= late.until) {
      this.setLate(null);
      const action = late.actions[at];
      if (action) this.selection.commitLate(late.zone, action);
      return;
    }
    // Read fresh: a chip is pressed a frame or two after it was drawn, and
    // by then the train may have started moving.
    const action = this.selection.actions[at];
    if (action) this.selection.commit(action);
  }

  /** Rebuilds the row when — and only when — the actions change. */
  private sync(actions: readonly ZoneAction[]): void {
    // The key hint is part of the signature: it appears the moment she is close
    // enough for the key to actually do something (see `keyFor`). So is whether
    // a thing's picture is made yet, so the emoji gives way to it when it is.
    const signature = actions
      .map((action, index) => `${action.id} ${action.thing ? `${thingKey(action.thing)}${hasPicture(action.thing) ? '+' : ''}` : ''}${action.glyph ?? 'sparkle'}${action.label} ${this.keyFor(action, index)}`)
      .join('');
    if (signature === this.signature) return;
    this.signature = signature;

    while (this.buttons.length > actions.length) {
      this.buttons.pop()?.remove();
    }
    while (this.buttons.length < actions.length) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action-chip';
      const at = this.buttons.length;
      button.addEventListener('click', () => {
        button.blur();
        this.press(at);
      });
      this.buttons.push(button);
      this.row.append(button);
    }

    actions.forEach((action, index) => {
      const button = this.buttons[index];
      if (!button) return;
      const key = this.keyFor(action, index);
      button.setAttribute('aria-label', action.label);
      button.innerHTML =
        // A thing with a model is drawn as itself (`thingIcon.ts`); otherwise the
        // emoji. Never a picture made now while she walks: one made behind the
        // boot's cover (`chipThings`), or the emoji. Riding — the keyring
        // stall's locked view — she is not walking, so it may be made then.
        (action.thing
          ? thingIconHtml(action.thing, action.glyph ?? 'sparkle', 'small', !this.riding())
          : action.glyph
            ? `<span class="emoji">${iconSvg(action.glyph)}</span>`
            : '') +
        `<span>${escapeHtml(action.label)}</span>` +
        (key === ACTION_KEYS[0]
          ? useKeyHtml()
          : key
            ? chipKeyHtml(key, key === ACTION_KEYS[1] ? SECOND_PAD_BUTTON_LABEL : null)
            : '');
    });

    // Measured here rather than in `place`, which runs every frame: these are
    // layout reads, and the row only changes size when its words do.
    const row = this.row.getBoundingClientRect?.();
    this.rowWidth = row?.width ?? 0;
    this.rowHeight = row?.height ?? 0;
  }

  /**
   * The key this chip names, or `''` for none.
   *
   * Touch players have no keys, and a key hint on a thing she is standing too
   * far from would be a lie — the systems that own these zones only listen for
   * the press when she is standing at them, and from further off the chip walks
   * her over instead. So the hint appears exactly when the key works.
   */
  private keyFor(action: ZoneAction, index: number): string {
    if (isTouchDevice()) return '';
    if (!this.selection.inReach) return '';
    if (action.id === PRIMARY_ACTION || index === 0) return ACTION_KEYS[0];
    return ACTION_KEYS[Math.min(index, ACTION_KEYS.length - 1)] ?? '';
  }

  /**
   * Puts the chips over the item — and, when the item is not somewhere a chip
   * can sit, as near to it as one can while staying pressable.
   *
   * **Placed, never hidden**, and that is not a nicety: on the train the whole
   * point is that "Get off" is there while a child is sitting in the
   * first-person seat. QA found the chip existing, saying the right word, and
   * sitting half its own width off the left edge of the world; a first attempt
   * at clamping then parked it underneath the Menu button. A button she cannot
   * reach is worse than no button, so riding has a home of its own.
   */
  private place(zone: InteractZone): boolean {
    const width = this.root.parentElement?.clientWidth ?? window.innerWidth;
    const height = this.root.parentElement?.clientHeight ?? window.innerHeight;
    const halfRow = (this.rowWidth || 120) / 2;
    const rowHeight = this.rowHeight || 44;

    let x: number;
    let y: number;

    if (this.riding()) {
      // Riding, so she is *inside* the thing the chip is for: from the train's
      // first-person seat the platform she is standing at projects to a couple
      // of pixels off the left of the screen, and "over the item" has stopped
      // meaning anything useful. Home is the bottom middle — clear of the Menu
      // button in the opposite corner, and where a thumb already is.
      x = width / 2;
      y = height - EDGE_MARGIN;
    } else {
      const lift = Math.min(MAX_LIFT, Math.max(MIN_LIFT, 1.1 + zone.pickRadius * 0.3));
      this.projected.set(zone.x, zone.y + lift, zone.z).project(this.activeCamera());
      x = (this.projected.x * 0.5 + 0.5) * width;
      y = (1 - (this.projected.y * 0.5 + 0.5)) * height;

      // Off screen altogether — the camera has swung round it — goes home too,
      // rather than being dragged to whichever corner is nearest.
      if (this.projected.z > 1 || x < 0 || y < 0 || x > width || y > height) {
        x = width / 2;
        y = height - EDGE_MARGIN;
      }
    }

    // Everything that *is* on screen is merely nudged clear of the edges.
    // `translate(-50%, -100%)` means the row hangs up and to the left of this
    // point, so the margins are asymmetric: half a row to either side, a whole
    // row above, nothing below.
    x = clamp(x, halfRow + EDGE_MARGIN, width - halfRow - EDGE_MARGIN);
    y = clamp(y, rowHeight + EDGE_MARGIN, height - EDGE_MARGIN);

    // And never over her — the PLAYER RULE, last, so it holds wherever the
    // lines above put the row: over the item, at home, or pushed off an edge.
    if (this.measureHer(width, height)) {
      this.spot.x = x;
      this.spot.y = y;
      this.side = keepClearOfHer(this.spot, this.her, halfRow, rowHeight, width, height, this.side);
      x = this.spot.x;
      y = this.spot.y;
    } else {
      this.side = null;
    }

    this.root.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    // The rectangle the row occupies — the `translate(-50%, -100%)` above,
    // spelled out — which is what the label manager judges overlap by.
    this.laidOut.left = x - halfRow;
    this.laidOut.right = x + halfRow;
    this.laidOut.top = y - rowHeight;
    this.laidOut.bottom = y;
    return true;
  }

  /**
   * Her rectangle on screen, into {@link her}: a box round her from her feet
   * to the top of her head (hat and all), {@link PLAYER_RADIUS} to each side,
   * turned and placed as she is, its corners projected through the camera the
   * frame is drawn with. `false` when there is nothing to keep clear of — she
   * is not drawn (a first-person seat hides her), or part of her is behind the
   * camera, where a projection means nothing.
   */
  private measureHer(width: number, height: number): boolean {
    const group = this.player.group;
    if (!group.visible) return false;
    group.updateWorldMatrix(true, false);
    const camera = this.activeCamera();
    const radius = PLAYER_RADIUS;
    const top = this.player.topHeight;
    const her = this.her;
    her.left = Infinity;
    her.top = Infinity;
    her.right = -Infinity;
    her.bottom = -Infinity;
    for (let i = 0; i < 8; i += 1) {
      this.corner
        .set(i & 1 ? radius : -radius, i & 2 ? top : 0, i & 4 ? radius : -radius)
        .applyMatrix4(group.matrixWorld)
        .project(camera);
      if (!(this.corner.z >= -1 && this.corner.z <= 1)) return false;
      const px = (this.corner.x * 0.5 + 0.5) * width;
      const py = (1 - (this.corner.y * 0.5 + 0.5)) * height;
      her.left = Math.min(her.left, px);
      her.right = Math.max(her.right, px);
      her.top = Math.min(her.top, py);
      her.bottom = Math.max(her.bottom, py);
    }
    return true;
  }
}

/**
 * **The PLAYER RULE: a chip never covers her.** Given the row hung from `spot`
 * by its bottom middle (as {@link ActionChips} hangs it), moves `spot` so the
 * row is at least {@link PLAYER_CLEARANCE_PX} clear of `her` — to whichever
 * side of her is the shortest move, preferring the side it was on last frame
 * by {@link SIDE_STICKINESS_PX}, and kept {@link EDGE_MARGIN} inside the
 * screen. Returns the side used, or `null` when the row was already clear.
 *
 * If she fills so much of the screen that no side of her has room, the row
 * goes where it covers the least of her — the best that screen allows.
 */
export function keepClearOfHer(
  spot: { x: number; y: number },
  her: Readonly<ScreenRect>,
  halfRow: number,
  rowHeight: number,
  width: number,
  height: number,
  previous: Side | null,
): Side | null {
  const margin = PLAYER_CLEARANCE_PX;
  if (overlapArea(spot.x, spot.y, her, halfRow, rowHeight, margin) === 0) return null;

  let best: Side | null = null;
  let bestX = spot.x;
  let bestY = spot.y;
  let bestCost = Infinity;
  for (const side of SIDES) {
    let x = spot.x;
    let y = spot.y;
    // A pixel past the margin, so rounding cannot leave it just touching.
    if (side === 'above') y = her.top - margin - 1;
    else if (side === 'below') y = her.bottom + margin + 1 + rowHeight;
    else if (side === 'left') x = her.left - margin - 1 - halfRow;
    else x = her.right + margin + 1 + halfRow;
    x = clamp(x, halfRow + EDGE_MARGIN, width - halfRow - EDGE_MARGIN);
    y = clamp(y, rowHeight + EDGE_MARGIN, height - EDGE_MARGIN);
    // Clear of her beats any distance; among the clear, the shortest move,
    // with the side it is already on given its head start.
    const covered = overlapArea(x, y, her, halfRow, rowHeight, margin);
    const moved = Math.hypot(x - spot.x, y - spot.y); // flat-ok: screen pixels, not the world — y is down the screen
    const cost = covered * 1e6 + moved - (side === previous ? SIDE_STICKINESS_PX : 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = side;
      bestX = x;
      bestY = y;
    }
  }
  spot.x = bestX;
  spot.y = bestY;
  return best;
}

/** Square pixels of `her`, grown by `margin`, under the row hung from (x, y). */
function overlapArea(x: number, y: number, her: Readonly<ScreenRect>, halfRow: number, rowHeight: number, margin: number): number {
  const across = Math.min(x + halfRow, her.right + margin) - Math.max(x - halfRow, her.left - margin);
  const down = Math.min(y, her.bottom + margin) - Math.max(y - rowHeight, her.top - margin);
  return across > 0 && down > 0 ? across * down : 0;
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character,
  );
}

function clamp(value: number, low: number, high: number): number {
  // A viewport narrower than the row itself would give `low > high`; centring is
  // the only sane answer, and a phone in portrait with three chips can reach it.
  if (low > high) return (low + high) / 2;
  return Math.min(high, Math.max(low, value));
}

/**
 * **Every thing a chip in the park can show a picture of** — read off the
 * zones' own actions, the one owner of what each chip says, so the pictures
 * can be made behind the boot's cover rather than mid-walk (`thingIcon.ts`'s
 * `warmIcons`). A zone whose actions cannot be asked yet is skipped: its chip
 * shows its emoji.
 */
export function chipThings(zones: readonly InteractZone[]): IconThing[] {
  const things: IconThing[] = [];
  for (const zone of zones) {
    try {
      for (const action of zone.actions?.() ?? []) if (action.thing) things.push(action.thing);
    } catch {
      // Not askable before play starts — the chip keeps its emoji.
    }
  }
  return things;
}
