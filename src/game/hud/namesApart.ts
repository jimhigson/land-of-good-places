import { Vector3 } from 'three';
import type { Player } from '../../entities/Player';
import { LABEL_MARGIN_PX, type LabelView, type ScreenRect } from '../../ui/LabelManager';

/**
 * **How far up the screen, in pixels, `other` must go to be read beside
 * `own`**: 0 while the two are clear of each other by `margin`, else what
 * puts `other`'s foot `margin` over `own`'s top.
 */
export function liftToClear(own: Readonly<ScreenRect>, other: Readonly<ScreenRect>, margin: number): number {
  const apart =
    other.right + margin <= own.left || other.left - margin >= own.right || other.bottom + margin <= own.top || other.top - margin >= own.bottom;
  return apart ? 0 : other.bottom + margin - own.top;
}

const _own: ScreenRect = { left: 0, top: 0, right: 0, bottom: 0 };
const _other: ScreenRect = { left: 0, top: 0, right: 0, bottom: 0 };
const _at = /* @__PURE__ */ new Vector3();
const _above = /* @__PURE__ */ new Vector3();

/**
 * **Two players' names, both read** (Jim, 1 Jan 2027, from the review: one
 * child's name hid behind the other's when they stood close). Where `other`'s
 * name would lie on `own`'s in `view`, how many metres up her own body
 * `other`'s must go to sit just over it; 0 where they are clear, or either
 * is not up.
 *
 * Stacked, never put away: a name is how a child finds herself, and the one
 * she finds must not be the one that goes.
 */
export function nameLift(view: LabelView, own: Player, other: Player): number {
  const { sprite } = other.label;
  own.label.sprite.updateWorldMatrix(true, false);
  sprite.updateWorldMatrix(true, false);
  if (!own.label.measure(view, _own) || !other.label.measure(view, _other)) return 0;
  // Three times the margin the labels are told apart by: a pill is drawn a little bigger than it is measured.
  const pixels = liftToClear(_own, _other, LABEL_MARGIN_PX * 3);
  if (pixels <= 0) return 0;
  // A metre up her own body, in pixels of this picture (as `Player.keepNameInView` asks it).
  _at.setFromMatrixPosition(sprite.matrixWorld);
  _above.setFromMatrixColumn(other.group.matrixWorld, 1).normalize().add(_at).project(view.camera);
  const here = _at.project(view.camera).y;
  const dots = ((_above.y - here) * view.height) / 2; // flat-ok: screen heights, not the world
  return dots > 1 ? pixels / dots : 0;
}
