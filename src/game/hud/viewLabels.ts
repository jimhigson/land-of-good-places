import { Vector3, type Camera, type Sprite } from 'three';
import type { Player } from '../../entities/Player';
import type { LabelManager, LabelView, ManagedLabel } from '../../ui/LabelManager';
import { NameLabel } from '../../ui/NameLabel';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { PlayerSessions } from '../session/PlayerSessions';
import type { GameViews } from '../views/GameViews';
import type { RenderView } from '../views/RenderView';
import type { ViewRect } from '../views/ViewLayout';
import type { ViewScope } from '../views/viewScope';
import { nameLift } from './namesApart';

/** A picture as the label manager is handed it. One is kept for each slot: the frame makes none. */
interface SlotView {
  camera: Camera;
  width: number;
  height: number;
  slot: number;
}

/**
 * **Every label over the park, fitted to each picture of it in turn.** Jim,
 * 1 Jan 2027: *"if player 1 zooms, their name tag gets bigger or smaller in
 * player 2's view - these should not be real-world models but view-dependent
 * labels, so both can show them at their own size"*.
 *
 * A label is a sprite in the one scene, and its owner sizes it so that it is
 * a fixed size **on the screen**, for a camera. With one picture that camera
 * is the one that draws it. With two, every owner still sizes for player
 * one's follow camera (and a child's own name for her own), so her zoom
 * showed as the labels swelling and shrinking in the other half.
 *
 * So, with two players, each picture is given the labels at its own size:
 *
 * - **A player's own name** is sized and allowed by each picture's own
 *   follow camera (`NameLabel.fitView`, the sum one player's camera
 *   always did for her), so it is the same size in both halves
 *   whatever either zoom is, and it is there in any half she is in.
 * - **Every other label** (a crowd child's name, a building's sign, somebody
 *   talking) was sized by its owner for player one's follow camera: for a
 *   picture through another follow camera it is scaled by how much more of
 *   the world a pixel of that picture covers. What its owner decided stays
 *   the owner's: whether it wants to be up at all, and where it is.
 * - **Somebody talking** (`SpeechBubble`) is asked of each picture's own
 *   follow camera instead: is its speaker in that shot and near, how big, and
 *   kept whole inside that picture's edges (`SpeechBubble.fitView`). So what
 *   is said to one child is up in her half, at her size, wherever the other
 *   child is; and it is in the other's too where she can see the speaker.
 * - **A building's name** over its door (`NameLabel.place`) likewise: up in
 *   the picture of a child whose camera is near it, though player one is
 *   indoors or at the far end of the park.
 * - **Which are drawn** is decided for each picture separately
 *   (`LabelManager.resolve` once for each, `apply` as each is drawn).
 *
 * {@link resolve} is the frame's (after every system has moved, before the
 * draw); as a {@link ViewScope} it puts each picture's sizes and verdicts in
 * the scene just before that picture is drawn, and the first picture's back
 * after the last.
 */
export class ViewLabels implements ViewScope {
  private readonly labels: LabelManager;
  private readonly sessions: PlayerSessions;
  private readonly views: GameViews;
  /** Each player's own name, to be left out of {@link others}. */
  private readonly own = new Set<ManagedLabel>();
  /** Every other label's sprite, and the size its owner gave it this frame. */
  private readonly others: Sprite[] = [];
  private readonly base: number[] = [];
  /** Everybody talking: asked of each picture's own camera, not scaled from player one's. */
  private readonly bubbles: SpeechBubble[] = [];
  /** Each building's name over its door: up where each picture's own camera is near it (`NameLabel.place`). */
  private readonly places: NameLabel[] = [];
  private readonly slots: SlotView[] = [];
  private entered = false;
  /**
   * How far the other child's name is raised in each picture, metres, so that
   * both names are read where one would lie on the other (`namesApart.ts`),
   * and whose name that is. {@link lifted} is the picture whose raise is in
   * the scene now, or -1; {@link liftedTo} the height it was left at.
   */
  private readonly lifts: number[] = [];
  private readonly raised: (Player | null)[] = [];
  private lifted = -1;
  private liftedTo = 0;

  constructor(labels: LabelManager, sessions: PlayerSessions, views: GameViews) {
    this.labels = labels;
    this.sessions = sessions;
    this.views = views;
    for (const session of sessions.all) this.own.add(session.player.label);
  }

  /**
   * This frame's labels: which are drawn in each picture, and how big. After
   * everything has moved and every camera is where it will draw from.
   * `dt` is the frame's real length.
   */
  resolve(dt: number): void {
    const { labels, views, sessions } = this;
    // What every owner left: the size to scale from, for this frame.
    const { others, base, bubbles, places } = this;
    others.length = 0;
    base.length = 0;
    bubbles.length = 0;
    places.length = 0;
    for (const { label } of labels.states) {
      if (this.own.has(label)) continue;
      if (label instanceof SpeechBubble) {
        label.keep();
        bubbles.push(label);
        continue;
      }
      if (label instanceof NameLabel && label.place) {
        places.push(label);
        continue;
      }
      const sprite = (label as { sprite?: Sprite }).sprite;
      if (!sprite?.isSprite) continue;
      others.push(sprite);
      base.push(sprite.scale.x, sprite.scale.y);
    }
    // Last frame's raise, if her name's owner has not written its height afresh since (the park standing still).
    this.raise(-1);
    for (let slot = 0; slot < views.count; slot += 1) {
      const view = views.at(slot);
      this.fit(view);
      const shown = this.slotView(slot, view.camera, view.rect);
      // Her own name whole in her own picture; in one picture of them both, each of theirs.
      if (views.count === 1) for (const session of sessions.all) session.player.keepNameInView(shown);
      else sessions.at(slot)?.player.keepNameInView(shown);
      // Both names read: in her own picture the other child's goes over hers; in one picture of both, player two's over player one's.
      const own = sessions.at(slot)?.player;
      const other = sessions.at(views.count === 1 ? 1 : 1 - slot)?.player ?? null;
      this.raised[slot] = other;
      this.lifts[slot] = own && other && own !== other ? nameLift(shown, own, other) : 0;
      this.raise(slot);
      labels.resolve(shown, dt);
    }
    if (views.count > 1) this.fit(views.at(0));
    this.raise(0);
  }

  enter(_index: number, view: RenderView): void {
    this.entered = true;
    this.fit(view);
    this.raise(view.index);
    this.labels.apply(view.index);
  }

  leave(): void {
    if (!this.entered) return;
    this.entered = false;
    this.fit(this.views.at(0));
    this.raise(0);
    this.labels.apply(0);
  }

  /** Puts picture `slot`'s raise of the other child's name in the scene in place of whichever was there; -1 for none. */
  private raise(slot: number): void {
    const { lifted } = this;
    if (lifted === slot) return;
    const was = lifted >= 0 ? this.raised[lifted] : null;
    // Only if it is where this left it: its owner writes its height afresh each frame the park runs.
    if (was && this.lifts[lifted] && was.label.sprite.position.y === this.liftedTo) was.label.sprite.position.y -= this.lifts[lifted]!;
    this.lifted = slot;
    const now = slot >= 0 ? this.raised[slot] : null;
    if (!now || !this.lifts[slot]) return;
    now.label.sprite.position.y += this.lifts[slot]!;
    this.liftedTo = now.label.sprite.position.y;
  }

  /** Every label at the size `view`'s picture wants it. */
  private fit(view: RenderView): void {
    const { follow } = view;
    const perPixel = follow.worldUnitsPerPixel;
    for (const session of this.sessions.all) fitName(session.player, perPixel, follow.focusPoint);
    // Sized for player one's follow camera by their owners: 1 for her own picture.
    const scale = perPixel / this.sessions.first.camera.worldUnitsPerPixel;
    const { others, base } = this;
    for (let i = 0; i < others.length; i += 1) others[i]!.scale.set(base[2 * i]! * scale, base[2 * i + 1]! * scale, 1);
    // Through a camera that is not a follow camera (a stall's, a ride's), a bubble is as its owner left it.
    const own = view.ownCamera ? null : follow;
    const { bubbles } = this;
    for (let i = 0; i < bubbles.length; i += 1) bubbles[i]!.fitView(own, scale);
    const { places } = this;
    for (let i = 0; i < places.length; i += 1) {
      const place = places[i]!;
      place.fitPlace(perPixel, place.sprite.getWorldPosition(_at).distanceTo(follow.focusPoint));
    }
  }

  private slotView(slot: number, camera: Camera, rect: ViewRect): LabelView {
    const view = (this.slots[slot] ??= { camera, width: 1, height: 1, slot });
    view.camera = camera;
    view.width = rect.width;
    view.height = rect.height;
    return view;
  }
}

/** A player's name at the size one picture wants it, and wanted there only where that picture's camera is looking near her. */
function fitName(player: Player, worldUnitsPerPixel: number, focus: Player['position']): void {
  player.label.fitView(worldUnitsPerPixel, focus.distanceTo(player.position));
}

const _at = /* @__PURE__ */ new Vector3();

const _one: SlotView = { camera: null as unknown as Camera, width: 1, height: 1, slot: 0 };

/**
 * **One player's labels**, as the frame has always decided them: her name
 * kept whole in her picture, then which labels are drawn, against the camera
 * about to draw and the part of the canvas it has (the whole of it).
 */
export function resolveLabels(labels: LabelManager, player: Player, camera: Camera, rect: ViewRect, dt: number): void {
  _one.camera = camera;
  _one.width = rect.width;
  _one.height = rect.height;
  player.keepNameInView(_one);
  labels.resolve(_one, dt);
}
