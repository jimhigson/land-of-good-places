import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { IsoCamera } from '../core/IsoCamera';
import { hexToCss, PALETTE } from '../core/palette';
import { minTextPx } from '../core/uiScale';
import {
  measureSprite,
  type ContentBox,
  type LabelIdentity,
  type LabelView,
  type ManagedLabel,
  type ScreenRect,
} from './LabelManager';
import { notToon } from '../art/style/notToon';

/**
 * The little speech bubble a chatting child gets over their head (see
 * GAME_DESIGN.md, "Chatting (27 July 2026)", and the chat block in
 * `entities/npc/wanderDriver.ts`).
 *
 * Deliberately built the same way as `NameLabel` — a screen-constant sprite
 * with a canvas texture — rather than sharing that class outright, because a
 * bubble needs a rebuilt-every-line canvas sized for wrapped text and a
 * little tail pointing down at the speaker, neither of which a name pill
 * needs. Same look and feel (rounded pill, soft ink text, a coloured rim), so
 * it reads as the same game rather than a second UI idiom.
 *
 * **Screen-space clamped** (QA on #280, PR #280 round 2): a bubble pinned in
 * world space near its speaker can, on a narrow enough screen, project
 * partly or wholly off the visible frustum — the receptionist's own greeting
 * did exactly this on a 390×844 portrait phone, clipped and unreadable. The
 * clamp is applied every call via `IsoCamera.clampToFrustum` — see that
 * method's own doc for why the camera owns the screen axes rather than this
 * class reconstructing them.
 *
 * **A bubble is never drawn away from its speaker** (issue #415). Two things
 * make that true, and both had to be fixed:
 *
 * 1. **{@link anchorAt} owns the anchor, not `sprite.position`.** The sprite's
 *    position is a *derived* value that {@link updateScreenSize} overwrites
 *    with the clamped point every frame. The anchor used to be read back off
 *    it, which worked only for callers that rewrote it every frame; `Hotel`
 *    sets its receptionist's bubble once, at dressing time, so the first
 *    clamped frame ate her anchor and she never got it back. One field, one
 *    owner, and the sprite's own position is nobody's input.
 * 2. **An off-screen speaker's bubble hides rather than sliding.** The clamp
 *    has no idea whether the speaker is in shot; asked to bring back a bubble
 *    belonging to a child 6.8 m off the side of the screen, it did, and drew
 *    "I'm going to The Castle" over empty railway. `IsoCamera.isOnScreen` is
 *    the gate. With the anchor in shot the clamp can shift a bubble by at most
 *    its own half-extents, so it still reads as that child's.
 *
 * **It does not decide whether it is drawn** — it says whether it wants to be,
 * and a `LabelManager` it is registered with grants the frame or not (see
 * `ui/LabelManager.ts`). `sprite.visible` is therefore the *outcome*: what was
 * actually drawn, which is what the checks read.
 *
 * **Depth-tested, unless its speaker asks for it drawn over the scenery**
 * ({@link SpeechBubbleOptions.overScenery}; `docs/design/LABELS.md`, "Drawn
 * over the scenery"). The bubble is a camera-facing quad at its speaker's
 * head, and by default its material is depth-tested like the rest of the
 * world, so scenery nearer the camera than the quad cuts it. This class is the
 * one owner of that choice: a speaker passes the option, and nobody touches
 * the material from outside.
 */

/** How a bubble is drawn among the scenery — see the class doc. */
export interface SpeechBubbleOptions {
  /**
   * Drawn whole over the scenery: the material skips the depth test, so
   * nothing nearer the camera cuts a bubble the label manager has granted.
   * For a speaker whose bubble's quad reaches back into the furniture round
   * her — LABELS.md lists who, and why. Off by default.
   */
  readonly overScenery?: boolean;
}

/** Beyond this many metres from the camera a bubble is not worth drawing. */
const BUBBLE_MAX_DISTANCE = 40;

const CANVAS_WIDTH = 512;
/** Font size the line is painted at inside the canvas. The bubble is then
 *  scaled on screen so this lands on the TEXT RULE's minimum — see
 *  {@link SpeechBubble.updateScreenSize}. */
const FONT_PX = 44;
const FONT = `bold ${FONT_PX}px "Trebuchet MS", "Segoe UI", sans-serif`;
const PADDING_X = 40;
const LINE_HEIGHT = 54;
const TAIL_HEIGHT = 28;

/** Screen-space breathing room the clamp leaves past a bubble's own edge —
 *  a phone's bezel/safe-area inset, not just the mathematical frustum edge.
 *  Exported because it is the exact slack `check:speech-bubbles` must allow a
 *  bubble beyond its own half-width before calling it adrift. */
export const BUBBLE_EDGE_MARGIN_PX = 12;

// Scratch for `getWorldPosition` in `updateScreenSize` — read immediately,
// never stored, so safe to share across every bubble's own call.
const SCRATCH_ANCHOR = new Vector3();

export class SpeechBubble implements ManagedLabel {
  readonly sprite: Sprite;
  /** `item` is writable: a bubble that hops between exhibits says whose it is each time. */
  readonly identity: LabelIdentity;

  /** Its own wish to be drawn: there is text, and the speaker is near and in shot. */
  private wanted = false;
  /** The manager's verdict for this frame. */
  private granted = false;
  /** Where the pill and tail are painted on the current canvas. */
  private box: ContentBox = { x0: 0, y0: 0, x1: 1, y1: 1 };

  private texture: CanvasTexture | null = null;
  private readonly material: SpriteMaterial;
  private aspect = 512 / 220;
  /** Canvas height of the current bubble: a one-line bubble is shorter than a
   *  two-line one, and the on-screen size is derived from it so the *text*
   *  ends up the same size either way. */
  private canvasHeight = 220;
  private currentText: string | null = null;

  private readonly accent: number;

  /** Where the tail points: directly over the speaker's head, in the parent's
   *  local space. See the class doc — this, never `sprite.position`, is the
   *  anchor, because the sprite's position is written by the clamp. */
  private readonly anchorLocal = new Vector3();

  constructor(identity: LabelIdentity, accent: number = PALETTE.markerSky, options: SpeechBubbleOptions = {}) {
    this.identity = identity;
    this.accent = accent;
    this.material = notToon('picture', new SpriteMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: options.overScenery !== true,
      toneMapped: false,
      fog: false,
    }));
    this.sprite = new Sprite(this.material);
    this.sprite.name = 'speech-bubble';
    this.sprite.renderOrder = 11;
    this.sprite.visible = false;
  }

  /** `null` hides the bubble. Rebuilds the texture only when the text changes. */
  setText(text: string | null): void {
    if (text === this.currentText) return;
    this.currentText = text;

    if (!text) {
      this.setWanted(false);
      return;
    }

    const previous = this.texture;
    const drawn = drawBubble(text, this.accent);
    this.texture = drawn.texture;
    this.box = drawn.box;
    this.material.map = this.texture;
    this.material.needsUpdate = true;
    this.canvasHeight = this.texture.image.height;
    this.aspect = this.texture.image.width / this.canvasHeight;
    previous?.dispose();
    // Wanted from now; `updateScreenSize` settles where, and the manager whether.
    this.wanted = true;
  }

  /** Where the pill and tail are painted on the current canvas — read by `check:labels`. */
  get contentBox(): ContentBox {
    return this.box;
  }

  measure(view: LabelView, out: ScreenRect): boolean {
    if (!this.wanted || !this.currentText) return false;
    return measureSprite(this.sprite, this.box, view, out);
  }

  grant(shown: boolean): void {
    this.granted = shown;
    this.sprite.visible = this.wanted && shown;
  }

  private setWanted(wanted: boolean): void {
    this.wanted = wanted;
    this.sprite.visible = wanted && this.granted;
  }

  /**
   * Same screen-constant-size trick as `NameLabel.updateScreenSize`, and the
   * same TEXT RULE arithmetic: the bubble is drawn on screen at whatever
   * height makes its {@link FONT_PX} line land exactly on `minTextPx()`. It
   * used to be a flat 30px tall for the *whole* canvas, which left the words
   * themselves around 10px — the smallest text in the game.
   *
   * `camera` is also where the bubble is put on the screen — see the class
   * doc, `IsoCamera.isOnScreen` and `IsoCamera.clampToFrustum`. Both are
   * worked out fresh from {@link anchorAt}'s anchor every call, never from
   * where the sprite ended up last frame, so nothing accumulates.
   */
  updateScreenSize(camera: IsoCamera): void {
    if (!this.currentText) return;
    const parent = this.sprite.parent;
    const anchor = SCRATCH_ANCHOR.copy(this.anchorLocal);
    parent?.updateWorldMatrix(true, false);
    if (parent) anchor.applyMatrix4(parent.matrixWorld);
    const distanceToCamera = anchor.distanceTo(camera.focusPoint);
    if (distanceToCamera > BUBBLE_MAX_DISTANCE) {
      this.setWanted(false);
      return;
    }
    // The speaker is not in shot: hide, rather than let the clamp below tow
    // the bubble back onto the screen and draw it over nobody — issue #415.
    if (!camera.isOnScreen(anchor)) {
      this.setWanted(false);
      return;
    }
    this.setWanted(true);
    const worldUnitsPerPixel = camera.worldUnitsPerPixel;
    const height = worldUnitsPerPixel * this.canvasHeight * (minTextPx() / FONT_PX);
    const width = height * this.aspect;
    this.sprite.scale.set(width, height, 1);

    const clamped = camera.clampToFrustum(anchor, width / 2, height / 2, worldUnitsPerPixel * BUBBLE_EDGE_MARGIN_PX);
    if (parent) parent.worldToLocal(clamped);
    this.sprite.position.copy(clamped);
  }

  /** What its owner left this frame ({@link keep}): wanted or not, how big, and where the clamp put it. */
  private readonly kept = { wanted: false, width: 1, height: 1, position: new Vector3() };

  /**
   * **What its owner decided this frame is kept**, before it is fitted to
   * each picture in turn ({@link fitView}): with two players the owner sized
   * and clamped it for one camera, and that is what the next frame's owner,
   * and a picture drawn through that camera, must find.
   */
  keep(): void {
    const { kept, sprite } = this;
    kept.wanted = this.wanted;
    kept.width = sprite.scale.x;
    kept.height = sprite.scale.y;
    kept.position.copy(sprite.position);
  }

  /**
   * **Fitted to one picture** (two players, `game/hud/viewLabels.ts`): wanted
   * where that picture's camera has its speaker in shot and near, sized so
   * its words are the same size in every picture, and kept whole inside that
   * picture's edges: {@link updateScreenSize} for `camera`, from the anchor.
   * Its owner asked all three of player one's camera alone, so a receptionist
   * talking to the other child, 300 m from player one, was never up at all.
   *
   * `camera` null: a picture through a camera that is not a follow camera (a
   * stall's, a ride's). There it is as its owner left it ({@link keep}),
   * `scale` times the size.
   */
  fitView(camera: IsoCamera | null, scale = 1): void {
    if (camera) {
      this.updateScreenSize(camera);
      return;
    }
    const { kept, sprite } = this;
    this.setWanted(kept.wanted);
    sprite.scale.set(kept.width * scale, kept.height * scale, 1);
    sprite.position.copy(kept.position);
  }

  /**
   * Puts the bubble over its speaker's head, in the parent's local space —
   * the same coordinates a caller used to write into `sprite.position`.
   *
   * Callers must use this rather than touching the sprite: see the class doc,
   * point 1. Cheap enough to call every frame, and safe to call once and
   * never again.
   */
  anchorAt(x: number, y: number, z: number): void {
    this.anchorLocal.set(x, y, z);
    // Kept in step so the bubble is in the right place for the first frame,
    // before `updateScreenSize` has run and derived one.
    this.sprite.position.set(x, y, z);
  }

  /** Where the tail points, in world space — what a check measures against the
   *  speaker. Allocates; not for the frame path. */
  worldAnchor(): Vector3 {
    const anchor = this.anchorLocal.clone();
    const parent = this.sprite.parent;
    if (!parent) return anchor;
    parent.updateWorldMatrix(true, false);
    return anchor.applyMatrix4(parent.matrixWorld);
  }

  dispose(): void {
    this.texture?.dispose();
    this.material.dispose();
  }
}

/** Wraps `text` onto at most two lines at `CANVAS_WIDTH - PADDING_X * 2`. */
function wrap(ctx: CanvasRenderingContext2D, text: string): string[] {
  const maxWidth = CANVAS_WIDTH - PADDING_X * 2;
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawBubble(text: string, accent: number): { texture: CanvasTexture; box: ContentBox } {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');

  ctx.font = FONT;
  const lines = wrap(ctx, text);
  const pillHeight = 34 + lines.length * LINE_HEIGHT;
  const height = pillHeight + TAIL_HEIGHT + 12;

  canvas.width = CANVAS_WIDTH;
  canvas.height = height;
  // The font is reset because resizing the canvas clears all context state.
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let pillWidth = 0;
  for (const line of lines) pillWidth = Math.max(pillWidth, ctx.measureText(line).width);
  pillWidth = Math.min(CANVAS_WIDTH - 16, pillWidth + PADDING_X * 2);
  const pillX = (CANVAS_WIDTH - pillWidth) / 2;
  const pillY = 6;

  // Drop shadow, matching NameLabel's.
  ctx.fillStyle = '#4a3a5233';
  roundedRect(ctx, pillX, pillY + 6, pillWidth, pillHeight, pillHeight / 2);
  ctx.fill();

  ctx.fillStyle = '#fff6ea';
  roundedRect(ctx, pillX, pillY, pillWidth, pillHeight, pillHeight / 2);
  ctx.fill();

  ctx.strokeStyle = hexToCss(accent);
  ctx.lineWidth = 7;
  roundedRect(ctx, pillX + 4, pillY + 4, pillWidth - 8, pillHeight - 8, (pillHeight - 8) / 2);
  ctx.stroke();

  // The tail: a small triangle pointing down from the middle of the pill,
  // towards wherever the speaker's head actually is.
  const tailX = CANVAS_WIDTH / 2;
  const tailTop = pillY + pillHeight - 6;
  ctx.fillStyle = '#fff6ea';
  ctx.beginPath();
  ctx.moveTo(tailX - 16, tailTop);
  ctx.lineTo(tailX + 16, tailTop);
  ctx.lineTo(tailX, tailTop + TAIL_HEIGHT);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = hexToCss(PALETTE.ink);
  ctx.font = FONT;
  const firstLineY = pillY + 34 + LINE_HEIGHT / 2 - 6;
  lines.forEach((line, i) => {
    ctx.fillText(line, CANVAS_WIDTH / 2, firstLineY + i * LINE_HEIGHT);
  });

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  // The pill, its shadow and its tail, as fractions of the canvas.
  const box: ContentBox = {
    x0: pillX / CANVAS_WIDTH,
    y0: pillY / height,
    x1: (pillX + pillWidth) / CANVAS_WIDTH,
    y1: Math.min(1, (tailTop + TAIL_HEIGHT) / height),
  };
  return { texture, box };
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}
