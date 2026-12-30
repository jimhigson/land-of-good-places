import './parkMapList.css';
import { isTouchDevice } from '../core/device';
import type { InputSystem } from '../core/input/InputSystem';
import { iconEl, type IconName } from '../core/icons';
import { uiUnitPx } from '../core/uiScale';
import { OutlinedPicture } from './inkOutline';
import type { ModelIcon } from './modelIcon';
import { mapIconLinePx, mapLabelFont } from './parkMapArt';
import type { MapBox } from './parkMapChildren';
import { Glide, sortedByName } from './parkMapGlide';
import { chipKeyHtml, SECOND_PAD_BUTTON_LABEL } from './useKey';

/**
 * **The map's two tabs, and its list** (Jim, 30 December 2026: *"on the map,
 * show two tabs, one for map, and another for list. When switching, the
 * attractions animate into an alphabetically sorted list … then if switching
 * back animate back to their world positions on the map. The map background
 * fades in/out"*).
 *
 * The map is one painted canvas, so its pictures and names cannot move on
 * their own. As a glide starts the map is painted once without them, and each
 * row's own picture and name are put exactly where they were: from then on they
 * are the attraction's marker, all the way to the row and all the way back,
 * when the canvas takes them again. Only `transform` and `opacity` move, on
 * the compositor; no code runs a frame of it.
 *
 * Something off the map's edge, zoomed or moved out of sight, comes in from
 * just past the edge on the side it is really on, and goes back there. A name
 * the map had no room for comes with its picture, fading in.
 *
 * Fetched the first time the map opens; never part of the park's start.
 */

export type MapTab = 'map' | 'list';

/** An attraction's picture and name as the map has them now, in its CSS pixels. */
export interface MapMarker {
  readonly id: string;
  readonly name: string;
  /** Where its picture goes, on the map or off its edge. */
  readonly box: MapBox;
  /** Its name as written there; null where there was no room for it. */
  readonly label: MapLabel | null;
  readonly picture: ModelIcon | null;
}

export interface MapLabel {
  readonly lines: readonly string[];
  /** The middle of the lines, and the top of the first. */
  readonly px: number;
  readonly py: number;
  readonly size: number;
  readonly lineHeight: number;
}

export interface MapListHost {
  readonly root: HTMLElement;
  readonly wrap: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly compass: HTMLElement;
  markers(): readonly MapMarker[];
  /** Paints the map again, with the attractions' pictures and names on it or without. */
  lift(up: boolean): void;
  /** Draws the fallback for a marker with no picture, `size` square in the middle of `ctx`'s box. */
  drawFallback(ctx: CanvasRenderingContext2D, id: string, cx: number, cy: number, size: number): void;
  /** What a tap on it on the map does; a refusal is shown at the point given. */
  pick(id: string, clientX: number, clientY: number): void;
}

interface Row {
  readonly id: string;
  readonly name: string;
  readonly button: HTMLButtonElement;
  readonly card: HTMLElement;
  readonly picture: HTMLElement;
  readonly words: HTMLElement;
  lines: HTMLElement[];
  readonly icon: ModelIcon | null;
  /** The picture with its line as thick as the list's… */
  listInk: HTMLCanvasElement | null;
  /** …and as thick as the map's is, seen from here. */
  readonly mapInk: HTMLCanvasElement;
}

const FIRST_REPEAT = 0.4;
const NEXT_REPEAT = 0.16;
const PUSH = 0.5;
/** Canvas pixels to the CSS pixel: twice over, and half as big again for a picture bigger on the map than here. */
const SHARPNESS = 3;
const FADE_MS = 160;

let count = 0;

export class ParkMapList {
  private readonly host: MapListHost;
  private readonly bar: HTMLElement;
  private readonly tabs: Readonly<Record<MapTab, HTMLButtonElement>>;
  private readonly root: HTMLElement;
  private readonly head: HTMLElement;
  private readonly scroller: HTMLElement;
  private rows: Row[] = [];
  private showing: MapTab = 'map';
  private glide: Glide | null = null;
  private moving: Animation[] = [];
  /** What the keys or the controller are on: a tab or a row. */
  private lit: HTMLElement | null = null;
  private lightOnLanding = false;
  /** Newly opened: the list begins at A. */
  private fromTheTop = true;
  /** Fading rather than gliding, this time. */
  private still = false;
  /** The square its pictures were made for, CSS pixels. */
  private side = 0;
  private pushedX = 0;
  private pushedY = 0;
  private repeatIn = 0;

  constructor(host: MapListHost) {
    this.host = host;
    count += 1;
    this.tabs = { map: this.tab('map', 'Map', 'map'), list: this.tab('list', 'List', 'list') };
    this.bar = document.createElement('div');
    this.bar.className = 'parkmap-tabs';
    this.bar.setAttribute('role', 'tablist');
    this.bar.setAttribute('aria-label', 'Park map');
    this.bar.append(this.tabs.map, this.tabs.list);

    this.root = document.createElement('div');
    this.root.className = 'parkmap-list';
    this.root.id = `parkmap-list-${count}`;
    this.root.hidden = true;
    this.root.setAttribute('role', 'tabpanel');
    this.root.setAttribute('aria-labelledby', this.tabs.list.id);
    this.tabs.list.setAttribute('aria-controls', this.root.id);
    this.scroller = document.createElement('div');
    this.scroller.className = 'parkmap-rows';
    this.head = document.createElement('div');
    this.head.className = 'parkmap-list-head';
    this.root.append(this.scroller, this.head);
    host.wrap.append(this.root, this.bar);
    this.say();
  }

  /** On the map, still: the canvas is the whole of it, and is to be kept up to date. */
  get atMap(): boolean {
    return this.showing === 'map' && !this.glide;
  }

  /** The tabs' boxes, for the map to write no name under. */
  boxes(): readonly DOMRect[] {
    return [this.tabs.map.getBoundingClientRect(), this.tabs.list.getBoundingClientRect()];
  }

  /** Back to the map at once, as it opens. */
  reset(): void {
    this.stop();
    this.light(null);
    this.lightOnLanding = false;
    this.fromTheTop = true;
    this.showing = 'map';
    this.settled();
  }

  /** One picture for the list, if there is one left to make: called a frame at a time, ahead of the first glide. */
  prepare(): void {
    if (this.glide) return;
    if (this.rows.length === 0) {
      this.fill();
      return;
    }
    const row = this.rows.find((each) => !each.listInk);
    if (row) this.inkForList(row);
  }

  turnOver(byKeys: boolean): void {
    this.show(this.showing === 'map' ? 'list' : 'map', byKeys);
  }

  /** Shows a tab. `byKeys`: keys or a controller asked, so in the list something is lit. `atOnce`: with no glide. */
  show(tab: MapTab, byKeys = false, atOnce = false): void {
    if (tab === this.showing) return;
    if (!byKeys || (this.lit && this.scroller.contains(this.lit))) this.light(null);
    this.lightOnLanding = byKeys && tab === 'list';
    this.showing = tab;
    this.say();
    const to = tab === 'list' ? 1 : 0;
    if (this.glide) {
      this.start(this.glide.turned(Number(this.moving[0]?.currentTime ?? 0), to));
      return;
    }
    if (tab === 'list') this.fill();
    this.root.hidden = false;
    // Now, not on the reset: what is not shown cannot be scrolled.
    if (this.fromTheTop) this.scroller.scrollTop = 0;
    this.fromTheTop = false;
    if (atOnce) {
      this.settle();
      return;
    }
    this.still = isStill();
    this.host.lift(!this.still);
    this.host.root.dataset.view = 'both';
    this.root.dataset.gliding = 'true';
    this.moving = this.still ? this.fades() : this.moves();
    this.start(new Glide(1 - to, to));
  }

  /** The map's size changed under it. */
  resized(): void {
    if (this.side !== PICTURE_REM * uiUnitPx()) {
      for (const row of this.rows) {
        row.listInk = null;
        row.picture.replaceChildren();
        if (this.showing === 'list') this.inkForList(row);
      }
    }
    if (!this.glide) return;
    this.stop();
    this.settle();
  }

  // ------------------------------------------------------------- the controls

  /** This frame's controls, if they are the list's or a tab's; the map's pointer has them otherwise. */
  control(input: InputSystem, dt: number): boolean {
    const at = this.current();
    if (this.showing === 'map' && !at) return false;
    const [dx, dy] = this.step(input.moveX, -input.moveY, dt);
    if (this.glide) return true;
    if (at === this.tabs.map || at === this.tabs.list) {
      if (dx !== 0) {
        const tab: MapTab = dx > 0 ? 'list' : 'map';
        this.show(tab, true);
        this.lightOnLanding = false;
        this.light(this.tabs[tab]);
      } else if (dy > 0) this.light(this.showing === 'list' ? this.firstInSight() : null);
    } else if (dy !== 0) {
      const from = this.rows.findIndex((row) => row.button === at);
      if (from < 0) this.light(this.firstInSight());
      else if (from + dy < 0) this.light(this.tabs.list);
      else this.light(this.rows[Math.min(this.rows.length - 1, from + dy)]?.button ?? at);
    }
    if (input.justPressed('jump')) this.press();
    return true;
  }

  /** The use button. True if it was the list's or a tab's. */
  press(): boolean {
    const at = this.current();
    if (at) {
      at.click();
      return true;
    }
    if (this.showing === 'map') return false;
    this.light(this.firstInSight());
    return true;
  }

  /** The map's pointer is at `(px, py)`, in its CSS pixels: the tab there, lit. */
  pointAt(px: number, py: number): HTMLButtonElement | null {
    const wrap = this.host.wrap.getBoundingClientRect();
    const x = px + wrap.left;
    const y = py + wrap.top;
    let under: HTMLButtonElement | null = null;
    for (const tab of [this.tabs.map, this.tabs.list]) {
      const box = tab.getBoundingClientRect();
      const on = x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      if (on) under = tab;
      if (on) tab.dataset.padFocus = 'true';
      else if (tab !== this.lit) delete tab.dataset.padFocus;
    }
    return under;
  }

  light(at: HTMLElement | null): void {
    if (this.lit !== at) {
      if (this.lit) {
        delete this.lit.dataset.padFocus;
        if (document.activeElement === this.lit) this.lit.blur();
      }
      this.lit = at;
    }
    if (!at) return;
    at.dataset.padFocus = 'true';
    if (document.activeElement !== at) at.focus({ preventScroll: true });
    if (this.scroller.contains(at)) at.scrollIntoView({ block: 'nearest' });
  }

  /** What is lit, or what the browser's own Tab key has come to. */
  private current(): HTMLElement | null {
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && active !== this.lit && (this.bar.contains(active) || this.root.contains(active))) this.light(active);
    return this.lit;
  }

  private firstInSight(): HTMLElement | null {
    const top = this.head.getBoundingClientRect().bottom;
    return (this.rows.find((row) => row.button.getBoundingClientRect().top >= top) ?? this.rows[0])?.button ?? null;
  }

  private step(x: number, y: number, dt: number): readonly [number, number] {
    const across = Math.abs(x) >= Math.abs(y);
    const dx = across && Math.abs(x) >= PUSH ? Math.sign(x) : 0;
    const dy = !across && Math.abs(y) >= PUSH ? Math.sign(y) : 0;
    const same = dx === this.pushedX && dy === this.pushedY;
    this.pushedX = dx;
    this.pushedY = dy;
    this.repeatIn -= dt;
    if (same && this.repeatIn > 0) return [0, 0];
    this.repeatIn = same ? NEXT_REPEAT : FIRST_REPEAT;
    return [dx, dy];
  }

  // --------------------------------------------------------------- the glide

  private start(glide: Glide): void {
    const turning = this.glide !== null;
    this.glide = glide;
    const easing = this.still ? 'linear' : glide.easing();
    for (const each of this.moving) {
      each.effect?.updateTiming({ easing, duration: this.still ? FADE_MS : glide.ms });
      // A fade runs backwards the way it came; a glide says in its easing where it starts and ends.
      if (this.still) {
        if (!turning) each.currentTime = glide.from * FADE_MS;
        each.playbackRate = glide.to === 1 ? 1 : -1;
      } else each.currentTime = 0;
      each.play();
    }
    const first = this.moving[0];
    if (first) {
      first.onfinish = () => {
        this.stop();
        this.settle();
      };
    }
  }

  private stop(): void {
    this.glide = null;
    for (const each of this.moving) {
      each.onfinish = null;
      each.cancel();
    }
    this.moving = [];
  }

  /** The end of a glide. The canvas takes the markers back, or the list is all there is. */
  private settle(): void {
    if (this.showing === 'map') this.host.lift(false);
    this.settled();
    if (this.showing === 'list' && this.lightOnLanding) this.light(this.lit ?? this.firstInSight());
    this.lightOnLanding = false;
  }

  /** Everything where it belongs, with nothing moving. */
  private settled(): void {
    const list = this.showing === 'list';
    this.root.hidden = !list;
    delete this.root.dataset.gliding;
    this.host.root.dataset.view = this.showing;
    for (const row of this.rows) {
      if (list && !row.listInk) this.inkForList(row);
      row.mapInk.remove();
    }
    this.say();
  }

  /** Reduced motion: the map for the list, faded, with nothing travelling. */
  private fades(): Animation[] {
    return [fade(this.root, 0, 1), fade(this.host.canvas, 1, 0), fade(this.host.compass, 1, 0)];
  }

  private moves(): Animation[] {
    const wrap = this.host.wrap.getBoundingClientRect();
    const markers = new Map(this.host.markers().map((each) => [each.id, each]));
    for (const row of this.rows) {
      const lines = markers.get(row.id)?.label?.lines;
      if (lines) spell(row, lines);
    }
    // Everything measured first, then everything painted and set going.
    const rest = this.rows.map((row) => ({
      row,
      picture: row.picture.getBoundingClientRect(),
      lines: row.lines.map((line) => line.getBoundingClientRect()),
    }));
    const letters = lettering(this.rows[0]?.words ?? this.root);
    const list: Animation[] = [fade(this.host.canvas, 1, 0), fade(this.host.compass, 1, 0), fade(this.head, 0, 1)];
    for (const { row, picture, lines } of rest) {
      const marker = markers.get(row.id);
      list.push(fade(row.card, 0, 1));
      if (!marker) {
        // Gone from the park since the list was made.
        list.push(fade(row.picture, 0, 1), fade(row.words, 0, 1));
        continue;
      }
      const box = broughtToTheEdge(marker.box, wrap.width, wrap.height);
      const scale = Math.max(box.right - box.left, box.bottom - box.top) / picture.width;
      const dx = wrap.left + (box.left + box.right) / 2 - (picture.left + picture.width / 2);
      const dy = wrap.top + (box.top + box.bottom) / 2 - (picture.top + picture.height / 2);
      list.push(move(row.picture, dx, dy, scale));
      this.inkForMap(row, scale);
      if (!row.listInk) this.inkForList(row);
      // The thicker line of the two is behind, and is what fades: the picture itself never does.
      const [thick, thin] = scale < 1 ? [row.mapInk, row.listInk] : [row.listInk, row.mapInk];
      if (thick && thin) {
        row.picture.append(thick, thin);
        list.push(scale < 1 ? fade(thick, 1, 0) : fade(thick, 0, 1));
      }
      const label = marker.label ?? {
        lines: [],
        px: (box.left + box.right) / 2,
        py: box.bottom,
        size: uiUnitPx(),
        lineHeight: 0,
      };
      const mapLetters = letterTop(label.size);
      lines.forEach((line, i) => {
        const element = row.lines[i];
        if (!element) return;
        const small = label.size / letters.size;
        const left = wrap.left + label.px - (line.width * small) / 2;
        // Baseline on baseline: the two are measured from different tops.
        const top = wrap.top + label.py + i * label.lineHeight + mapLetters - small * letters.baseline(line.height);
        list.push(move(element, left - line.left, top - line.top, small));
      });
      if (!marker.label) list.push(fade(row.words, 0, 1));
    }
    return list;
  }

  // ----------------------------------------------------------------- the rows

  /** Every attraction the map has, A to Z. Made again only when they are not the same ones. */
  private fill(): void {
    const markers = sortedByName(this.host.markers());
    if (markers.length === this.rows.length && markers.every((each, i) => each.id === this.rows[i]?.id && each.name === this.rows[i]?.name)) return;
    this.rows = markers.map((marker) => this.row(marker));
    this.scroller.replaceChildren(...this.rows.map((row) => row.button));
  }

  private row(marker: MapMarker): Row {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'parkmap-row';
    button.dataset.id = marker.id;
    button.setAttribute('aria-label', marker.name);
    const card = document.createElement('span');
    card.className = 'parkmap-row-card';
    const picture = document.createElement('span');
    picture.className = 'parkmap-row-picture';
    const words = document.createElement('span');
    words.className = 'parkmap-row-name';
    button.append(card, picture, words);
    const row: Row = { id: marker.id, name: marker.name, button, card, picture, words, lines: [], icon: marker.picture, listInk: null, mapInk: document.createElement('canvas') };
    spell(row, marker.label?.lines ?? [marker.name]);
    button.addEventListener('click', (event) => {
      if (event.detail > 0) button.blur();
      const at = picture.getBoundingClientRect();
      this.host.pick(marker.id, Math.max(at.right, button.getBoundingClientRect().left + button.clientWidth / 2), at.top + at.height / 2);
    });
    return row;
  }

  private inkForList(row: Row): void {
    row.listInk = document.createElement('canvas');
    this.ink(row, row.listInk, mapIconLinePx());
    row.picture.append(row.listInk);
  }

  private inkForMap(row: Row, scale: number): void {
    this.ink(row, row.mapInk, mapIconLinePx() / scale);
  }

  /** Paints a row's picture into `canvas`, its line `line` thick, and stands it on the row's square. */
  private ink(row: Row, canvas: HTMLCanvasElement, line: number): void {
    const side = PICTURE_REM * uiUnitPx();
    this.side = side;
    const { width, height } = row.icon?.canvas ?? { width: 1, height: 1 };
    const fit = side / Math.max(width, height);
    const [w, h] = [width * fit, height * fit];
    const pad = Math.ceil(line) + 1;
    canvas.width = Math.ceil((w + pad * 2) * SHARPNESS);
    canvas.height = Math.ceil((h + pad * 2) * SHARPNESS);
    canvas.style.width = `${canvas.width / SHARPNESS}px`;
    canvas.style.height = `${canvas.height / SHARPNESS}px`;
    canvas.style.left = `${(side - w) / 2 - pad}px`;
    canvas.style.top = `${(side - h) / 2 - pad}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(SHARPNESS, SHARPNESS);
    ctx.imageSmoothingQuality = 'high';
    if (row.icon) new OutlinedPicture(row.icon.canvas).draw(ctx, pad, pad, w, h, line);
    else this.host.drawFallback(ctx, row.id, pad + side / 2, pad + side / 2, side);
  }

  private tab(tab: MapTab, words: string, icon: IconName): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = `parkmap-tab-${tab}-${count}`;
    button.className = 'parkmap-tab';
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-label', words);
    button.append(iconEl(icon), words);
    if (!isTouchDevice()) button.insertAdjacentHTML('beforeend', chipKeyHtml('F', SECOND_PAD_BUTTON_LABEL));
    button.addEventListener('click', (event) => {
      const byKeys = event.detail === 0;
      if (!byKeys) button.blur();
      this.show(tab, byKeys);
      // On to the map's own pointer, or to the list's first row as it lands.
      if (byKeys) this.light(null);
    });
    return button;
  }

  private say(): void {
    for (const tab of ['map', 'list'] as const) this.tabs[tab].setAttribute('aria-selected', String(tab === this.showing));
  }
}

/** `.parkmap-row-picture`'s side. */
const PICTURE_REM = 3;

/** Nothing travels: she has asked for calm, or the browser is too old to be told a glide. */
function isStill(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches || !CSS.supports('animation-timing-function', 'linear(0, 1)');
}

const TIMING: KeyframeAnimationOptions = { duration: 1, fill: 'both' };

function fade(element: HTMLElement, map: number, list: number): Animation {
  return paused(element.animate([{ opacity: map }, { opacity: list }], TIMING));
}

function move(element: HTMLElement, dx: number, dy: number, scale: number): Animation {
  return paused(element.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${scale})` }, { transform: 'none' }], TIMING));
}

function paused(animation: Animation): Animation {
  animation.pause();
  return animation;
}

/** The name's words as the map breaks them, a piece each, so each can go its own way. */
function spell(row: Row, lines: readonly string[]): void {
  if (row.lines.length === lines.length && row.lines.every((line, i) => line.textContent === lines[i])) return;
  row.lines = lines.map((line) => {
    const piece = document.createElement('span');
    piece.textContent = line;
    return piece;
  });
  row.words.replaceChildren(...row.lines.flatMap((piece, i) => (i === 0 ? [piece] : [' ', piece])));
}

/** A box off the map, brought in to just past its edge on the side it is on. */
export function broughtToTheEdge(box: MapBox, width: number, height: number): MapBox {
  if (box.right > 0 && box.left < width && box.bottom > 0 && box.top < height) return box;
  const [w, h] = [box.right - box.left, box.bottom - box.top];
  const dx = (box.left + box.right - width) / 2;
  const dy = (box.top + box.bottom - height) / 2;
  const share = Math.min(1, (width / 2 + w) / Math.abs(dx), (height / 2 + h) / Math.abs(dy));
  const x = width / 2 + dx * share;
  const y = height / 2 + dy * share;
  return { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
}

const measure = document.createElement('canvas').getContext('2d');

/** From the top a canvas writes from (`textBaseline = 'top'`) down to the letters' own line. */
function letterTop(size: number): number {
  if (!measure) return size;
  measure.font = mapLabelFont(size);
  measure.textBaseline = 'alphabetic';
  const above = measure.measureText('M').fontBoundingBoxAscent;
  measure.textBaseline = 'top';
  return above - measure.measureText('M').fontBoundingBoxAscent;
}

/** The page's lettering in `element`: its size, and how far down a line that tall the letters stand. */
function lettering(element: HTMLElement): { size: number; baseline(height: number): number } {
  const size = Number.parseFloat(getComputedStyle(element).fontSize);
  if (!measure) return { size, baseline: () => size };
  measure.font = mapLabelFont(size);
  measure.textBaseline = 'alphabetic';
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = measure.measureText('M');
  return { size, baseline: (height) => (height - up - down) / 2 + up };
}
