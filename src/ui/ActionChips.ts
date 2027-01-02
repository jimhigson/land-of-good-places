import { Vector3, type Camera, type Object3D } from 'three';
import { PLAYER_RADIUS } from '../core/constants';
import { isTouchDevice } from '../core/device';
import type { FrameContext, GameSystem } from '../core/types';
import type { Selection } from '../world/Selection';
import { PRIMARY_ACTION, type InteractZone, type ZoneAction } from '../world/interact';
import { LABEL_ENTRY_CUSHION_PX, LABEL_MARGIN_PX, rectsTouch, type LabelIdentity, type LabelView, type ManagedLabel, type ScreenRect } from './LabelManager';
import { iconSvg } from '../core/icons';
import { hasPicture, thingIconHtml, thingKey, type IconThing } from './thingIcon';

/**
 * The action chips — GAME_DESIGN.md's SELECTION RULE, step 2: *"once selected,
 * the possible actions show over the item itself"*.
 *
 * Little buttons floating over the selected thing: "Race the carts!", "Pick the
 * flower!", "See the toys!". They are plain `<button>`s, mounted in the ordinary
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
 *
 * ### Nor near the buttons at the top left (25 December 2026)
 *
 * Jim: *"no in-game clickable prompt should be under those buttons or within one
 * standard button spacing of them"*. The same place moves a row out of the
 * corner those buttons are in, {@link ActionChips.measureMenu}, before and while
 * it looks for a side of her: {@link keepOutOfCorner}.
 */

/** How high above the item the chips float, as a floor and a ceiling in metres. */
const MIN_LIFT = 1.2;
const MAX_LIFT = 2.6;

/** How close to the edge of the screen a chip may be pushed, in CSS pixels. */
const EDGE_MARGIN = 14;

/** Keys the chips name, in order. The first is the ordinary interact key. */
import { chipKeyHtml, SECOND_PAD_BUTTON_LABEL, useKeyHtml, type HintDevice } from './useKey';

const ACTION_KEYS = ['E', 'F', 'R'] as const;

/** How much of her own picture's width a row of chips may take before it wraps: the style sheet's `92vw`, of her part. */
const ROW_SHARE = 0.92;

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

/**
 * **What else a child's row keeps clear of in one picture of two children**:
 * the other child, and the other child's own row. `game/hud/PlayerHalves.ts`
 * says, and only while the two share a picture; `null` at every other time,
 * and always with one player.
 */
export interface ChipNeighbours {
  /** The other children in the picture: no chip of hers covers one of them either. */
  readonly players: readonly ChipAvoids[];
  /** The rows already given their place: hers is laid beside them, never over one. */
  readonly rows: readonly ActionChips[];
}

/** Clear air between two children's rows, CSS px: what the label manager asks of a label coming up, and a little over. */
const ROW_GAP = LABEL_MARGIN_PX + LABEL_ENTRY_CUSHION_PX + 2;

/** Left between the chips and the hop button while she rides, CSS px. */
const HOP_GAP = 18;
/** A row whose foot is within this of the screen's is at home at the bottom, CSS px. */
const FOOT = 90;

/** Left between a second child's row and player one's where the second gives way ({@link ActionChips.beside}), CSS px: more than the label manager's margin, so both stand. */
const BESIDE_GAP = 8;

/** What the menu's buttons keep to themselves: from the screen's top left to here, CSS px. */
export interface Corner {
  right: number;
  bottom: number;
  /** The buttons are at the right of her picture, and {@link right} is how far in from there: player one's half of a split screen may be the right-hand one. */
  fromRight?: boolean;
  /** …and at the foot of it, {@link bottom} being how far up. */
  fromFoot?: boolean;
}
const NO_CORNER: Readonly<Corner> = { right: 0, bottom: 0 };
/** At a stall, how much further from her than need be the row is put, and how much further yet it may be left, CSS px: the picture sways, and a button must not. */
const SWAY = 12;
const LEFT_BE = 36;
/** Scratch for {@link keepClearOfHer}, which runs in the frame. */
const at = { x: 0, y: 0 };

/**
 * Moves a row hung from `spot` by its bottom middle out of the `corner` (the
 * top-left one, unless it says otherwise), the shorter way of along or down;
 * down where along would leave the screen. `height` is asked only of a corner
 * at the foot.
 */
export function keepOutOfCorner(
  spot: { x: number; y: number },
  corner: Readonly<Corner>,
  halfRow: number,
  rowHeight: number,
  width: number,
  height = 0,
): void {
  const along = corner.right - (corner.fromRight ? width - spot.x - halfRow : spot.x - halfRow);
  const down = corner.bottom - (corner.fromFoot ? height - spot.y : spot.y - rowHeight);
  if (along <= 0 || down <= 0) return;
  if (along < down && corner.right + halfRow * 2 <= width - EDGE_MARGIN) spot.x += corner.fromRight ? -along : along;
  else spot.y += corner.fromFoot ? -down : down;
}

/** A part of the page, CSS px from the container's top-left corner. */
export interface ChipBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * **Her part of a picture that is laid over more of the screen than is hers**:
 * two players' angled split (`game/views/AngledSplit.ts`). The line between
 * the children goes through the middle of {@link ActionChips.bounds}.
 */
export interface ChipPart {
  /** The rectangle in her own corner of the display that is wholly hers: where a row with nowhere better goes, and how wide one may be. */
  home: Readonly<ChipBounds>;
  /** The way from the line into her part, one long, x to the right and y down. */
  wayX: number;
  wayY: number;
}
/** A row stays this far from the line between two children, CSS px. */
const LINE_MARGIN = 14;

/**
 * Moves a row hung from `spot` by its bottom middle to her side of the line
 * through the middle of a picture `width` by `height`: straight away from the
 * line, then along it where the screen ends first.
 */
export function keepToPart(spot: { x: number; y: number }, part: Readonly<ChipPart>, halfRow: number, rowHeight: number, width: number, height: number): void {
  const { wayX, wayY } = part;
  // How far inside her part the row's own worst corner is.
  const short = (): number => LINE_MARGIN - ((spot.x - width / 2) * wayX - Math.abs(wayX) * halfRow + (spot.y - rowHeight / 2 - height / 2) * wayY - (Math.abs(wayY) * rowHeight) / 2);
  const inside = (): void => {
    spot.x = clamp(spot.x, halfRow + EDGE_MARGIN, width - halfRow - EDGE_MARGIN);
    spot.y = clamp(spot.y, rowHeight + EDGE_MARGIN, height - EDGE_MARGIN);
  };
  let by = short();
  if (by <= 0) return;
  spot.x += wayX * by;
  spot.y += wayY * by;
  inside();
  by = short();
  if (by <= 0.5) return;
  // The screen's edge stopped it: the rest of the way is along the edge.
  if (Math.abs(wayX) > 1e-3) spot.x += by / wayX;
  inside();
  by = short();
  if (by > 0.5 && Math.abs(wayY) > 1e-3) spot.y += by / wayY;
  inside();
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
  /** How much of the screen's right side the hop button takes, CSS px (`ScreenControls.hopTakes`): `Game` says. */
  hopTakes = 0;
  /** The picture leaves the foot of the screen for the row (`stallShot.ts`), and may have some of her at its edge: it goes along the foot to be clear of her, never up to where the ✕ is. `Game` says. */
  footIsTheirs = false;
  /** …and that picture has come to rest, so the row may too. `Game` says. */
  pictureStill = false;
  /**
   * The part of the page that is her own picture, CSS px from the container's
   * top-left corner: the row is placed in it and kept inside it, and never
   * goes over the line into another child's half. `null`, as with one player,
   * is the whole container. `game/hud/PlayerHalves.ts` says.
   */
  bounds: Readonly<ChipBounds> | null = null;
  /** On an angled screen, where {@link bounds} is the whole picture, which part of it is hers; else `null`. `game/hud/PlayerHalves.ts` says. */
  part: Readonly<ChipPart> | null = null;
  /** Which corner of her own picture the menu's buttons are in, where that may not be the top left: a screen that can be split at an angle. `null`: the top left. */
  menuAt: { readonly right: boolean; readonly down: boolean } | null = null;
  /**
   * The other child and her row, while the two are in one picture: this row
   * keeps clear of both ({@link keepClearOfThem}). Two children stood together
   * on the snow each have a chip, and two rows laid over the same spot are one
   * row to the label manager, which drew one and hid the other.
   */
  neighbours: ChipNeighbours | null = null;
  /** What {@link keepClearOfThem} keeps clear of this frame, each grown by its own margin; kept to be used again. */
  private readonly them: ScreenRect[] = [];
  /** Which of them, and which side of it, the row was moved to last frame; -1 for none. */
  private themSide = -1;
  /**
   * Another child's chips drawn in the same picture (two players, one picture
   * of both): {@link share} says whose, and `game/hud/PlayerHalves.ts` takes
   * it away again while she has a half of her own. Two things follow. A thing
   * has one label, so while the other child's are up for the thing these are
   * for, these say they are for her own press of it, and both are drawn. And
   * this row is put clear of that one: only the second child's gives way.
   */
  beside: ActionChips | null = null;
  /** The thing the chips are up for now, or null while there are none. */
  get showing(): string | null {
    return this.wanted ? this.identity.item : null;
  }
  /** Where across her picture the chips' home is while she rides, 0 to 1: the middle, unless two children share one picture of a ride and each has her own side. Not asked while {@link home} says. */
  rideHome = 0.5;
  /**
   * Two children in one picture of them both ({@link bounds} is null then):
   * her own part of the screen over it, where her row goes when it is at
   * home at the foot (in the lift's car, at the feast), so each child's row
   * is at the foot of her own side. `null` with one player.
   * `game/hud/PlayerHalves.ts` says.
   */
  home: Readonly<ChipBounds> | null = null;
  /** The width the row was last capped at for {@link bounds}, CSS px; -1 for the style sheet's own cap. */
  private cappedAt = -1;
  /** The top-left corner the menu's buttons keep to themselves, CSS px of the whole container: its right and bottom edges. */
  private readonly menuCorner: Corner = { right: 0, bottom: 0 };
  /** Where the menu's buttons are on the page, whichever corner they are in ({@link menuAt}), and one of their gaps. */
  private readonly menuBox = { left: 0, top: 0, right: 0, bottom: 0, gap: 0 };
  private readonly remeasure: (() => void) | null = null;
  /** {@link menuCorner} as her own picture has it: what of it reaches into {@link bounds}. */
  private readonly corner: Corner = { right: 0, bottom: 0 };
  private readonly menuWatch: ResizeObserver | null = null;
  /** The side of her the row was moved to last frame, or null when it was not moved. */
  private side: Side | null = null;
  private readonly boxCorner = new Vector3();
  /** Where the row was left at a stall, across, and of what width; `NaN` for nowhere. */
  private heldX = NaN;
  private heldWidth = 0;
  private readonly spot = { x: 0, y: 0 };
  private readonly selection: Selection;
  private readonly activeCamera: () => Camera;
  private readonly riding: () => boolean;
  private readonly player: ChipAvoids;
  private readonly hint: (() => HintDevice) | null;
  private device: HintDevice | null = null;

  constructor(
    container: HTMLElement,
    selection: Selection,
    /** The camera the frame is being rendered with — the iso one, or a ride's. */
    activeCamera: () => Camera,
    /** True while a ride owns the character — see {@link place}. */
    riding: () => boolean,
    /** Her, whom no chip may cover — see {@link keepClearOfHer}. */
    player: ChipAvoids,
    /** The buttons at the top left, which no chip may come near. */
    menu?: HTMLElement,
    /** Which of her devices' buttons a chip names, or none for a mouse (`useKey.ts`'s `hintDeviceOf`). Absent: the keyboard's, as ever. */
    hint?: () => HintDevice,
  ) {
    this.hint = hint ?? null;
    this.selection = selection;
    this.activeCamera = activeCamera;
    this.riding = riding;
    this.player = player;
    this.root = document.createElement('div');
    this.root.className = 'action-chips';
    this.root.dataset.show = 'false';

    this.row = document.createElement('div');
    this.row.className = 'action-chip-row';

    this.root.append(this.row);
    container.append(this.root);
    // Measured when it changes size (a button comes or goes, a ride hides it,
    // the screen turns), never in a frame: these are layout reads.
    if (menu && typeof ResizeObserver !== 'undefined') {
      this.remeasure = () => this.measureMenu(menu, container);
      this.menuWatch = new ResizeObserver(() => {
        this.measureMenu(menu, container);
        // Its words are another size on another screen.
        this.measureRow();
      });
      this.menuWatch.observe(menu);
      this.menuWatch.observe(container);
    }
  }

  /**
   * **Two children play, and this is child `index`'s row**; `other` is the
   * other child's. From then on the two rows are different children's own
   * (`LabelIdentity.owner`: both stand at one thing), each is trimmed in her
   * colour (`data-player`), and in one picture of them both the second
   * child's is put clear of the first's. `null`: one player again.
   */
  share(index: number | null, other: ActionChips | null): void {
    this.beside = index !== null && index > 0 ? other : null;
    if (index === null) {
      delete this.identity.owner;
      delete this.root.dataset.player;
      this.home = null;
    } else {
      this.identity.owner = index;
      this.root.dataset.player = String(index);
    }
  }

  /** The menu's buttons have gone to another corner of the screen: a size that has not changed says nothing of that. */
  menuMoved(): void {
    this.remeasure?.();
  }

  /** Where the row is this frame, in the picture's pixels, or null while there is none. */
  get standing(): Readonly<ScreenRect> | null {
    return this.wanted ? this.laidOut : null;
  }

  update(_context: FrameContext): void {
    // Whose buttons these chips name: said on the row itself, so a second child's, laid over her picture from the
    // page's root, name her own device's and not the page's (`useKey.ts`). Written only when it changes.
    const device = this.hint?.();
    if (device !== undefined && device !== this.device) {
      this.device = device;
      this.root.dataset.input = device;
    }
    const zone = this.selection.selected;
    const actions = this.selection.actions;

    if (!zone || actions.length === 0) {
      this.wanted = false;
      this.apply();
      return;
    }

    this.identity.item = this.beside?.showing === zone.id ? `${zone.id}#hers` : zone.id;
    this.sync(actions);
    // In her own part of a shared screen the row wraps inside that part: the
    // style sheet's cap is the whole window's (`.action-chip-row`), and four
    // chips in a half ran off its edge. Written only when her part changes.
    const mine = this.part?.home ?? this.bounds;
    const cap = mine ? Math.round(mine.width * ROW_SHARE) : -1;
    if (cap !== this.cappedAt) {
      this.cappedAt = cap;
      this.row.style.maxWidth = cap < 0 ? '' : `${cap}px`;
      this.measureRow();
    }
    this.wanted = this.place(zone);
    this.apply();
  }

  /** How much of the foot of the screen the row takes, CSS px, while it is at home there; else 0. For whatever else is said at the foot (`Game`, `--foot-taken`). */
  get footTaken(): number {
    const height = this.bounds?.height ?? this.root.parentElement?.clientHeight ?? window.innerHeight;
    return this.wanted && this.laidOut.bottom > height - FOOT ? height - this.laidOut.top : 0;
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

  /** Is this one of the chips, or part of one? */
  holds(target: EventTarget | null | undefined): boolean {
    return target instanceof Node && this.root.contains(target);
  }

  /** True while the chips are on screen — the manager's verdict, applied. */
  get drawn(): boolean {
    return this.shown;
  }

  /**
   * The row itself, which is on the page and in no child's pane: for whoever
   * says what may press it (`game/views/paneMouse.ts`, for a child who does
   * not hold the mouse).
   */
  get element(): HTMLElement {
    return this.root;
  }

  dispose(): void {
    this.menuWatch?.disconnect();
    this.root.remove();
  }

  // -------------------------------------------------------------- internals

  private apply(): void {
    const visible = this.wanted && this.granted;
    if (this.shown === visible) return;
    this.shown = visible;
    this.root.dataset.show = visible ? 'true' : 'false';
  }

  private press(at: number): void {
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
      button.dataset.taken = action.taken ? 'true' : 'false';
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
        `<span class="action-chip-words"><span>${escapeHtml(action.label)}</span>${(action.wideAs ?? []).map((words) => `<span aria-hidden="true" data-unseen="true">${escapeHtml(words)}</span>`).join('')}</span>` +
        (key === ACTION_KEYS[0]
          ? useKeyHtml()
          : key
            ? chipKeyHtml(key, key === ACTION_KEYS[1] ? SECOND_PAD_BUTTON_LABEL : null)
            : '');
    });

    // Measured here rather than in `place`, which runs every frame: these are
    // layout reads, and the row only changes size when its words or the screen do.
    this.measureRow();
  }

  private measureRow(): void {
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
    // A mouse names no key (Jim, 1 Jan 2027), and nor does a chip that only says another child has it.
    if (action.taken || this.hint?.() === 'none') return '';
    if (!this.selection.inReach) return '';
    if (action.second) return ACTION_KEYS[1];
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
    // Everything below is in her own picture's pixels, from its own top-left
    // corner: the whole container's with one player, her half with two.
    const { bounds } = this;
    const width = bounds?.width ?? this.root.parentElement?.clientWidth ?? window.innerWidth;
    const height = bounds?.height ?? this.root.parentElement?.clientHeight ?? window.innerHeight;
    const left = bounds?.x ?? 0;
    const top = bounds?.y ?? 0;
    const { corner, menuAt, part } = this;
    if (menuAt) {
      // As far in as they reach from the sides of her picture that meet in that corner.
      const { menuBox } = this;
      const any = menuBox.right > 0;
      corner.right = any ? (menuAt.right ? left + width - menuBox.left : menuBox.right - left) + menuBox.gap : 0;
      corner.bottom = any ? (menuAt.down ? top + height - menuBox.top : menuBox.bottom - top) + menuBox.gap : 0;
    } else {
      corner.right = Math.max(0, this.menuCorner.right - left);
      corner.bottom = Math.max(0, this.menuCorner.bottom - top);
    }
    corner.fromRight = menuAt?.right ?? false;
    corner.fromFoot = menuAt?.down ?? false;
    const halfRow = (this.rowWidth || 120) / 2;
    const rowHeight = this.rowHeight || 44;

    let x: number;
    let y: number;
    // At home at the foot: the middle of her picture's, or of her own side of one she shares.
    const home = part ? part.home : bounds ? null : this.home;
    const homeX = home ? home.x + home.width / 2 : width / 2;
    const homeY = (home ? home.y + home.height : height) - EDGE_MARGIN;

    if (this.riding()) {
      // Riding, so she is *inside* the thing the chip is for: from the train's
      // first-person seat the platform she is standing at projects to a couple
      // of pixels off the left of the screen, and "over the item" has stopped
      // meaning anything useful. Home is the bottom middle — clear of the Menu
      // button in the opposite corner, and where a thumb already is.
      x = home ? homeX : width * this.rideHome;
      y = homeY;
    } else {
      const lift = zone.chipLift ?? Math.min(MAX_LIFT, Math.max(MIN_LIFT, 1.1 + zone.pickRadius * 0.3));
      this.projected.set(zone.x, zone.chipY ?? zone.y + lift, zone.z).project(this.activeCamera());
      x = (this.projected.x * 0.5 + 0.5) * width;
      y = (1 - (this.projected.y * 0.5 + 0.5)) * height;

      // Off screen altogether — the camera has swung round it — goes home too,
      // rather than being dragged to whichever corner is nearest.
      if (this.projected.z > 1 || x < 0 || y < 0 || x > width || y > height) {
        x = homeX;
        y = homeY;
      }
    }

    // Everything that *is* on screen is merely nudged clear of the edges.
    // `translate(-50%, -100%)` means the row hangs up and to the left of this
    // point, so the margins are asymmetric: half a row to either side, a whole
    // row above, nothing below.
    x = clamp(x, halfRow + EDGE_MARGIN, width - halfRow - EDGE_MARGIN);
    y = clamp(y, rowHeight + EDGE_MARGIN, height - EDGE_MARGIN);
    this.spot.x = x;
    this.spot.y = y;
    keepOutOfCorner(this.spot, this.corner, halfRow, rowHeight, width, height);
    if (part) keepToPart(this.spot, part, halfRow, rowHeight, width, height);
    x = this.spot.x;
    y = this.spot.y;

    // And never over her — the PLAYER RULE, last, so it holds wherever the
    // lines above put the row: over the item, at home, or pushed off an edge.
    if (this.measureHer(width, height)) {
      this.side = keepClearOfHer(this.spot, this.her, halfRow, rowHeight, width, height, this.side, this.corner);
      if (!this.footIsTheirs || this.spot.y === y) {
        if (this.footIsTheirs && this.pictureStill) this.holdStill(x, halfRow, rowHeight, width);
        x = this.spot.x;
        y = this.spot.y;
      }
      // Whichever side of her it went to, it is still on her side of the line.
      if (part && this.side) {
        this.spot.x = x;
        this.spot.y = y;
        keepToPart(this.spot, part, halfRow, rowHeight, width, height);
        x = this.spot.x;
        y = this.spot.y;
      }
    } else {
      this.side = null;
    }
    if (!this.footIsTheirs || !this.pictureStill) this.heldX = NaN;

    // One picture of two children: clear of the other child and of her row as well.
    if (this.neighbours) {
      this.spot.x = x;
      this.spot.y = y;
      this.keepClearOfThem(this.neighbours, halfRow, rowHeight, width, height);
      x = this.spot.x;
      y = this.spot.y;
    }

    // Last, clear of the hop button: on the balloon that is the parachute, and a finger meant for a chip must not find it.
    if (this.hopTakes > 0) x = Math.max(halfRow + EDGE_MARGIN, Math.min(x, width - this.hopTakes - HOP_GAP - halfRow));

    // And in one picture of two children, clear of the other child's row: over it, or under it where there is no room over.
    const others = bounds ? null : (this.beside?.standing ?? null);
    if (others) {
      const mine = this.laidOut;
      mine.left = x - halfRow;
      mine.right = x + halfRow;
      mine.top = y - rowHeight;
      mine.bottom = y;
      if (rectsTouch(mine, others, BESIDE_GAP)) {
        const over = others.top - BESIDE_GAP;
        y = over - rowHeight >= EDGE_MARGIN ? over : Math.min(height - EDGE_MARGIN, others.bottom + BESIDE_GAP + rowHeight);
      }
    }

    this.root.style.transform = `translate(-50%, -100%) translate(${(left + x).toFixed(1)}px, ${(top + y).toFixed(1)}px)`;
    // The rectangle the row occupies — the `translate(-50%, -100%)` above,
    // spelled out — which is what the label manager judges overlap by: in her
    // own picture's pixels, as every other label of that picture is measured.
    this.laidOut.left = x - halfRow;
    this.laidOut.right = x + halfRow;
    this.laidOut.top = y - rowHeight;
    this.laidOut.bottom = y;
    return true;
  }

  /**
   * **In one picture of two children, a row covers neither child nor the other
   * child's row.** {@link spot} is already clear of its own child; where it
   * lies over any of them it goes to the nearest place beside one of them that
   * is clear of them all (or covers the least), staying where it went last
   * frame by {@link SIDE_STICKINESS_PX}.
   */
  private keepClearOfThem(neighbours: ChipNeighbours, halfRow: number, rowHeight: number, width: number, height: number): void {
    const { them, spot } = this;
    let count = 0;
    const take = (): ScreenRect => (them[count++] ??= { left: 0, top: 0, right: 0, bottom: 0 });
    const grow = (rect: ScreenRect, by: number): void => {
      rect.left -= by;
      rect.top -= by;
      rect.right += by;
      rect.bottom += by;
    };
    if (this.measureBody(this.player, take(), width, height)) grow(them[count - 1]!, PLAYER_CLEARANCE_PX);
    else count -= 1;
    for (const other of neighbours.players) {
      if (this.measureBody(other, take(), width, height)) grow(them[count - 1]!, PLAYER_CLEARANCE_PX);
      else count -= 1;
    }
    for (const row of neighbours.rows) {
      if (row === this || !row.wanted) continue;
      const rect = take();
      rect.left = row.laidOut.left;
      rect.top = row.laidOut.top;
      rect.right = row.laidOut.right;
      rect.bottom = row.laidOut.bottom;
      grow(rect, ROW_GAP);
    }
    const covered = (x: number, y: number): number => {
      let area = 0;
      for (let i = 0; i < count; i += 1) area += overlapArea(x, y, them[i]!, halfRow, rowHeight, 0);
      return area;
    };
    if (covered(spot.x, spot.y) === 0) {
      this.themSide = -1;
      return;
    }
    let best = -1;
    let bestX = spot.x;
    let bestY = spot.y;
    let bestCost = Infinity;
    for (let i = 0; i < count; i += 1) {
      const rect = them[i]!;
      for (let side = 0; side < 4; side += 1) {
        let x = spot.x;
        let y = spot.y;
        // above, below, left, right: a pixel past, so rounding cannot leave it just touching.
        if (side === 0) y = rect.top - 1;
        else if (side === 1) y = rect.bottom + 1 + rowHeight;
        else if (side === 2) x = rect.left - 1 - halfRow;
        else x = rect.right + 1 + halfRow;
        at.x = clamp(x, halfRow + EDGE_MARGIN, width - halfRow - EDGE_MARGIN);
        at.y = clamp(y, rowHeight + EDGE_MARGIN, height - EDGE_MARGIN);
        keepOutOfCorner(at, this.corner, halfRow, rowHeight, width, height);
        const key = i * 4 + side;
        const moved = Math.hypot(at.x - spot.x, at.y - spot.y); // flat-ok: screen pixels, not the world
        const cost = covered(at.x, at.y) * 1e6 + moved - (key === this.themSide ? SIDE_STICKINESS_PX : 0);
        if (cost < bestCost) {
          bestCost = cost;
          best = key;
          bestX = at.x;
          bestY = at.y;
        }
      }
    }
    this.themSide = best;
    spot.x = bestX;
    spot.y = bestY;
  }

  /** The row stays where it was while that is still clear of her; moved, it goes a little further than it must. `home`: where it would be without her. */
  private holdStill(home: number, halfRow: number, rowHeight: number, width: number): void {
    const { spot } = this;
    const still = Math.abs(this.heldWidth - this.rowWidth) < 1 && Math.abs(this.heldX - spot.x) < LEFT_BE && overlapArea(this.heldX, spot.y, this.her, halfRow, rowHeight, PLAYER_CLEARANCE_PX) === 0;
    if (!still) this.heldX = spot.x === home ? home : clamp(spot.x + Math.sign(spot.x - home) * SWAY, halfRow + EDGE_MARGIN, width - halfRow - EDGE_MARGIN);
    this.heldWidth = this.rowWidth;
    spot.x = this.heldX;
  }

  /** The menu's corner of the screen, its buttons and one of their own gaps beyond them. Nothing while it is hidden. */
  private measureMenu(menu: HTMLElement, container: HTMLElement): void {
    this.menuCorner.right = 0;
    this.menuCorner.bottom = 0;
    let first = Infinity;
    let top = Infinity;
    const from = container.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(menu).columnGap) || 0;
    // Each button rather than the row, which is as wide as the screen.
    for (const button of menu.children) {
      const box = button.getBoundingClientRect();
      if (box.width === 0) continue;
      first = Math.min(first, box.left - from.left);
      top = Math.min(top, box.top - from.top);
      this.menuCorner.right = Math.max(this.menuCorner.right, box.right - from.left + gap);
      this.menuCorner.bottom = Math.max(this.menuCorner.bottom, box.bottom - from.top + gap);
    }
    const { menuBox } = this;
    const any = first < Infinity;
    menuBox.gap = gap;
    menuBox.left = any ? first : 0;
    menuBox.top = any ? top : 0;
    menuBox.right = any ? this.menuCorner.right - gap : 0;
    menuBox.bottom = any ? this.menuCorner.bottom - gap : 0;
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
    return this.measureBody(this.player, this.her, width, height);
  }

  /** The same for any child in the picture, into `her`. */
  private measureBody(player: ChipAvoids, her: ScreenRect, width: number, height: number): boolean {
    const group = player.group;
    if (!group.visible) return false;
    group.updateWorldMatrix(true, false);
    const camera = this.activeCamera();
    const radius = PLAYER_RADIUS;
    const top = player.topHeight;
    her.left = Infinity;
    her.top = Infinity;
    her.right = -Infinity;
    her.bottom = -Infinity;
    for (let i = 0; i < 8; i += 1) {
      this.boxCorner
        .set(i & 1 ? radius : -radius, i & 2 ? top : 0, i & 4 ? radius : -radius)
        .applyMatrix4(group.matrixWorld)
        .project(camera);
      if (!(this.boxCorner.z >= -1 && this.boxCorner.z <= 1)) return false;
      const px = (this.boxCorner.x * 0.5 + 0.5) * width;
      const py = (1 - (this.boxCorner.y * 0.5 + 0.5)) * height;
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
  corner: Readonly<Corner> = NO_CORNER,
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
    at.x = x;
    at.y = y;
    keepOutOfCorner(at, corner, halfRow, rowHeight, width, height);
    x = at.x;
    y = at.y;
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
