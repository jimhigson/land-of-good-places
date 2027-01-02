import { Vector3, type Camera, type Object3D, type Sprite } from 'three';

/**
 * **The one owner of every text label drawn over the world.**
 *
 * Jim, 6 October 2026: *"each item needs to have at most one text label — the
 * call to action is sometimes still shown while the action is happening, and
 * covers up any labels that the action wants to show. We need to design a
 * system where text labels are managed and guaranteed non-overlapping, and also
 * have a precedence number so that two that would have been overlapping, the
 * higher precedence is shown only. For two of equal precedence, either can be
 * shown so long as the choice is stable."*
 *
 * The full design, the inventory of labels and the reasons for the order are
 * in `docs/design/LABELS.md`. In one paragraph: every label — the action chips,
 * the name pills, the speech bubbles, the reptile house's "peep!" — says
 * whether it *wants* to be drawn and where it would be, and this decides, once
 * a frame, which of them actually are. A label never sets its own visibility
 * any more; it is drawn exactly when it wants to be **and** this granted it.
 * So a label nobody registered is never drawn, which makes forgetting loud.
 *
 * The rules, in the order they are applied:
 *
 * 1. **At most one label per item.** Labels name the thing they belong to
 *    (`item`); of an item's wanted labels only the highest-precedence one is a
 *    candidate. That is what puts a call to action away while its action is
 *    talking: the reptile's "peep!" (`actionFeedback`) and the "Say hi!" chip
 *    (`callToAction`) are both `reptile:skink`, and only one survives.
 *    A candidate crowded out by rule 2 is **not** replaced by the item's next
 *    label — the item is saying something more important, and a lesser label
 *    popping up in its place would be the very flicker rule 3 exists to stop.
 * 2. **No two drawn labels overlap.** Candidates are tried in precedence
 *    order against the ones already accepted, by their real laid-out screen
 *    rectangles, with {@link LABEL_MARGIN_PX} of clear air required between.
 * 3. **Ties are stable, and losing sticks.** Equal precedence goes to the one
 *    already on screen, then to the one that has been on longest, then by id.
 *    A label that loses an overlap is held off for {@link LABEL_HOLD_SECONDS}
 *    after its last loss, so two labels brushing past each other do not
 *    strobe.
 */

/**
 * **The precedence table — the one place a label's importance is decided.**
 *
 * Higher wins. The order, and why (see `docs/design/LABELS.md` for the long
 * form):
 *
 * - `actionFeedback` — what an action she just started is saying: an
 *   exhibit's "peep!", the receptionist's check-in script. She caused it and
 *   is waiting for it; it is short-lived by construction (every producer runs
 *   it on a timer of a few seconds); and it is the reason this file exists.
 * - `callToAction` — the action chip over what she has selected. Beats
 *   everything that is not the answer to her own press, so the thing she is
 *   standing at is never lost to somebody's chatter or a name.
 * - `speech` — somebody else talking: a park child's chat, an animal's hello
 *   arrival.
 * - `playerName` — her own name pill. Above the crowd's names, so in a busy
 *   plaza she can still find herself.
 * - `name` — everyone else's name pill. The most numerous and the least
 *   needed, so it yields to everything.
 */
export const LABEL_PRECEDENCE = {
  actionFeedback: 50,
  callToAction: 40,
  speech: 30,
  playerName: 20,
  name: 10,
} as const;

export type LabelKind = keyof typeof LABEL_PRECEDENCE;

/** Clear air required between two drawn labels, in CSS pixels. */
export const LABEL_MARGIN_PX = 4;

/**
 * **The room a label needs to come up**, over and above {@link LABEL_MARGIN_PX},
 * in CSS pixels. A label that is up stays up until it touches another at the
 * margin; one that is down comes up only with this much more room, so that it
 * does not pop up into a gap it is about to close. Name pills over a walking
 * crowd drift about a pixel a frame, and rule 3's hold is 21 frames at 60 Hz:
 * a pill that came up 3 px clear of the one it was walking towards went down
 * again 11 frames later (22 Oct 2026, `check:labels` D, the castle shops), a
 * flicker to a child watching. Rule 3's hysteresis, applied on the way up.
 */
export const LABEL_ENTRY_CUSHION_PX = 24;

/**
 * How long a label that lost an overlap stays down after the overlap last
 * held, in seconds. Long enough that two pills drifting past each other do not
 * strobe; short enough that a name comes back promptly once there is room.
 */
export const LABEL_HOLD_SECONDS = 0.35;

/** A laid-out rectangle on screen, CSS pixels from the viewport's top left. */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What the frame is drawn with: the camera and the viewport in CSS pixels. */
export interface LabelView {
  readonly camera: Camera;
  readonly width: number;
  readonly height: number;
  /**
   * Which of the screen's pictures this is, where there is more than one
   * (`game/views/`): 0, player one's, when absent. Each picture has its own
   * verdicts and its own memory of who was up ({@link LabelManager.resolve}).
   */
  readonly slot?: number;
}

/** Who a label is: its own id, the item it belongs to, and its kind. */
export interface LabelIdentity {
  /** Unique among a manager's labels; the last word on a tie. */
  readonly id: string;
  /** The thing it is a label *for* — an interact zone's id where there is one. */
  item: string;
  readonly kind: LabelKind;
  /**
   * Whose it is, where each child playing has one of her own for the same
   * item (her action chips: `game/hud/PlayerHalves.ts` and
   * `ActionChips.share` say). Two labels of one item and one kind that are
   * two children's both stand, in one picture of them both, and are kept
   * apart by the plain margin: each child needs her own chip over the snow
   * they both stand on, at the lift they both call. Never set with one player.
   *
   * **On somebody's words** (`speech`, `actionFeedback`): the child they are the answer
   * to. They put away that child's own chip for the thing, as ever, and not
   * the other child's: hers stays up, clear of the words
   * ({@link LabelManager.answerOver}), because she has not been answered yet.
   */
  owner?: number;
}

/** Everything the manager asks of a label. */
export interface ManagedLabel {
  readonly identity: LabelIdentity;
  /**
   * Whether the label wants to be drawn this frame and, if so, where: the
   * laid-out rectangle is written into `out`. `false` means "not this frame",
   * for any reason of the label's own (no text, too far, nobody selected).
   */
  measure(view: LabelView, out: ScreenRect): boolean;
  /** The verdict for this frame. Drawn exactly when it wanted to be and this is true. */
  grant(shown: boolean): void;
}

/**
 * Why a label is or is not drawn this frame.
 *
 * - `shown` — drawn.
 * - `unwanted` — the label did not ask to be (or is entirely off screen).
 * - `item` — another label of the same item outranks it (rule 1).
 * - `overlap` — it would cover a label that outranks it (rule 2).
 * - `hold` — it lost an overlap less than {@link LABEL_HOLD_SECONDS} ago (rule 3).
 */
export type LabelVerdict = 'shown' | 'unwanted' | 'item' | 'overlap' | 'hold';

/** One label as this frame left it — read by `check:labels`. */
export interface LabelState {
  readonly label: ManagedLabel;
  readonly rect: Readonly<ScreenRect>;
  readonly wanted: boolean;
  readonly verdict: LabelVerdict;
}

interface Entry extends LabelState {
  readonly label: ManagedLabel;
  readonly rect: ScreenRect;
  wanted: boolean;
  verdict: LabelVerdict;
  /** Registration order — the tie-break below the id, so nothing is ever left to sort order. */
  readonly seq: number;
  wasShown: boolean;
  shownSince: number;
  heldUntil: number;
  /** The one picture this label is for ({@link LabelManager.only}), or every picture when absent. */
  only?: number;
  /** The picture in which it goes before its equals ({@link LabelManager.favour}), when there is one. */
  favoured?: number;
}

export class LabelManager {
  /** Every label as the first picture has it: the only picture, with one player. */
  private readonly entries: Entry[] = [];
  /**
   * The same labels as each further picture has them, in the same order as
   * {@link entries}: `others[0]` is the second picture's. Empty with one
   * picture, and made the first time a further one is resolved.
   */
  private readonly others: Entry[][] = [];
  private readonly byLabel = new Map<ManagedLabel, Entry>();
  private readonly accepted: Entry[] = [];
  private readonly contenders: Entry[] = [];
  private readonly itemBest = new Map<string, Entry>();
  /** Which child the words over each item are the answer to, this frame, in the picture being resolved (`LabelIdentity.owner`). Empty with one player. */
  private readonly answered = new Map<string, number>();
  /** No label is drawn at all while this is set: a scene is on (the fireworks). */
  quiet = false;
  /**
   * {@link quiet}, for one picture of several (`view.slot`): a child's own
   * selfie in her own half puts the labels away there and not in the other
   * child's. Whoever sets an entry puts it back (`game/menus/PlayerMenus.ts`).
   */
  readonly hushed: boolean[] = [];
  /** The only label drawn while this is set: what she asks a pet (`world/petInvite/`). */
  solo: ManagedLabel | null = null;
  private clock = 0;
  private nextSeq = 0;
  /** The picture being resolved ({@link resolve}). */
  private slot = 0;

  /** Registers a label. Until it is, it is never drawn. Returns it, for chaining. */
  add<T extends ManagedLabel>(label: T): T {
    if (this.byLabel.has(label)) return label;
    const entry: Entry = {
      label,
      rect: { left: 0, top: 0, right: 0, bottom: 0 },
      wanted: false,
      verdict: 'unwanted',
      seq: this.nextSeq++,
      wasShown: false,
      shownSince: 0,
      heldUntil: -Infinity,
    };
    this.entries.push(entry);
    this.byLabel.set(label, entry);
    for (const list of this.others) list.push(fresh(label, entry.seq));
    label.grant(false);
    return label;
  }

  remove(label: ManagedLabel): void {
    const entry = this.byLabel.get(label);
    if (!entry) return;
    this.byLabel.delete(label);
    const at = this.entries.indexOf(entry);
    this.entries.splice(at, 1);
    for (const list of this.others) list.splice(at, 1);
    label.grant(false);
  }

  /**
   * `label` is for picture `slot` alone: in every other it is not wanted.
   * For a label that is one player's and is laid out on the page, not in the
   * park (her action chips): another child's picture must neither draw it
   * nor make room for it.
   */
  only(label: ManagedLabel, slot: number): void {
    const entry = this.byLabel.get(label);
    if (!entry || entry.only === slot) return;
    const at = this.entries.indexOf(entry);
    entry.only = slot;
    for (const list of this.others) list[at]!.only = slot;
  }

  /**
   * In picture `slot`, `label` goes before every label of its own precedence,
   * whoever was up first: a child's own name in her own half, over the other
   * child's when one stands behind the other.
   */
  favour(label: ManagedLabel, slot: number): void {
    const entry = this.byLabel.get(label);
    if (!entry) return;
    const at = this.entries.indexOf(entry);
    entry.favoured = slot;
    for (const list of this.others) list[at]!.favoured = slot;
  }

  /** Every registered label as the last {@link resolve} left it, in the first picture. */
  get states(): readonly LabelState[] {
    return this.entries;
  }

  /** The same for picture `slot`: empty until that picture has been resolved once. */
  statesOf(slot: number): readonly LabelState[] {
    return slot === 0 ? this.entries : (this.others[slot - 1] ?? []);
  }

  /** This frame's verdict for one label in picture `slot`, or `undefined` if it is not registered here. */
  verdictOf(label: ManagedLabel, slot = 0): LabelVerdict | undefined {
    const entry = this.byLabel.get(label);
    if (!entry || slot === 0) return entry?.verdict;
    return this.others[slot - 1]?.[this.entries.indexOf(entry)]?.verdict;
  }

  /**
   * **Tells every label picture `slot`'s verdict**, just before that picture
   * is drawn: with more than one picture on the screen a label is up in one
   * and down in the other, and the one scene is drawn for each in turn
   * (`game/views/viewScope.ts`). {@link resolve} has already told them the
   * first picture's, so a frame with one picture never asks this.
   */
  apply(slot: number): void {
    const entries = this.list(slot);
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]!;
      // One picture's alone (a child's own chips): the other pictures have no say in it, so what its own
      // said stands once the last has been drawn.
      if (entry.only !== undefined && entry.only !== slot) continue;
      entry.label.grant(entry.verdict === 'shown');
    }
  }

  /** The labels as picture `slot` has them, made and kept in step with {@link entries} from the first asking on. */
  private list(slot: number): Entry[] {
    if (slot === 0) return this.entries;
    for (let made = this.others.length; made < slot; made += 1) this.others.push(this.entries.map((entry) => fresh(entry.label, entry.seq, entry.only, entry.favoured)));
    return this.others[slot - 1]!;
  }

  /**
   * Decides, for this frame, which labels are drawn. Call once a frame, after
   * every label has been updated and before the frame is rendered.
   *
   * `dt` is wall-clock seconds, not game time: a paused park still has to let
   * a held label come back.
   *
   * **With more than one picture on the screen, once for each** (`view.slot`),
   * the first picture's first. Each picture keeps its own verdicts and its own
   * memory of who was up and who is held off, so a name crowded out in one
   * half is not put away in the other. The clock is the frame's: it moves on
   * with the first picture only. The labels are told the first picture's
   * verdict here, as ever; {@link apply} tells them another's.
   */
  resolve(view: LabelView, dt: number): void {
    const slot = view.slot ?? 0;
    this.slot = slot;
    if (slot === 0) this.clock += Math.max(0, dt);
    view.camera.updateMatrixWorld();
    const entries = this.list(slot);

    // 1 — who wants to be drawn, and where.
    for (const entry of entries) {
      entry.wanted =
        !this.quiet &&
        this.hushed[slot] !== true &&
        (entry.only === undefined || entry.only === slot) &&
        (this.solo === null || this.solo === entry.label) &&
        entry.label.measure(view, entry.rect) &&
        onScreen(entry.rect, view);
      entry.verdict = 'unwanted';
    }

    // 2 — one candidate per item.
    this.itemBest.clear();
    this.answered.clear();
    for (const entry of entries) {
      if (!entry.wanted) continue;
      const item = this.itemOf(entry);
      const best = this.itemBest.get(item);
      if (!best || this.precedes(entry, best)) this.itemBest.set(item, entry);
      const { kind, owner } = entry.label.identity;
      if (owner !== undefined && isAnswer(kind)) this.answered.set(item, owner);
    }
    this.contenders.length = 0;
    for (const entry of entries) {
      if (!entry.wanted) continue;
      const best = this.itemBest.get(this.itemOf(entry))!;
      // Her own answer is up: her chip for the thing is put away, under whichever name it goes by.
      if (this.answered.size > 0 && this.answeredHer(entry)) entry.verdict = 'item';
      // The other child's own label for the same thing is not a second label of hers: both stand.
      else if (best === entry || this.eachHerOwn(entry, best) || anothersAnswer(best, entry)) this.contenders.push(entry);
      else entry.verdict = 'item';
    }

    // 3 — the contenders, most important first, against everything accepted.
    this.contenders.sort((a, b) => (this.precedes(a, b) ? -1 : this.precedes(b, a) ? 1 : 0));
    this.accepted.length = 0;
    for (const entry of this.contenders) {
      // Up, it keeps its place to the margin; down, it needs the room to stay.
      if (this.collides(entry, this.accepted, entry.wasShown ? LABEL_MARGIN_PX : LABEL_MARGIN_PX + LABEL_ENTRY_CUSHION_PX)) {
        entry.verdict = 'overlap';
        entry.heldUntil = this.clock + this.holdSeconds();
        continue;
      }
      if (!entry.wasShown && this.clock < entry.heldUntil) {
        entry.verdict = 'hold';
        continue;
      }
      entry.verdict = 'shown';
      this.accepted.push(entry);
    }

    // 4 — tell them. (Another picture's verdict is told as it is drawn: `apply`.)
    for (const entry of entries) {
      const shown = entry.verdict === 'shown';
      if (shown && !entry.wasShown) entry.shownSince = this.clock;
      entry.wasShown = shown;
      // The first picture's verdict, told here as ever; one that is another picture's alone is told by its own.
      if (entry.only === undefined ? slot === 0 : entry.only === slot) entry.label.grant(shown);
    }
  }

  // The three rules' own small questions, one method each, so `check:labels`
  // can break exactly one of them and watch its own assertion go red.

  /** Rule 1's key: which item a label speaks for. */
  private itemOf(entry: Entry): string {
    return entry.label.identity.item;
  }

  /** Whether words that are the answer to this label's own child are up for its item (`LabelIdentity.owner`; a second child's chip for a thing both are at is `<item>#hers`). */
  private answeredHer(entry: Entry): boolean {
    const { kind, owner, item } = entry.label.identity;
    if (owner === undefined || isAnswer(kind)) return false;
    return this.answered.get(item.endsWith(HERS) ? item.slice(0, -HERS.length) : item) === owner;
  }

  /**
   * **Where the words another child is being answered with are, over the
   * thing `label` is for**, in picture `slot`'s pixels, or null: `label`
   * (a child's chips) is laid clear of them, since they do not put it away
   * (`LabelIdentity.owner`). As the last frame left them.
   */
  answerOver(label: ManagedLabel, slot = this.slot): Readonly<ScreenRect> | null {
    const { owner, item } = label.identity;
    if (owner === undefined) return null;
    const thing = item.endsWith(HERS) ? item.slice(0, -HERS.length) : item;
    const entries = this.list(slot);
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]!;
      const its = entry.label.identity;
      if (its.owner !== undefined && its.owner !== owner && its.item === thing && isAnswer(its.kind) && entry.wasShown) return entry.rect;
    }
    return null;
  }

  /** Rule 1's one exception: the same kind of label for the same item, one each for two children (`LabelIdentity.owner`). */
  private eachHerOwn(a: Entry, b: Entry): boolean {
    const mine = a.label.identity.owner;
    const hers = b.label.identity.owner;
    return mine !== undefined && hers !== undefined && mine !== hers && this.rank(a) === this.rank(b);
  }

  /** Rule 2's order: the label's place in {@link LABEL_PRECEDENCE}. */
  private rank(entry: Entry): number {
    return LABEL_PRECEDENCE[entry.label.identity.kind];
  }

  /** Rule 3's hysteresis. */
  private holdSeconds(): number {
    return LABEL_HOLD_SECONDS;
  }

  /** True if `a` goes before `b`: precedence, then the incumbent, then the elder, then the id. */
  private precedes(a: Entry, b: Entry): boolean {
    const pa = this.rank(a);
    const pb = this.rank(b);
    if (pa !== pb) return pa > pb;
    // One of two equals is this picture's own (`favour`): never set with one picture.
    if (a.favoured !== b.favoured && (a.favoured === this.slot || b.favoured === this.slot)) return a.favoured === this.slot;
    if (a.wasShown !== b.wasShown) return a.wasShown;
    if (a.wasShown && a.shownSince !== b.shownSince) return a.shownSince < b.shownSince;
    const ia = a.label.identity.id;
    const ib = b.label.identity.id;
    if (ia !== ib) return ia < ib;
    return a.seq < b.seq;
  }

  private collides(entry: Entry, accepted: readonly Entry[], margin: number): boolean {
    for (const other of accepted) {
      // Two players' own names are never a crowd drifting past: side by side they are both up, with the plain margin between.
      // Nor are two children's own chips for one thing: each row is put clear of the other, and stays.
      const between = (entry.label.identity.kind === 'playerName' && other.label.identity.kind === 'playerName') || othersOwn(entry, other) ? LABEL_MARGIN_PX : margin;
      if (rectsTouch(entry.rect, other.rect, between)) return true;
    }
    return false;
  }
}

/** Words said back to a child who pressed something. */
function isAnswer(kind: LabelKind): boolean {
  return kind === 'speech' || kind === 'actionFeedback';
}

/** How a second child's chips name a thing player one's are up for as well (`ActionChips.update`). */
const HERS = '#hers';

/** `best` is the answer another child was given, and `entry` is this child's own: it is not put away by it. Never so with one player. */
function anothersAnswer(best: Entry, entry: Entry): boolean {
  const answer = best.label.identity;
  const mine = entry.label.identity.owner;
  return isAnswer(answer.kind) && answer.owner !== undefined && mine !== undefined && answer.owner !== mine;
}

/** Two labels that are each a different child's own ({@link LabelIdentity.owner}). Never so with one player. */
function othersOwn(a: Entry, b: Entry): boolean {
  const pa = a.label.identity.owner;
  const pb = b.label.identity.owner;
  return pa !== undefined && pb !== undefined && pa !== pb;
}

/** A label as one more picture has it: nothing shown yet, nothing held. */
function fresh(label: ManagedLabel, seq: number, only?: number, favoured?: number): Entry {
  const entry: Entry = { label, rect: { left: 0, top: 0, right: 0, bottom: 0 }, wanted: false, verdict: 'unwanted', seq, wasShown: false, shownSince: 0, heldUntil: -Infinity };
  if (only !== undefined) entry.only = only;
  if (favoured !== undefined) entry.favoured = favoured;
  return entry;
}

/** True when `a` and `b` come within `margin` pixels of each other. */
export function rectsTouch(a: ScreenRect, b: ScreenRect, margin: number): boolean {
  return (
    a.left < b.right + margin &&
    b.left < a.right + margin &&
    a.top < b.bottom + margin &&
    b.top < a.bottom + margin
  );
}

function onScreen(rect: ScreenRect, view: LabelView): boolean {
  return (
    rect.right > rect.left &&
    rect.bottom > rect.top &&
    rect.right > 0 &&
    rect.left < view.width &&
    rect.bottom > 0 &&
    rect.top < view.height
  );
}

/**
 * The part of a label sprite's texture that is actually painted, as fractions
 * of the canvas from its top left — a name pill is a 512-wide canvas with a
 * pill in the middle of it, and two short names side by side must not be
 * judged by their transparent margins.
 */
export interface ContentBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const CORNER = new Vector3();
const CENTRE = new Vector3();
const RIGHT = new Vector3();
const UP = new Vector3();

/**
 * The laid-out rectangle of a camera-facing sprite label, in CSS pixels.
 * Returns `false` if it is not in the scene's drawn set at all (a hidden
 * ancestor) or any corner is behind the camera.
 *
 * Works for the park's orthographic rig and a ride's perspective camera alike:
 * the four painted corners are placed along the camera's own right and up axes,
 * which is exactly how three.js draws a sprite, and projected.
 */
export function measureSprite(sprite: Sprite, box: ContentBox, view: LabelView, out: ScreenRect): boolean {
  if (!ancestorsVisible(sprite)) return false;
  sprite.updateWorldMatrix(true, false);
  const e = sprite.matrixWorld.elements;
  const scaleX = Math.hypot(e[0] ?? 0, e[1] ?? 0, e[2] ?? 0);
  const scaleY = Math.hypot(e[4] ?? 0, e[5] ?? 0, e[6] ?? 0);
  CENTRE.setFromMatrixPosition(sprite.matrixWorld);
  const c = view.camera.matrixWorld.elements;
  RIGHT.set(c[0] ?? 1, c[1] ?? 0, c[2] ?? 0).normalize();
  UP.set(c[4] ?? 0, c[5] ?? 1, c[6] ?? 0).normalize();

  out.left = Infinity;
  out.top = Infinity;
  out.right = -Infinity;
  out.bottom = -Infinity;
  for (const fx of [box.x0, box.x1]) {
    for (const fy of [box.y0, box.y1]) {
      CORNER.copy(CENTRE)
        .addScaledVector(RIGHT, (fx - sprite.center.x) * scaleX)
        .addScaledVector(UP, (1 - fy - sprite.center.y) * scaleY)
        .project(view.camera);
      if (!(CORNER.z >= -1 && CORNER.z <= 1)) return false;
      const px = (CORNER.x * 0.5 + 0.5) * view.width;
      const py = (1 - (CORNER.y * 0.5 + 0.5)) * view.height;
      out.left = Math.min(out.left, px);
      out.right = Math.max(out.right, px);
      out.top = Math.min(out.top, py);
      out.bottom = Math.max(out.bottom, py);
    }
  }
  return true;
}

/** Is everything above `object` drawn? Its own flag is the manager's to set. */
function ancestorsVisible(object: Object3D): boolean {
  for (let node = object.parent; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
}

const FULL_BOX: ContentBox = { x0: 0, y0: 0, x1: 1, y1: 1 };

/**
 * Any camera-facing sprite that carries words, made into a managed label: the
 * owner says whether it {@link want}s to be drawn, the manager grants it.
 *
 * For the labels that are not a `NameLabel` or a `SpeechBubble` — the
 * dodgems' "TWEET!?" and its giggles. Owning `sprite.visible` is the whole
 * point, so an owner must never write that flag itself once it has wrapped
 * the sprite in one of these.
 */
export class SpriteLabel implements ManagedLabel {
  readonly identity: LabelIdentity;
  readonly sprite: Sprite;
  readonly contentBox: ContentBox;
  private wanted = false;
  private granted = false;

  constructor(identity: LabelIdentity, sprite: Sprite, box: ContentBox = FULL_BOX) {
    this.identity = identity;
    this.sprite = sprite;
    this.contentBox = box;
    this.sprite.visible = false;
  }

  /** Whether it would like to be drawn — from this frame until told otherwise. */
  want(wanted: boolean): void {
    this.wanted = wanted;
    this.sprite.visible = wanted && this.granted;
  }

  get wants(): boolean {
    return this.wanted;
  }

  measure(view: LabelView, out: ScreenRect): boolean {
    if (!this.wanted) return false;
    return measureSprite(this.sprite, this.contentBox, view, out);
  }

  grant(shown: boolean): void {
    this.granted = shown;
    this.sprite.visible = this.wanted && shown;
  }
}
