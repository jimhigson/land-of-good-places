/**
 * **A row of choices that goes round and round, with hers in the middle** —
 * Jim, 21 Dec 2026, on her wardrobe's buttons: *"it also can't scroll sideways
 * when there are too many options - should be an infinite carousel with
 * currently chosen in the middle."*
 *
 * Wraps a row that already holds its buttons (the creator's `charcreate-styles`,
 * `charcreate-grid` or `charcreate-swatches`, each button keeping its own
 * click and its own `data-selected`) and turns it into a loop:
 *
 * - **The choice is the one in the middle.** At rest the selected button
 *   (`data-selected="true"`) is centred. Dragging or swiping the row (finger
 *   or mouse), a sideways wheel or trackpad, the arrow keys and a pad's stick
 *   or d-pad ({@link step}) all move it, and the button it settles on is
 *   pressed — so what she sees in the middle is what she has on. A tap on any
 *   button presses it and slides it into the middle.
 * - **Never twice on screen.** Jim, 21 Dec 2026, on a row reading "None,
 *   Sunglasses, Star, Heart, None, Sunglasses, Star, Heart, None…":
 *   *"infinite scroll doesn't mean repeat."* So:
 *   - **When every choice fits, it is a plain row**: each once, centred, hers
 *     highlighted where she is. Nothing slides; a swipe or an arrow steps
 *     the choice along, and past the last comes round to the first.
 *   - **When they do not fit, it goes round.** One copy of the row stands
 *     either side and the position is folded back into the owner's own copy on
 *     every move, so there is always more row both ways. A button and its copy
 *     are a whole loop apart, and the loop is never shorter than the row is
 *     wide plus its widest button (a gap is left at the seam where the
 *     choices alone are shorter), so the two are never on screen together —
 *     at rest, mid-swipe, anywhere. A copy is only a picture: it is hidden
 *     from screen readers and from Tab, and tapping one presses the button it
 *     is a copy of.
 * - **The buttons stay where their owner put them.** They move into a track
 *   inside the row, but keep every listener and every attribute their owner
 *   sets; the copies are rebuilt from them whenever one changes (a pick, a
 *   picture filling in, the colour wheel hiding the presets).
 *
 * **An arrow at each end says there is more** (Jim, 29 Dec 2026: *"add < and >
 * buttons to make it more obvious scrolling is possible"*), over the row's faded
 * edges. A press slides the row on by about what shows, and holding it keeps on;
 * it only looks, and what she wears stays as it is. A row that goes round has
 * more both ways always, so it has both; one that fits has neither. A swipe, the
 * keys and a pad do what they did, so the arrows never take the focus.
 *
 * A button marked `data-carousel-manual` (the colour wheel's "+") is centred
 * like any other, but settling on it does not press it: pressing it opens the
 * wheel, which is a decision, not a browse.
 *
 * Transforms only, and only while something moves: no frame loop at rest.
 */

import { iconEl } from '../core/icons';

/** How far a press must travel, CSS px, before it is a drag rather than a tap. */
const DRAG_THRESHOLD = 8;

/** How quickly the row glides to where it is going: the rate of an exponential approach, per second. */
const GLIDE_RATE = 14;

/** How far a flick carries on after the finger leaves, in seconds of its speed. */
const FLICK_SECONDS = 0.16;

/** How long a sideways wheel or trackpad must be still before the row settles, ms. */
const WHEEL_SETTLE_MS = 140;

/** An arrow held this long, ms, goes on, and again as often. */
const HOLD_MS = 450;

const COPY_CLASS = 'option-carousel-copy';
/** The gap at the loop's seam, where the choices alone are shorter than the row plus its widest button. */
const SEAM_CLASS = 'option-carousel-seam';

export class OptionCarousel {
  /** Round the row, and as wide as it can be: the arrows stand in it, past the row's ends. */
  private readonly frameBox = document.createElement('div');
  /** The row it was given, now the window the track slides behind. */
  readonly row: HTMLElement;
  private readonly track = document.createElement('div');
  /** The owner's buttons, in order. */
  private readonly originals: HTMLElement[];
  private readonly observer: MutationObserver;
  private readonly resizer: ResizeObserver;

  /** The track's x, px, that stands at the middle of the row. */
  private position = 0;
  /** Where {@link position} is gliding to, or `null` at rest. */
  private target: number | null = null;
  /** Press whatever is in the middle when the glide ends. */
  private pickWhenSettled = false;
  /** Width of one whole loop of the row, seam included, px; 0 when it does not loop. */
  private period = 0;
  /** Every choice fits: one plain row, nothing slides (see the header). */
  private fits = false;
  /** In a row that {@link fits}, the button the arrows are on, if not hers. */
  private cursor: HTMLElement | null = null;
  /** The track x where the owner's own buttons begin. */
  private blockStart = 0;
  private width = 0;
  private frame = 0;
  private lastTime = 0;
  private layoutQueued = false;
  private wheelTimer = 0;
  /** A press in progress: where it began, and whether it has become a drag. */
  private press: {
    readonly id: number;
    readonly startX: number;
    startPosition: number;
    dragging: boolean;
    lastX: number;
    lastTime: number;
    velocity: number;
  } | null = null;
  /** Swallow the click that ends a drag. */
  private swallowClick = false;
  private disposed = false;
  /** The choice she had when the row was last laid out. */
  private chosen: HTMLElement | null = null;
  /** An arrow has moved the row off her choice: it stays there until she chooses, or browses another way. */
  private looking = false;
  private holdTimer = 0;

  constructor(row: HTMLElement) {
    this.row = row;
    row.classList.add('option-carousel');
    this.track.className = 'option-carousel-track';
    this.originals = [...row.children].filter((child): child is HTMLElement => child instanceof HTMLElement);
    this.track.append(...this.originals);
    row.append(this.track);
    this.frameBox.className = 'option-carousel-frame';
    row.before(this.frameBox);
    this.frameBox.append(this.arrow(-1), row, this.arrow(1));

    // The owner's buttons, watched for anything a copy would show differently.
    this.observer = new MutationObserver(() => this.queueLayout());
    for (const original of this.originals) {
      this.observer.observe(original, { attributes: true, childList: true, subtree: true, characterData: true });
    }
    // Width: a tab's panel is hidden until its tab is opened, and a phone turns.
    this.resizer = new ResizeObserver(() => this.queueLayout());
    this.resizer.observe(row);
    this.resizer.observe(this.frameBox);

    row.addEventListener('pointerdown', this.onPointerDown);
    row.addEventListener('pointermove', this.onPointerMove);
    row.addEventListener('pointerup', this.onPointerUp);
    row.addEventListener('pointercancel', this.onPointerUp);
    row.addEventListener('click', this.onClick, true);
    row.addEventListener('wheel', this.onWheel, { passive: false });
    // Focus (Tab, or the owner's own `focus()`) must not scroll the window
    // behind the track: the track is the only thing that moves.
    row.addEventListener('scroll', () => {
      row.scrollLeft = 0;
    });
    this.queueLayout();
  }

  /**
   * One button along — `delta` of them, right for positive — and press it
   * when it gets to the middle. The arrow keys and a pad (`CharacterCreation.nav`).
   */
  step(delta: number): void {
    if (delta === 0) return;
    if (this.fits) {
      // Nothing slides: the next button along is pressed where it stands, and
      // past the last comes round to the first.
      const shown = this.originals.filter((original) => !original.hidden);
      if (shown.length < 2) return;
      const from = shown.indexOf(this.cursor ?? this.selectedItem(shown));
      const next = shown[(((from + delta) % shown.length) + shown.length) % shown.length]!;
      this.cursor = next;
      if (next.dataset.selected !== 'true' && next.dataset.carouselManual === undefined) next.click();
      return;
    }
    if (this.period <= 0) return;
    // Back into the middle copy first (it looks the same), so a run of steps
    // never walks off the end of the copies.
    this.fold();
    const items = this.shownItems();
    const from = this.nearestTo(this.target ?? this.position, items);
    const next = items[from + delta];
    if (from < 0 || !next) return;
    this.glideTo(centreOf(next), true);
  }

  /** The arrow at one end. */
  private arrow(way: 1 | -1): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'option-carousel-arrow';
    button.tabIndex = -1;
    button.setAttribute('aria-label', way < 0 ? 'Back' : 'More');
    button.append(iconEl(way < 0 ? 'before' : 'after'));
    let held = false;
    const stop = (): void => window.clearInterval(this.holdTimer);
    // Pressed with a mouse it would take the focus from her choice.
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      held = false;
      stop();
      this.holdTimer = window.setInterval(() => {
        held = true;
        this.look(way);
      }, HOLD_MS);
    });
    for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) button.addEventListener(end, stop);
    button.addEventListener('click', () => {
      if (!held) this.look(way);
      held = false;
    });
    return button;
  }

  /** Slides on by about what shows, keeping one button of it, and presses nothing. */
  private look(way: 1 | -1): void {
    if (this.period <= 0 || this.disposed) return;
    this.fold();
    const items = this.shownItems();
    const here = this.target ?? this.position;
    const from = this.nearestTo(here, items);
    if (from < 0) return;
    const page = this.width - items[from]!.offsetWidth;
    let to = this.nearestTo(here + way * page, items);
    // Never further than a page, never nowhere.
    if (Math.abs(centreOf(items[to]!) - here) > page) to -= way;
    if ((to - from) * way <= 0) to = from + way;
    const item = items[to];
    if (!item) return;
    this.glideTo(centreOf(item), false);
    this.looking = true;
  }

  /** The button in the middle — what a pad's step would press next to. */
  get centred(): HTMLElement | null {
    if (this.fits) {
      const shown = this.originals.filter((original) => !original.hidden);
      return shown.length > 0 ? (this.cursor ?? this.selectedItem(shown)) : null;
    }
    const items = this.shownItems();
    const index = this.nearestTo(this.target ?? this.position, items);
    const item = items[index];
    return item ? this.originalOf(item) : null;
  }

  /** Stops listening. The row keeps its buttons where they are. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.observer.disconnect();
    this.resizer.disconnect();
    cancelAnimationFrame(this.frame);
    window.clearTimeout(this.wheelTimer);
    window.clearInterval(this.holdTimer);
  }

  // ------------------------------------------------------------------ layout

  private queueLayout(): void {
    if (this.layoutQueued || this.disposed) return;
    this.layoutQueued = true;
    requestAnimationFrame(() => {
      this.layoutQueued = false;
      this.layout();
    });
  }

  /**
   * Rebuilds the copies from the owner's buttons and measures the loop. A
   * first sight of the row (its tab just opened) jumps to her choice; after
   * that, a change of choice from outside the row (the colour wheel) glides
   * to it.
   */
  private layout(): void {
    if (this.disposed) return;
    if (!this.row.isConnected) {
      this.dispose();
      return;
    }
    // All the room there is, before the arrows take theirs.
    const width = this.frameBox.clientWidth;
    const firstSight = this.width === 0 || this.period === 0;
    this.width = width;

    for (const extra of [...this.track.querySelectorAll(`:scope > .${COPY_CLASS}, :scope > .${SEAM_CLASS}`)]) {
      extra.remove();
    }
    const shown = this.originals.filter((original) => !original.hidden);
    if (width === 0 || shown.length === 0) {
      this.period = 0;
      this.fits = false;
      window.clearInterval(this.holdTimer);
      return;
    }
    this.frameBox.classList.remove('option-carousel-frame--round');

    // The owner's buttons alone, measured with nothing else in the track.
    const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
    const first = shown[0]!;
    const last = shown[shown.length - 1]!;
    const content = last.offsetLeft + last.offsetWidth - first.offsetLeft;
    const widest = Math.max(...shown.map((item) => item.offsetWidth));

    if (content <= width || shown.length < 2) {
      // Every choice fits: one plain row, each once, centred. Nothing slides.
      this.fits = true;
      this.row.classList.add('option-carousel--fits');
      this.period = 0;
      this.target = null;
      this.pickWhenSettled = false;
      window.clearInterval(this.holdTimer);
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      if (this.cursor && (this.cursor.hidden || !shown.includes(this.cursor))) this.cursor = null;
      this.blockStart = first.offsetLeft;
      this.position = first.offsetLeft + content / 2;
      this.render();
      return;
    }
    this.fits = false;
    this.cursor = null;
    this.row.classList.remove('option-carousel--fits');
    this.frameBox.classList.add('option-carousel-frame--round');
    // The arrows are there now: the row is what is left between them.
    this.width = this.row.clientWidth;

    // The loop. A button and its copy are one loop apart, and a window
    // the row wide can show any part of both only if the loop is shorter than
    // the row plus the button: so it is never shorter than the row plus the
    // widest, and a gap at the seam makes up the difference.
    const least = this.width + widest + gap;
    const natural = content + gap;
    const seam = natural < least ? Math.max(0, least - natural - gap) : null;
    const span = seam === null ? natural : natural + seam + gap;
    const seamPiece = (): HTMLElement => {
      const piece = document.createElement('div');
      piece.className = SEAM_CLASS;
      piece.setAttribute('aria-hidden', 'true');
      piece.style.width = `${seam ?? 0}px`;
      return piece;
    };

    // One copy each side is always enough: the loop is wider than the row.
    const before = document.createDocumentFragment();
    const after = document.createDocumentFragment();
    for (const original of this.originals) before.append(this.copyOf(original));
    for (const original of this.originals) after.append(this.copyOf(original));
    if (seam !== null) {
      before.append(seamPiece());
      this.originals[this.originals.length - 1]!.after(seamPiece());
      after.append(seamPiece());
    }
    this.track.prepend(before);
    this.track.append(after);

    // More or fewer copies in front (a phone turned) moves the owner's own
    // buttons along the track: move where the row stands with them.
    const moved = first.offsetLeft - this.blockStart;
    this.blockStart = first.offsetLeft;
    this.period = span;
    if (!firstSight) {
      this.position += moved;
      if (this.target !== null) this.target += moved;
      if (this.press) this.press.startPosition += moved;
    }

    const chosen = this.selectedItem(shown);
    const same = chosen === this.chosen;
    this.chosen = chosen;
    if (!same) this.looking = false;
    if (this.press?.dragging) {
      this.render();
      return;
    }
    if (firstSight) {
      this.target = null;
      this.position = centreOf(chosen);
      this.render();
      return;
    }
    if (this.looking) {
      // Only a picture filled in, or the like.
      this.render();
      return;
    }
    // Her choice, as the copy nearest where the row is going: a tap on a copy
    // is already gliding to that very copy, and keeps going there. Otherwise
    // her choice changed from outside the row (the colour wheel) — glide to
    // it the short way round.
    const goal = this.nearestCopyOf(centreOf(chosen), this.target ?? this.position);
    if (this.target === null || Math.abs(goal - this.target) > 0.5) {
      if (this.target === null && Math.abs(goal - this.position) <= 0.5) {
        this.render();
        return;
      }
      this.glideTo(goal, false);
    } else {
      this.render();
    }
  }

  /** A picture of `original`, standing for it in a copy of the row. */
  private copyOf(original: HTMLElement): HTMLElement {
    const copy = original.cloneNode(true) as HTMLElement;
    copy.classList.add(COPY_CLASS);
    copy.removeAttribute('id');
    for (const named of copy.querySelectorAll('[id]')) named.removeAttribute('id');
    copy.setAttribute('aria-hidden', 'true');
    copy.tabIndex = -1;
    copy.dataset.carouselOf = String(this.originals.indexOf(original));
    return copy;
  }

  private originalOf(item: HTMLElement): HTMLElement {
    const index = item.dataset.carouselOf;
    return index === undefined ? item : (this.originals[Number(index)] ?? item);
  }

  /** Everything in the track a person can see, in order: copies and buttons. */
  private shownItems(): HTMLElement[] {
    return [...this.track.children].filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && !child.hidden && !child.classList.contains(SEAM_CLASS),
    );
  }

  private selectedItem(shown: readonly HTMLElement[]): HTMLElement {
    return shown.find((item) => item.dataset.selected === 'true') ?? shown[0]!;
  }

  private nearestTo(x: number, items: readonly HTMLElement[]): number {
    let best = -1;
    let bestDistance = Infinity;
    items.forEach((item, index) => {
      const distance = Math.abs(centreOf(item) - x);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    return best;
  }

  /** Of `x` and its copies a whole loop either way, the one nearest `near`. */
  private nearestCopyOf(x: number, near: number): number {
    if (this.period <= 0) return x;
    const turns = Math.round((near - x) / this.period);
    return x + turns * this.period;
  }

  /**
   * Back into the owner's own copy of the row, which looks exactly the same —
   * done on every move (`render`), mid-drag and mid-glide alike, with where
   * the row is going and where the finger started moved by the same whole
   * loop. So the row is never more than half a screen from the owner's own
   * buttons, and the copies either side always reach the edges, however far
   * and however often she swipes.
   */
  private fold(): void {
    if (this.period <= 0) return;
    let shift = 0;
    while (this.position + shift < this.blockStart) shift += this.period;
    while (this.position + shift >= this.blockStart + this.period) shift -= this.period;
    if (shift === 0) return;
    this.position += shift;
    if (this.target !== null) this.target += shift;
    if (this.press) this.press.startPosition += shift;
  }

  private render(): void {
    this.fold();
    this.track.style.transform = `translate3d(${(this.width / 2 - this.position).toFixed(2)}px, 0, 0)`;
  }

  // ------------------------------------------------------------------ motion

  private glideTo(x: number, pick: boolean): void {
    this.looking = false;
    this.target = x;
    this.pickWhenSettled = pick;
    if (reducedMotion()) {
      this.position = x;
      this.settle();
      return;
    }
    if (this.frame === 0) {
      this.lastTime = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (now: number): void => {
    this.frame = 0;
    if (this.disposed || this.target === null) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const remaining = this.target - this.position;
    if (Math.abs(remaining) < 0.5) {
      this.position = this.target;
      this.settle();
      return;
    }
    this.position += remaining * (1 - Math.exp(-GLIDE_RATE * dt));
    this.render();
    this.frame = requestAnimationFrame(this.tick);
  };

  /** At rest: folded back into the middle copy, and what is in the middle pressed if a browse put it there. */
  private settle(): void {
    this.target = null;
    this.render();
    const pick = this.pickWhenSettled;
    this.pickWhenSettled = false;
    if (!pick) return;
    const centred = this.centred;
    if (centred && centred.dataset.selected !== 'true' && centred.dataset.carouselManual === undefined) {
      centred.click();
    }
  }

  // ------------------------------------------------------------------ input

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || (this.period <= 0 && !this.fits)) return;
    this.press = {
      id: event.pointerId,
      startX: event.clientX,
      startPosition: this.position,
      dragging: false,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      velocity: 0,
    };
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || press.id !== event.pointerId) return;
    const dx = event.clientX - press.startX;
    if (!press.dragging) {
      if (Math.abs(dx) < DRAG_THRESHOLD) return;
      press.dragging = true;
      this.looking = false;
      // Captured only once it is a drag: a capture from the start would aim
      // the click that ends a tap at the row instead of the button.
      this.row.setPointerCapture(event.pointerId);
      this.target = null;
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.row.classList.add('option-carousel--dragging');
    }
    const seconds = (event.timeStamp - press.lastTime) / 1000;
    if (seconds > 0) {
      const velocity = -(event.clientX - press.lastX) / seconds;
      press.velocity = press.velocity * 0.6 + velocity * 0.4;
    }
    press.lastX = event.clientX;
    press.lastTime = event.timeStamp;
    // A row that fits does not slide: the swipe is one step, when it ends.
    if (this.fits) return;
    this.position = press.startPosition - dx;
    this.render();
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || press.id !== event.pointerId) return;
    this.press = null;
    if (!press.dragging) return;
    this.row.classList.remove('option-carousel--dragging');
    if (this.row.hasPointerCapture(event.pointerId)) this.row.releasePointerCapture(event.pointerId);
    this.swallowClick = true;
    window.setTimeout(() => {
      this.swallowClick = false;
    }, 0);
    if (this.fits) {
      // A swipe left brings the next one on, as it does when the row goes round.
      this.step(press.lastX < press.startX ? 1 : -1);
      return;
    }
    // Still for a moment before letting go is not a flick.
    const flick = event.timeStamp - press.lastTime > 80 ? 0 : press.velocity * FLICK_SECONDS;
    const items = this.shownItems();
    const landing = items[this.nearestTo(this.position + flick, items)];
    if (landing) this.glideTo(centreOf(landing), true);
  };

  private readonly onClick = (event: MouseEvent): void => {
    if (this.swallowClick) {
      this.swallowClick = false;
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    const item = (event.target as Element | null)?.closest(`.option-carousel-track > *`);
    if (!(item instanceof HTMLElement) || item.parentElement !== this.track) return;
    if (this.fits) {
      // Pressed where it stands; the arrows go on from here.
      this.cursor = item;
      return;
    }
    if (item.classList.contains(COPY_CLASS)) {
      // A copy is a picture of a button: press the button itself.
      event.stopPropagation();
      event.preventDefault();
      this.originalOf(item).click();
    }
    // Into the middle from where she tapped it, the short way.
    this.glideTo(centreOf(item), false);
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (this.period <= 0 || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    this.looking = false;
    this.target = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.position += event.deltaX;
    this.render();
    window.clearTimeout(this.wheelTimer);
    this.wheelTimer = window.setTimeout(() => {
      const items = this.shownItems();
      const landing = items[this.nearestTo(this.position, items)];
      if (landing) this.glideTo(centreOf(landing), true);
    }, WHEEL_SETTLE_MS);
  };
}

/** The middle of `item` along the track, px. */
function centreOf(item: HTMLElement): number {
  return item.offsetLeft + item.offsetWidth / 2;
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
