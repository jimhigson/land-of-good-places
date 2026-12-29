import { Vector3 } from 'three';

/** How far `point` is from the line between `from` and `to`, metres. */
export function besideLine(point: Readonly<Vector3>, from: Readonly<Vector3>, to: Readonly<Vector3>): number {
  const line = LINE.subVectors(to, from);
  const share = Math.min(1, Math.max(0, POINT.subVectors(point, from).dot(line) / Math.max(1e-9, line.lengthSq())));
  return POINT.copy(from).addScaledVector(line, share).distanceTo(point);
}

const LINE = /* @__PURE__ */ new Vector3();
const POINT = /* @__PURE__ */ new Vector3();
