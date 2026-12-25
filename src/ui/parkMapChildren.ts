import { BatchedSources, FRONT_VIEW, renderModelIcon } from './modelIcon';
import { mapLabelFont, paintMapName } from './parkMapArt';
import { minTextPx, uiUnitPx } from '../core/uiScale';
import { headPortrait, type NpcAvatar } from '../entities/npc/npcAvatar';
import { SPACE_GARDEN, spaceAt } from '../world/spaces';
import type { WebGLRenderer } from 'three';
import type { MapProjection } from './parkMapProjection';

/**
 * **The children on the park map** — Jim, 25 December 2026: *"on the map, show
 * children walking around as a small icon of their faces and when zoomed in
 * enough show a larger icon plus their names"*.
 *
 * Each child of the park's crowd is a picture of her own head, where she is:
 * walking, up a tree, or on the ride that is carrying her. A child who has gone
 * indoors is not in the park, so she is left off until she comes out.
 *
 * `ParkMap` owns the layers and calls this between them: faces go **under** the
 * rides' pictures and names, and a child's name is written only where it is
 * clear of all of those, of the player's marker and of every other child's.
 */

/** One of the park's children, as the map needs her (`NpcCharacter` is one). */
export interface MapChild {
  readonly name: string;
  readonly position: { readonly x: number; readonly z: number };
  readonly avatar: NpcAvatar;
}

/** A rectangle on the canvas, in CSS pixels. */
export interface MapBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** A finished face, or `null` where there is none to draw. */
export type FacePicture = HTMLCanvasElement | null;

/** A face zoomed out, and zoomed in, in `uiUnitPx()` units across. */
const SMALL_FACE = 1.1;
const BIG_FACE = 2.4;

/**
 * The zoom at which faces grow and names appear, and the one at which they go
 * back. Apart, so a hand resting at either never makes them flicker.
 */
export const NAMES_FROM_ZOOM = 2;
export const NAMES_UNTIL_ZOOM = 1.8;

/** How long the growing takes, and a name's fade in, milliseconds. */
const GROW_MS = 180;

/** A child is repainted once she has moved this far across the canvas, CSS pixels. */
const MOVED_PX = 0.5;

/** How much clearer than "not touching" a hidden name's place must be before it comes back, pixels. */
const COME_BACK_CLEARANCE_PX = 6;

/**
 * How long a name that has lost its place waits before it takes another,
 * milliseconds: children passing each other would otherwise have their names
 * hopping round their faces.
 */
const NAME_REST_MS = 1200;

/** Pixels along a face picture's longer side: {@link BIG_FACE} at two device pixels to the CSS pixel. */
const FACE_PX = 112;

/** The white edge round a face, so dark hair reads on the lawn, in picture pixels. */
const RIM_PX = 5;

/** The places a name may go round a face, best first. */
const NAME_SIDES = ['under', 'over', 'right', 'left'] as const;
type NameSide = (typeof NAME_SIDES)[number];

/**
 * How much of a face, from its middle, another child's name must be clear of to
 * be written, and to stay: one walking past behind it does not wipe it.
 */
const FACE_CORE = 0.7;
const FACE_CORE_PASSING = 0.35;

/** A child as she is drawn just now. */
interface Spot {
  readonly child: MapChild;
  /** `undefined` until it has been made. */
  face: FacePicture | undefined;
  /** Out in the park, and on the canvas. */
  shown: boolean;
  px: number;
  py: number;
  nameWidth: number;
  /** Where her name is written, round her face; `null` where it fits nowhere. */
  nameSide: NameSide | null;
  nameAlpha: number;
  /** Milliseconds left before a name that lost its place may take another. */
  nameRest: number;
  readonly nameBox: { left: number; right: number; top: number; bottom: number };
}

export class MapChildren {
  /** In the crowd's own order, which is also who gets her name first. */
  private readonly spots: Spot[];
  /** The same, furthest up the map first: who is painted over whom. */
  private readonly byDepth: Spot[];
  private readonly makeFace: (child: MapChild) => FacePicture;
  private big = false;
  /** 0 small faces, 1 big ones with names. */
  private grown = 0;
  private lastMs = 0;
  private nameSize = 0;
  private canvasWidth = 0;
  private canvasHeight = 0;

  constructor(children: readonly MapChild[], makeFace: (child: MapChild) => FacePicture) {
    this.makeFace = makeFace;
    this.spots = children.map((child) => ({
      child,
      face: undefined,
      shown: false,
      px: 0,
      py: 0,
      nameWidth: 0,
      nameSide: null,
      nameAlpha: 0,
      nameRest: 0,
      nameBox: { left: 0, right: 0, top: 0, bottom: 0 },
    }));
    this.byDepth = [...this.spots];
  }

  /** One job per face, to be made behind a cover — see `thingIcon.ts`'s `queuePictureWarm`. */
  faceJobs(): readonly (() => void)[] {
    return this.spots.map((spot) => () => this.make(spot));
  }

  /** The map is opening: everybody small, with no growing to watch. */
  reset(): void {
    this.big = false;
    this.grown = 0;
  }

  /** A face's size across on the canvas, CSS pixels. */
  get facePx(): number {
    const eased = this.grown * this.grown * (3 - 2 * this.grown);
    return (SMALL_FACE + (BIG_FACE - SMALL_FACE) * eased) * uiUnitPx();
  }

  /**
   * **Where everybody is now.** True when anything about them has changed
   * enough to paint again. `redraw` says the map itself has just been redrawn
   * (panned, zoomed, resized), so every place is worked out afresh.
   */
  follow(projection: MapProjection, zoom: number, nowMs: number, redraw: boolean): boolean {
    const dt = redraw && this.lastMs === 0 ? 0 : Math.min(100, Math.max(0, nowMs - this.lastMs));
    this.lastMs = nowMs;
    this.canvasWidth = projection.canvasWidth;
    this.canvasHeight = projection.canvasHeight;
    // Asked first: a map redrawn every frame (a pinch) still gets its faces.
    let changed = this.makeOneFace() || redraw;

    this.big = zoom >= (this.big ? NAMES_UNTIL_ZOOM : NAMES_FROM_ZOOM);
    const target = this.big ? 1 : 0;
    if (this.grown !== target) {
      const step = dt / GROW_MS;
      this.grown = target > this.grown ? Math.min(1, this.grown + step) : Math.max(0, this.grown - step);
      changed = true;
    }

    const half = this.facePx / 2;
    for (const spot of this.spots) {
      const { x, z } = spot.child.position;
      const [px, py] = projection.toCanvas(x, z);
      const shown =
        spaceAt(x, z) === SPACE_GARDEN &&
        px > -half &&
        py > -half &&
        px < projection.canvasWidth + half &&
        py < projection.canvasHeight + half;
      if (shown !== spot.shown) {
        changed = true;
        spot.nameSide = null;
        spot.nameAlpha = 0;
      } else if (shown && (Math.abs(px - spot.px) >= MOVED_PX || Math.abs(py - spot.py) >= MOVED_PX)) {
        changed = true;
      } else if (!redraw) {
        continue;
      }
      spot.shown = shown;
      spot.px = px;
      spot.py = py;
    }
    if (this.grown > 0) {
      for (const spot of this.spots) {
        if (spot.nameRest > 0) {
          spot.nameRest -= dt;
          if (spot.nameRest <= 0) changed = true;
        }
        if (spot.nameSide === null || spot.nameAlpha >= 1) continue;
        spot.nameAlpha = Math.min(1, spot.nameAlpha + dt / GROW_MS);
        changed = true;
      }
    }
    if (changed) this.sortByDepth();
    return changed;
  }

  /** Everybody's face, for the layer under the rides' pictures and names. */
  paintFaces(ctx: CanvasRenderingContext2D): void {
    const size = this.facePx;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (const { shown, face, px, py } of this.byDepth) {
      if (!shown || !face) continue;
      const fit = size / Math.max(face.width, face.height);
      const w = face.width * fit;
      const h = face.height * fit;
      ctx.drawImage(face, px - w / 2, py - h / 2, w, h);
    }
    ctx.restore();
  }

  /** The names, over everything but the player's marker, wherever each is clear of `taken`. */
  paintNames(ctx: CanvasRenderingContext2D, taken: readonly (readonly MapBox[])[]): void {
    if (this.grown === 0) {
      for (const spot of this.spots) {
        spot.nameRest = 0;
        spot.nameSide = null;
        spot.nameAlpha = 0;
      }
      return;
    }
    const size = minTextPx();
    if (size !== this.nameSize) this.measure(ctx, size);
    for (let i = 0; i < this.spots.length; i += 1) {
      const spot = this.spots[i] as Spot;
      if (!spot.shown || !spot.face) continue;
      const was = spot.nameSide;
      // Where it is already, before anywhere else, so it does not hop about.
      if (was !== null && this.fits(i, was, taken, 0)) continue;
      if (was !== null) spot.nameRest = NAME_REST_MS;
      spot.nameSide = null;
      spot.nameAlpha = 0;
      if (spot.nameRest > 0) continue;
      for (const side of NAME_SIDES) {
        if (!this.fits(i, side, taken, COME_BACK_CLEARANCE_PX)) continue;
        spot.nameSide = side;
        break;
      }
    }
    ctx.save();
    for (const spot of this.spots) {
      if (!spot.shown || spot.nameSide === null) continue;
      const alpha = spot.nameAlpha * this.grown;
      if (alpha <= 0) continue;
      ctx.globalAlpha = alpha;
      paintMapName(ctx, [spot.child.name], (spot.nameBox.left + spot.nameBox.right) / 2, spot.nameBox.top, size, size);
    }
    ctx.restore();
  }

  // -------------------------------------------------------------- internals

  /** Puts `spots[index]`'s name box on `side` of her face, and says whether it is clear there by `pad` pixels. */
  private fits(index: number, side: NameSide, taken: readonly (readonly MapBox[])[], pad: number): boolean {
    const spot = this.spots[index] as Spot;
    const box = spot.nameBox;
    const half = this.facePx / 2;
    const width = spot.nameWidth;
    box.left = side === 'right' ? spot.px + half : side === 'left' ? spot.px - half - width : spot.px - width / 2;
    // Slid along to stay on the map, as the rides' own names are.
    if (side === 'under' || side === 'over') box.left = Math.max(0, Math.min(this.canvasWidth - width, box.left));
    box.right = box.left + width;
    box.top =
      side === 'under' ? spot.py + half : side === 'over' ? spot.py - half - this.nameSize : spot.py - this.nameSize / 2;
    box.bottom = box.top + this.nameSize;
    if (box.left < 0 || box.right > this.canvasWidth || box.top < 0 || box.bottom > this.canvasHeight) return false;
    for (const boxes of taken) for (const other of boxes) if (overlaps(box, other, pad)) return false;
    const core = half * (pad > 0 ? FACE_CORE : FACE_CORE_PASSING);
    for (let i = 0; i < this.spots.length; i += 1) {
      const other = this.spots[i] as Spot;
      if (i === index || !other.shown) continue;
      // Written across somebody else's face, it would read as hers.
      if (
        box.left - pad < other.px + core &&
        box.right + pad > other.px - core &&
        box.top - pad < other.py + core &&
        box.bottom + pad > other.py - core
      ) {
        return false;
      }
      // Of the names, only those before hers: each of them has its place already.
      if (i < index && other.nameSide !== null && overlaps(box, other.nameBox, pad)) return false;
    }
    return true;
  }

  private measure(ctx: CanvasRenderingContext2D, size: number): void {
    ctx.save();
    ctx.font = mapLabelFont(size);
    for (const spot of this.spots) spot.nameWidth = ctx.measureText(spot.child.name).width + 4;
    ctx.restore();
    this.nameSize = size;
  }

  /** At most one a frame, for a map opened before the covers had made them all. */
  private makeOneFace(): boolean {
    for (const spot of this.spots) {
      if (spot.face !== undefined) continue;
      this.make(spot);
      return true;
    }
    return false;
  }

  private make(spot: Spot): void {
    if (spot.face === undefined) spot.face = this.makeFace(spot.child);
  }

  /** An insertion sort: nearly in order already every frame, and it allocates nothing. */
  private sortByDepth(): void {
    const list = this.byDepth;
    for (let i = 1; i < list.length; i += 1) {
      const spot = list[i] as Spot;
      let j = i - 1;
      while (j >= 0 && (list[j] as Spot).py > spot.py) {
        list[j + 1] = list[j] as Spot;
        j -= 1;
      }
      list[j + 1] = spot;
    }
  }
}

function overlaps(a: MapBox, b: MapBox, pad: number): boolean {
  return a.left - pad < b.right && a.right + pad > b.left && a.top - pad < b.bottom && a.bottom + pad > b.top;
}

/**
 * **A child's face, from her own head** (`npcAvatar.ts`'s `headPortrait`), with
 * a white edge round it. Made once and kept: how a child of the crowd looks
 * never changes.
 */
export function childFacePicture(renderer: WebGLRenderer, child: MapChild): FacePicture {
  try {
    const head = headPortrait(child.avatar);
    const icon = renderModelIcon(renderer, head, { size: FACE_PX - RIM_PX * 2, view: FRONT_VIEW, batched: new BatchedSources(head) });
    return icon ? withWhiteEdge(icon.canvas) : null;
  } catch (error) {
    console.error(`Land of Good Places: the map could not draw ${child.name}'s face`, error);
    return null;
  }
}

function withWhiteEdge(picture: HTMLCanvasElement): HTMLCanvasElement {
  const white = canvasLike(picture.width, picture.height);
  white.ctx.drawImage(picture, 0, 0);
  white.ctx.globalCompositeOperation = 'source-in';
  white.ctx.fillStyle = '#fff';
  white.ctx.fillRect(0, 0, picture.width, picture.height);

  const out = canvasLike(picture.width + RIM_PX * 2, picture.height + RIM_PX * 2);
  const steps = 16;
  for (let i = 0; i < steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    out.ctx.drawImage(white.canvas, RIM_PX + Math.cos(angle) * RIM_PX, RIM_PX + Math.sin(angle) * RIM_PX);
  }
  out.ctx.drawImage(picture, RIM_PX, RIM_PX);
  return out.canvas;
}

function canvasLike(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('parkMapChildren: 2D canvas context unavailable');
  return { canvas, ctx };
}
