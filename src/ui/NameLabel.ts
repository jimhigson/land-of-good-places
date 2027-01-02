import { Sprite, SpriteMaterial, type CanvasTexture } from 'three';
import {
  NAME_LABEL_CANVAS_HEIGHT,
  NAME_LABEL_FONT_PX,
  nameLabelTexture,
} from '../core/textures';
import { minTextPx } from '../core/uiScale';
import { PALETTE } from '../core/palette';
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
 * How tall the whole pill has to read on screen, in CSS pixels, for the name
 * inside it to be exactly the minimum text size (GAME_DESIGN.md's TEXT RULE).
 *
 * Derived, not chosen: the name is painted at {@link NAME_LABEL_FONT_PX} on a
 * {@link NAME_LABEL_CANVAS_HEIGHT}-tall canvas, so the pill must be that many
 * times taller than the text it contains. It was a flat 34px before, which
 * made the name itself about 13px on screen — under half the minimum.
 *
 * Grows with the root UI scale, like everything else: on a big monitor the
 * name pills grow with the panels.
 */
function labelPixelHeight(): number {
  return minTextPx() * (NAME_LABEL_CANVAS_HEIGHT / NAME_LABEL_FONT_PX);
}

/**
 * Beyond this many metres from the camera, a label hides rather than floats
 * as a huge screen-constant pill over a tiny distant character.
 *
 * Exported so `check:speech-bubbles` can tell a pill that is legitimately away
 * (too far) from one that is stuck down — reading this number rather than
 * keeping a copy of it, which is the fault CLAUDE.md names most often.
 */
export const LABEL_MAX_DISTANCE = 46;

/** The label canvas is 512x160 — kept as a ratio so any target height stays honest. */
const LABEL_ASPECT = 512 / 160;

/** The whole canvas, for a texture that did not say where its pill is. */
const FULL_BOX: ContentBox = { x0: 0, y0: 0, x1: 1, y1: 1 };

/**
 * The floating name pill above a character's head.
 *
 * A {@link Sprite} rather than a plane, so it always squarely faces the camera —
 * including after the player spins the isometric view. `toneMapped` is off and
 * `fog` is off so the label stays crisp and readable at any time of day, which
 * matters more than physical correctness for a UI element.
 *
 * Reusable for any character, not just the player: `updateScreenSize` is the
 * whole contract an NPC label needs, and takes nothing player-specific.
 *
 * **It does not decide whether it is drawn.** It says whether it *wants* to be
 * ({@link updateScreenSize}, {@link withhold}); the owner registers it with a
 * `LabelManager`, which grants it a frame or not — see `ui/LabelManager.ts`.
 * A pill nobody registered is never drawn.
 */
export class NameLabel implements ManagedLabel {
  readonly sprite: Sprite;
  readonly identity: LabelIdentity;

  /** The label's own wish to be drawn — distance, a cap, an owner's say-so. */
  private wanted = false;
  /** The manager's verdict for this frame. */
  private granted = false;
  /** Its owner has said "not this frame" ({@link withhold}) since it was last sized. */
  private withheld = false;

  private texture: CanvasTexture;
  private readonly material: SpriteMaterial;
  private accent: number;
  /** Multiplies {@link labelPixelHeight} — lets a crowd of labels read a
   *  touch *larger* than the player's if a caller ever wants that. Values
   *  below 1 are ignored: the TEXT RULE has no exceptions, so a label may
   *  never be scaled below the minimum readable size. */
  private readonly sizeScale: number;

  constructor(identity: LabelIdentity, name: string, accent: number = PALETTE.markerPink, sizeScale: number = 1) {
    this.identity = identity;
    this.accent = accent;
    this.sizeScale = Math.max(1, sizeScale);
    this.texture = nameLabelTexture(name, accent);
    this.material = notToon('picture', new SpriteMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }));
    this.sprite = new Sprite(this.material);
    this.sprite.name = 'name-label';
    // Real size is set every frame by `updateScreenSize`; this is just a
    // sane default so the label isn't zero-sized for a frame before the first
    // call lands.
    this.sprite.scale.set(1.9, 0.594, 1);
    this.sprite.renderOrder = 10;
    this.sprite.visible = false;
  }

  measure(view: LabelView, out: ScreenRect): boolean {
    if (!this.wanted) return false;
    return measureSprite(this.sprite, this.contentBox, view, out);
  }

  grant(shown: boolean): void {
    this.granted = shown;
    this.sprite.visible = this.wanted && shown;
  }

  /**
   * Wanted at whatever size it already has, for an owner with no camera to
   * size it against (the water fight's "YOU", a fixed scene and a fixed rig).
   */
  want(): void {
    this.wanted = true;
    this.sprite.visible = this.granted;
  }

  /** Not this frame — the owner's own reason (a cap, a ride). Undone by the next {@link updateScreenSize}. */
  withhold(): void {
    this.wanted = false;
    this.withheld = true;
    this.sprite.visible = false;
  }

  /**
   * **The same pill for another picture of the park** (`game/hud/viewLabels.ts`):
   * sized for that picture's camera, and wanted in it where that camera is
   * looking near enough, whatever the camera its owner sized it for is doing.
   * With two players each half has its own camera, and a name sized for one
   * swelled and shrank in the other as that child zoomed (Jim, 1 Jan 2027).
   *
   * What the owner held back stays held back: a ride that puts her name away
   * has put it away in every picture.
   */
  fitView(worldUnitsPerPixel: number, distanceToCamera: number): void {
    if (this.withheld) return;
    this.size(worldUnitsPerPixel, distanceToCamera);
  }

  /**
   * **It is a place's name** (a building's, over its door), not somebody's:
   * with two players it is up in each child's own picture where *her* camera
   * is near it, whatever its owner decided for player one's
   * ({@link fitPlace}). Its owner says so once.
   */
  place = false;

  /**
   * {@link fitView} for a place's name: by where that picture's camera is
   * looking alone. Its owner holds it back while player one is indoors, and
   * sizes it by her camera; neither says anything about the other child's
   * picture, in which she may be standing at its door.
   */
  fitPlace(worldUnitsPerPixel: number, distanceToCamera: number): void {
    this.size(worldUnitsPerPixel, distanceToCamera);
  }

  /** Where the pill is painted on the canvas — read by `check:labels`. */
  get contentBox(): ContentBox {
    return (this.texture.userData['contentBox'] as ContentBox | undefined) ?? FULL_BOX;
  }

  /**
   * Keeps the label a constant size *on screen* rather than a constant size in
   * the world — a fixed world scale is what used to make it shrink to
   * unreadable at max zoom-out and balloon at max zoom-in.
   *
   * `worldUnitsPerPixel` is `IsoCamera.worldUnitsPerPixel` — how many world
   * units one CSS pixel spans at the current zoom. `distanceToCamera` is a
   * straight-line metres figure any caller already has to hand (the player's
   * or an NPC's position, minus the camera's); it is used only for the simple
   * "hide if very far away" check, not for any size falloff.
   */
  updateScreenSize(worldUnitsPerPixel: number, distanceToCamera: number): void {
    this.withheld = false;
    this.size(worldUnitsPerPixel, distanceToCamera);
  }

  private size(worldUnitsPerPixel: number, distanceToCamera: number): void {
    this.wanted = distanceToCamera <= LABEL_MAX_DISTANCE;
    this.sprite.visible = this.wanted && this.granted;
    if (!this.wanted) return;

    const height = worldUnitsPerPixel * labelPixelHeight() * this.sizeScale;
    this.sprite.scale.set(height * LABEL_ASPECT, height, 1);
  }

  /** Rebuilds the pill with a new name (the player can rename themselves). */
  setName(name: string): void {
    const previous = this.texture;
    this.texture = nameLabelTexture(name, this.accent);
    this.material.map = this.texture;
    this.material.needsUpdate = true;
    previous.dispose();
  }

  setAccent(accent: number, name: string): void {
    this.accent = accent;
    this.setName(name);
  }

  dispose(): void {
    this.texture.dispose();
    this.material.dispose();
  }
}
