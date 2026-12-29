import './drawShirt.css';
import { screens, workedBy } from '../core/input/Screens';
import { hexToCss } from '../core/palette';
import { iconSvg } from '../core/icons';
import { DRAWN_SCALE, drawingCanvas, drawingColours, paintDrawing, sideOf, WHOLE, type Patch } from '../art/models/drawnShirt';
import { BARE, DESIGN_COUNT, DRAWING_W, packDrawing, SIDE_H } from '../state/shirtDrawing';
import { shirtTrim } from '../art/models/shirts';
import { FLAT, FLAT_LINE, FLAT_RIM, openDrawing } from '../art/models/shirtCut';
import { CharacterPreview, type PreviewChoice } from '../ui/characterCreationPreview';
import { fitShirt } from './fit';
import { bucket, CLEAN, DONE, MIRROR, REDO, RUBBER, shirtIcon, STAMP, TURN, UNDO } from './pictures';
import { Sketch, type Stamp } from './Sketch';
import { standsOutOn } from './standsOut';
import { drawStamp, STAMPS, stampOf } from './stamps';

/** What the screen is given, and gives back. */
export interface ShirtDesigns {
  /** Packed (`state/shirtDrawing.ts`), empty for none. */
  readonly designs: readonly string[];
  readonly worn: number;
  /** Her shirt's own colour. */
  readonly cloth: number;
}

export interface DrawShirtOptions extends ShirtDesigns {
  /** Her, for the looking glass: all but the shirt. */
  readonly look: () => PreviewChoice;
  /** After every stroke, so that no way of leaving can lose one. */
  readonly onDrawn: (designs: readonly string[], worn: number) => void;
  readonly onDone: (made: ShirtDesigns) => void;
}

type Tool = 'brush' | 'rubber' | 'fill' | 'stamp' | 'cloth';

/** Half a brush's width, and a stamp's size, for each of the three sizes, in squares. */
const BRUSHES = [1.7, 4.2, 9.5] as const;
const STAMP_SIZES = [28, 48, 76] as const;
/** What a rubber is made bigger by: rubbing out with a thin one is hard work. */
const RUBBER_MORE = 1.4;
/** How fast the pen goes under the arrows or a stick, squares a second: slowly to begin with, then faster. */
const PEN_SPEED = { first: 26, most: 150, after: 0.7 } as const;
/** How long the shirt takes to turn round, milliseconds. */
const TURN_TIME = 260;
/** Pushed at the drawing's edge this long, the arrows go on to the buttons there. */
const EDGE_SECONDS = 0.3;
/** A touch wider than this, CSS pixels, is the side of a hand. */
const PALM = 70;
/** How far a touch may stray and still be a hand put down to lean on. */
const STILL = 6;


interface Touch {
  readonly id: number;
  readonly startX: number;
  readonly startY: number;
  moved: boolean;
}

/**
 * **Drawing her own T-shirt** (Jim, 29 December 2026). Her shirt fills the
 * screen, and what she draws on it is what is printed on her, at the same place
 * and size: both are painted by `paintDrawing` from the same squares.
 *
 * Fetched when it is first opened, and gone when it is shut. A finger, a mouse
 * or a pen draws straight on the shirt. With keys or a controller the shirt is
 * one more thing on the screen (`core/input/Screens.ts`): the arrows move a pen
 * over it, the use button held draws, X takes back the last thing done, and
 * pushing on past the edge goes to the buttons.
 */
export class DrawShirt {
  private readonly root = document.createElement('div');
  private readonly stage = document.createElement('div');
  private readonly shirt = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pen = document.createElement('div');
  private readonly glass = document.createElement('div');
  private readonly palette = document.createElement('div');
  private readonly stampRow = document.createElement('div');
  private readonly sizes = document.createElement('div');
  private readonly tabs: { readonly button: HTMLButtonElement; readonly ctx: CanvasRenderingContext2D }[] = [];
  private readonly tools = new Map<Tool, HTMLButtonElement>();
  private readonly swatches: HTMLButtonElement[] = [];
  private readonly undoButton: HTMLButtonElement;
  private readonly redoButton: HTMLButtonElement;
  private readonly mirrorButton: HTMLButtonElement;
  private readonly turnButton: HTMLButtonElement;

  private readonly options: DrawShirtOptions;
  private readonly sketches: Sketch[];
  private readonly packed: string[];
  private worn: number;
  private cloth: number;
  private tool: Tool = 'brush';
  /** The colour she draws with, as a drawing's number. */
  private colour: number;
  /** She has picked a colour, or drawn with this one: it is hers now, and is not changed for her. */
  private settled = false;
  private size = 1;
  private stampWhich = 0;
  private stamp: Stamp | null = null;
  /** Where it was last shown, while it is moved about. */
  private stamped: Patch | null = null;

  /** Where the pen is, in squares, and whether it is down. */
  private penX = DRAWING_W / 2;
  private penY = SIDE_H / 2;
  private down = false;
  private pushing = 0;
  private edgePushed = 0;
  private lastPush = 0;
  private touch: Touch | null = null;

  private preview: CharacterPreview | null = null;
  private readonly watch: ResizeObserver;
  private readonly leaveScreens: () => void;
  private closed = false;

  constructor(container: HTMLElement, options: DrawShirtOptions) {
    this.options = options;
    this.packed = Array.from({ length: DESIGN_COUNT }, (_, i) => options.designs[i] ?? '');
    this.sketches = this.packed.map((design) => new Sketch(openDrawing(design)));
    this.worn = options.worn;
    this.cloth = options.cloth;
    this.colour = standsOutOn(this.cloth);

    this.root.className = 'draw-shirt';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Draw your T-shirt');

    // ---- the shirt
    this.stage.className = 'draw-stage';
    this.shirt.className = 'draw-cloth';
    this.shirt.innerHTML = SHIRT_CLOTH;
    this.canvas.className = 'draw-canvas';
    this.canvas.width = DRAWING_W * DRAWN_SCALE;
    this.canvas.height = SIDE_H * DRAWN_SCALE;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('DrawShirt: no 2D canvas');
    this.ctx = ctx;
    this.stage.tabIndex = 0;
    this.stage.setAttribute('role', 'button');
    this.stage.setAttribute('aria-label', 'Your T-shirt. Draw here');
    this.stage.dataset.noRing = 'true';
    this.pen.className = 'draw-pen';
    this.shirt.append(this.canvas);
    this.shirt.insertAdjacentHTML('beforeend', SHIRT_LINES);
    this.shirt.append(this.pen);
    this.glass.className = 'draw-glass';
    this.glass.hidden = true;
    this.stage.append(this.shirt, this.glass);
    this.listen();

    // ---- along the top
    const top = row('draw-top');
    this.sketches.forEach((_, i) => {
      const button = this.button('', `T-shirt ${i + 1}`, () => this.choose(i));
      button.className = 'draw-tab';
      const small = document.createElement('canvas');
      small.width = DRAWING_W;
      small.height = SIDE_H;
      const shirt = document.createElement('span');
      shirt.className = 'draw-small';
      shirt.innerHTML = SHIRT_CLOTH;
      shirt.append(small);
      shirt.insertAdjacentHTML('beforeend', SHIRT_LINES);
      button.append(shirt);
      this.tabs.push({ button, ctx: small.getContext('2d')! });
      top.append(button);
    });
    this.mirrorButton = this.button(MIRROR, 'Look at me', () => this.lookAtHer(this.glass.hidden === true));
    const done = this.button(DONE, 'All done', () => this.finish());
    done.classList.add('draw-done');
    const gap = document.createElement('span');
    gap.className = 'draw-gap';
    top.append(gap, this.mirrorButton, done);

    // ---- the tools
    const tools = row('draw-tools');
    const again = row('draw-again');
    const tool = (which: Tool, picture: string, label: string): void => {
      const button = this.button(picture, label, () => this.take(which));
      this.tools.set(which, button);
      tools.append(button);
    };
    tool('brush', iconSvg('brush'), 'Brush');
    tool('rubber', RUBBER, 'Rubber');
    tool('fill', '', 'Fill');
    tool('stamp', STAMP, 'Stamps');
    tool('cloth', '', 'Colour the shirt');
    this.turnButton = this.button(TURN, 'Turn it round', () => this.turnRound());
    tools.append(this.turnButton);
    this.undoButton = this.button(UNDO, 'Undo', () => this.undo());
    this.redoButton = this.button(REDO, 'Redo', () => this.redo());
    again.append(this.undoButton, this.redoButton, this.button(CLEAN, 'Start again', () => this.startAgain()));

    // ---- how big
    this.sizes.className = 'draw-sizes';
    BRUSHES.forEach((_, i) => {
      const button = this.button('<span class="draw-dot"></span>', ['Small', 'Middle', 'Big'][i]!, () => {
        this.size = i;
        this.refresh();
      });
      button.style.setProperty('--dot', String([0.3, 0.55, 0.9][i]));
      this.sizes.append(button);
    });

    // ---- the stamps, and the colours
    this.stampRow.className = 'draw-stamps';
    STAMPS.forEach((source, i) => {
      const button = this.button('', source.label, () => {
        this.stampWhich = i;
        this.refresh();
      });
      const picture = document.createElement('canvas');
      picture.width = picture.height = 120;
      button.append(picture);
      void drawStamp(picture.getContext('2d')!, source, 120);
      this.stampRow.append(button);
    });
    this.palette.className = 'draw-palette';
    drawingColours().forEach(({ colour, label }, i) => {
      const button = this.button('', label, () => this.pickColour(i + 1));
      button.className = 'draw-colour';
      button.style.setProperty('--colour', hexToCss(colour));
      this.swatches.push(button);
      this.palette.append(button);
    });

    this.root.append(top, this.stage, tools, again, this.sizes, this.stampRow, this.palette);
    container.append(this.root);

    this.watch = new ResizeObserver(() => this.fit());
    this.watch.observe(this.stage);
    this.fit();
    this.repaint();
    this.sketches.forEach((_, i) => this.paintTab(i));
    this.refresh();
    workedBy(this.stage, {
      press: () => this.penDown(this.penX, this.penY),
      release: () => this.penUp(),
      steer: (dx, dy, dt) => this.steer(dx, dy, dt),
    });
    this.leaveScreens = screens.add({
      name: 'drawShirt',
      root: this.root,
      isOpen: () => !this.closed,
      back: () => (this.glass.hidden ? this.finish() : this.lookAtHer(false)),
      start: () => this.stage,
      eager: true,
      second: () => this.undo(),
    });
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  private get sketch(): Sketch {
    return this.sketches[this.worn]!;
  }

  // ------------------------------------------------------------- the buttons

  private button(picture: string, label: string, press: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = picture;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => {
      this.penUp();
      press();
    });
    return button;
  }

  private take(tool: Tool): void {
    this.tool = tool;
    this.lookAtHer(false);
    this.refresh();
  }

  private pickColour(colour: number): void {
    if (this.tool === 'cloth') {
      this.cloth = drawingColours()[colour - 1]!.colour;
      if (!this.settled) this.colour = standsOutOn(this.cloth);
    } else {
      this.colour = colour;
      this.settled = true;
      // A colour is to draw with.
      if (this.tool === 'rubber') this.tool = 'brush';
    }
    this.refresh();
  }

  /** Her shirt's other side: its back, or its front again. */
  private turnRound(): void {
    this.lookAtHer(false);
    this.sketch.side = this.sketch.side === 0 ? 1 : 0;
    this.repaint();
    this.showTurn();
    this.refresh();
  }

  private showTurn(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.shirt.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: TURN_TIME, easing: 'ease-out' });
  }

  private choose(which: number): void {
    this.worn = which;
    this.sketch.side = 0;
    this.repaint();
    this.options.onDrawn(this.packed, which);
    this.refresh();
  }

  private undo(): void {
    this.penUp();
    this.step(() => this.sketch.undo());
  }

  private redo(): void {
    this.step(() => this.sketch.redo());
  }

  /** Back or forward one, turned to the side it is on. */
  private step(take: () => boolean): void {
    const { side } = this.sketch;
    if (!take()) return;
    this.changed();
    if (this.sketch.side !== side) this.showTurn();
  }

  /** All that is on this side off at once. Undo has it back, and says so for a moment. */
  private startAgain(): void {
    if (!this.sketch.startAgain()) return;
    this.changed();
    this.undoButton.animate(
      [{ transform: 'none' }, { transform: 'scale(1.25) rotate(-12deg)' }, { transform: 'scale(1.25) rotate(12deg)' }, { transform: 'none' }],
      { duration: 600, iterations: 4 },
    );
  }

  /** Every button showing what is so. */
  private refresh(): void {
    const paint = hexToCss(drawingColours()[this.colour - 1]!.colour);
    const cloth = hexToCss(this.cloth);
    this.root.style.setProperty('--paint', this.tool === 'rubber' ? '#fffdf8' : paint);
    this.root.style.setProperty('--cloth', cloth);
    this.root.style.setProperty('--trim', hexToCss(shirtTrim(this.cloth)));
    this.root.dataset.tool = this.tool;
    for (const [tool, button] of this.tools) press(button, tool === this.tool);
    this.tools.get('fill')!.innerHTML = bucket(paint);
    this.tools.get('cloth')!.innerHTML = shirtIcon(cloth);
    press(this.turnButton, this.sketch.side === 1);
    this.stage.setAttribute('aria-label', this.sketch.side === 0 ? 'Your T-shirt. Draw here' : 'The back of your T-shirt. Draw here');
    this.tabs.forEach(({ button }, i) => press(button, i === this.worn));
    [...this.sizes.children].forEach((button, i) => press(button as HTMLElement, i === this.size));
    [...this.stampRow.children].forEach((button, i) => press(button as HTMLElement, i === this.stampWhich));
    const picked = this.tool === 'cloth' ? drawingColours().findIndex(({ colour }) => colour === this.cloth) + 1 : this.colour;
    this.swatches.forEach((button, i) => press(button, i + 1 === picked));
    this.undoButton.setAttribute('aria-disabled', String(!this.sketch.canUndo));
    this.redoButton.setAttribute('aria-disabled', String(!this.sketch.canRedo));
    if (this.tool === 'stamp') void this.inkStamp();
    this.placePen();
    this.showOnHer();
  }

  private async inkStamp(): Promise<void> {
    const { stampWhich, size, colour } = this;
    const stamp = await stampOf(stampWhich, STAMP_SIZES[size]!, colour);
    if (stampWhich === this.stampWhich && size === this.size && colour === this.colour) this.stamp = stamp;
  }

  // ------------------------------------------------------------- the looking glass

  /** Her, turning about in it as it is now. */
  private lookAtHer(on: boolean): void {
    if (on === !this.glass.hidden) return;
    this.glass.hidden = !on;
    press(this.mirrorButton, on);
    if (on && !this.preview) {
      this.preview = new CharacterPreview({ rock: 0.35 });
      this.preview.setResting('body');
      this.glass.append(this.preview.canvas);
      this.fit();
    }
    this.showOnHer();
    this.preview?.setRunning(on);
  }

  private showOnHer(): void {
    if (this.glass.hidden) return;
    const look = this.options.look();
    this.preview?.update(
      { ...look, outfit: this.cloth, outfitArms: this.cloth === look.outfit ? look.outfitArms : this.cloth, clothes: { ...look.clothes, shirt: 'mine', drawing: this.packed[this.worn]! } },
      'body',
    );
  }

  // ------------------------------------------------------------- the pen

  private penDown(x: number, y: number): void {
    if (this.down) return;
    // Looking at her, a press is to come back to the drawing.
    if (!this.glass.hidden) return this.lookAtHer(false);
    if (this.tool === 'cloth') this.take('brush');
    this.down = true;
    this.penX = x;
    this.penY = y;
    this.sketch.begin();
    if (this.tool === 'fill') {
      const filled = this.sketch.fill(x, y, this.colour);
      if (filled) this.paint(filled);
      else this.sketch.takeBack();
      this.down = false;
      if (filled) {
        this.settled = true;
        this.changed(false);
      }
      return;
    }
    this.stamped = null;
    if (this.tool === 'stamp') this.moveStamp();
    else this.draw(x, y, x, y);
    this.placePen();
  }

  private penTo(x: number, y: number): void {
    const { penX, penY } = this;
    this.penX = x;
    this.penY = y;
    if (this.down && this.tool !== 'stamp') this.draw(penX, penY, x, y);
  }

  private penUp(): void {
    if (!this.down) return;
    this.down = false;
    if (this.sketch.end()) {
      this.settled = true;
      this.changed(false);
    }
  }

  private draw(x0: number, y0: number, x1: number, y1: number): void {
    const rubbing = this.tool === 'rubber';
    const patch = this.sketch.line(x0, y0, x1, y1, this.radius, rubbing ? BARE : this.colour);
    if (patch) this.paint(patch);
  }

  /** The stamp where the pen is, and nowhere it was: it is moved about until she lets go. */
  private moveStamp(): void {
    if (!this.stamp) return;
    this.sketch.takeBack();
    this.sketch.begin();
    const { stamped } = this;
    this.stamped = this.sketch.stamp(this.stamp, this.penX, this.penY);
    const now = this.stamped;
    if (stamped && now && Math.abs(stamped.x - now.x) < now.w && Math.abs(stamped.y - now.y) < now.h) this.paint(around(stamped, now));
    else for (const patch of [stamped, now]) if (patch) this.paint(patch);
  }

  private get radius(): number {
    return BRUSHES[this.size]! * (this.tool === 'rubber' ? RUBBER_MORE : 1);
  }

  /** Arrows, a d-pad or a stick. False once she pushes on past the edge: then they are for the buttons there. */
  private steer(dx: number, dy: number, dt: number): boolean {
    // Let go since: a new push starts slowly.
    const now = performance.now();
    if (now - this.lastPush > 100) this.pushing = this.edgePushed = 0;
    this.lastPush = now;
    this.pushing += dt;
    const speed = PEN_SPEED.first + (PEN_SPEED.most - PEN_SPEED.first) * Math.min(1, this.pushing / PEN_SPEED.after);
    const x = Math.max(0, Math.min(DRAWING_W, this.penX + dx * speed * dt));
    const y = Math.max(0, Math.min(SIDE_H, this.penY + dy * speed * dt));
    this.root.dataset.keys = 'true';
    if (x !== this.penX || y !== this.penY) {
      this.edgePushed = 0;
      this.penTo(x, y);
      if (this.down && this.tool === 'stamp') this.moveStamp();
      this.placePen();
      return true;
    }
    if (this.down) return true;
    this.edgePushed += dt;
    return this.edgePushed < EDGE_SECONDS;
  }

  /** The ring that says where the pen is, and how big. */
  private placePen(): void {
    const wide = this.tool === 'stamp' ? STAMP_SIZES[this.size]! : this.tool === 'fill' ? 6 : this.radius * 2;
    this.pen.style.left = `${(this.penX / DRAWING_W) * this.canvas.offsetWidth}px`;
    this.pen.style.top = `${(this.penY / SIDE_H) * this.canvas.offsetHeight}px`;
    this.pen.style.width = this.pen.style.height = `${(wide / DRAWING_W) * this.canvas.offsetWidth}px`;
  }

  // ------------------------------------------------------------- a finger, a mouse, a pencil

  private listen(): void {
    const { stage } = this;
    const at = (event: PointerEvent, box: DOMRect): [number, number] => [
      ((event.clientX - box.left) / box.width) * DRAWING_W,
      ((event.clientY - box.top) / box.height) * SIDE_H,
    ];
    stage.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (event.button !== 0) return;
      delete this.root.dataset.keys;
      const pencil = event.pointerType === 'pen';
      if (event.pointerType === 'touch' && Math.max(event.width, event.height) > PALM) return;
      if (this.touch) {
        // One finger draws, and any other is ignored. But a hand put down first,
        // and not moved since, was not drawing; nor is one with a pencil down.
        if (this.touch.moved && !pencil) return;
        this.forget();
      }
      this.touch = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
      stage.setPointerCapture(event.pointerId);
      this.penDown(...at(event, this.canvas.getBoundingClientRect()));
      // A fill is done as soon as it is asked for, whatever else is put down.
      if (!this.down) this.touch = null;
    });
    stage.addEventListener('pointermove', (event) => {
      const { touch } = this;
      if (!touch) {
        if (event.pointerType !== 'mouse') return;
        delete this.root.dataset.keys;
        this.penTo(...at(event, this.canvas.getBoundingClientRect()));
        this.placePen();
        return;
      }
      if (event.pointerId !== touch.id) return;
      if (Math.hypot(event.clientX - touch.startX, event.clientY - touch.startY) > STILL) touch.moved = true;
      const box = this.canvas.getBoundingClientRect();
      // Every place it has been since the last frame, not only the last of them.
      const samples = event.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length > 0 ? samples : [event]) this.penTo(...at(sample, box));
      if (this.tool === 'stamp') this.moveStamp();
      this.placePen();
    });
    const end = (event: PointerEvent): void => {
      if (event.pointerId !== this.touch?.id) return;
      this.touch = null;
      this.penUp();
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    // No scrolling, no page zoomed, no text picked, no menu, whatever is held where.
    for (const kind of ['touchstart', 'touchmove'] as const) {
      this.root.addEventListener(kind, (event) => (this.stage.contains(event.target as Node) || event.touches.length > 1) && event.preventDefault(), { passive: false });
    }
    for (const kind of ['contextmenu', 'selectstart', 'dragstart', 'dblclick']) this.root.addEventListener(kind, (event) => event.preventDefault());
    for (const kind of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) this.root.addEventListener(kind, (event) => event.stopPropagation());
  }

  /** The touch that was drawing was not meant to. */
  private forget(): void {
    this.touch = null;
    if (!this.down) return;
    this.down = false;
    this.sketch.takeBack();
    this.repaint();
  }

  // ------------------------------------------------------------- on the screen

  private paint(patch: Patch): void {
    paintDrawing(this.ctx, this.sketch.squares, WHOLE, patch);
  }

  private repaint(): void {
    this.paint(WHOLE);
  }

  /** Something is finished: kept, at once. */
  private changed(repaint = true): void {
    if (repaint) this.repaint();
    this.packed[this.worn] = packDrawing(this.sketch.drawing);
    this.paintTab(this.worn);
    this.options.onDrawn([...this.packed], this.worn);
    this.refresh();
  }

  /** Its front, small. */
  private paintTab(which: number): void {
    const { ctx } = this.tabs[which]!;
    const sketch = this.sketches[which]!;
    ctx.clearRect(0, 0, DRAWING_W, SIDE_H);
    if (which === this.worn && sketch.side === 0) ctx.drawImage(this.canvas, 0, 0, DRAWING_W, SIDE_H);
    else {
      const big = drawingCanvas([sideOf(sketch.drawing, 0)], WHOLE);
      ctx.drawImage(big, 0, 0, DRAWING_W, SIDE_H);
      big.width = 0;
    }
  }

  private fit(): void {
    const { clientWidth: wide, clientHeight: high } = this.stage;
    if (wide === 0 || high === 0) return;
    const shirt = fitShirt(wide, high);
    this.shirt.style.width = `${shirt.wide}px`;
    this.shirt.style.height = `${shirt.high}px`;
    this.preview?.resize(wide, high);
    this.placePen();
  }

  /** "All done", from the button or a key. */
  finish(): void {
    if (this.closed) return;
    this.penUp();
    this.closed = true;
    this.leaveScreens();
    this.watch.disconnect();
    this.preview?.dispose();
    this.root.remove();
    this.options.onDone({ designs: [...this.packed], worn: this.worn, cloth: this.cloth });
  }
}

/** The part that holds both. */
function around(a: Patch, b: Patch): Patch {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

const press = (button: HTMLElement, on: boolean): void => button.setAttribute('aria-pressed', String(on));

function row(name: string): HTMLElement {
  const element = document.createElement('div');
  element.className = name;
  return element;
}

/**
 * The T-shirt laid flat, as on its own button (`shirtFront`): in the colour
 * chosen, for the drawing to go on; and its lines, to go over that.
 */
const picture = (inside: string): string => `<svg viewBox="0 0 ${FLAT.wide} ${FLAT.high}" aria-hidden="true">${inside}</svg>`;
const both = (path: string): string => `${path}<g transform="matrix(-1 0 0 1 ${FLAT.wide} 0)">${path}</g>`;
const OUTLINE = both(`<path d="${FLAT.sleeve}"/>`) + `<path d="${FLAT.body}"/>`;
const stroke = `stroke="var(--lgp-ink, #4a3a52)" stroke-linejoin="round" stroke-linecap="round"`;
const SHIRT_CLOTH = picture(
  `<clipPath id="draw-body"><path d="${FLAT.body}"/></clipPath><g fill="var(--cloth)">${OUTLINE}</g>` +
    `<path clip-path="url(#draw-body)" d="${FLAT.neck}" fill="none" stroke="var(--trim)" stroke-width="${FLAT_RIM * 2}"/>`,
);
/** Under the neck's rim, `FLAT_RIM` from it. */
const RIM = 'M98 30Q172 90 246 30';
const SHIRT_LINES = picture(`<g fill="none" ${stroke} stroke-width="${FLAT_LINE}">${both(`<path d="${FLAT.sleeveLine}"/>`)}<path d="${FLAT.body}"/><path d="${RIM}" stroke-width="${FLAT_LINE / 2}" opacity="0.35"/></g>`);
