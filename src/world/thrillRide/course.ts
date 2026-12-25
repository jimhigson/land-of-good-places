import { Matrix4, Vector3 } from 'three';
import type { CircuitPoint } from './circuit';
import type { CoursePose, RideCourse } from './types';

const _t = /* @__PURE__ */ new Vector3();
const _u = /* @__PURE__ */ new Vector3();
const _r = /* @__PURE__ */ new Vector3();
const _m = /* @__PURE__ */ new Matrix4();

const mix = (a: number, b: number, u: number): number => a + (b - a) * u;

/** A circuit as something that can be ridden: its evenly spaced points, `length` metres round, joined up. */
export function courseOf(circuit: readonly CircuitPoint[], length: number): RideCourse {
  const count = circuit.length;
  const step = length / count;
  const last = circuit[count - 1]!;
  const seconds = last.time + step / last.v;
  const found = { a: circuit[0]!, b: circuit[0]!, u: 0 };
  const around = (distance: number): typeof found => {
    const at = (((distance / step) % count) + count) % count;
    const i = Math.min(count - 1, Math.floor(at));
    found.a = circuit[i]!;
    found.b = circuit[(i + 1) % count]!;
    found.u = at - i;
    return found;
  };
  return {
    length,
    seconds,
    distanceAt(time) {
      if (time <= 0) return 0;
      if (time >= seconds) return length;
      let lo = 0;
      let hi = count - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (circuit[mid]!.time <= time) lo = mid;
        else hi = mid - 1;
      }
      const from = circuit[lo]!;
      const to = lo + 1 < count ? circuit[lo + 1]!.time : seconds;
      return from.s + (step * (time - from.time)) / (to - from.time);
    },
    speedAt(distance) {
      const { a, b, u } = around(distance);
      return mix(a.v, b.v, u);
    },
    poseAt(distance: number, into: CoursePose) {
      const { a, b, u } = around(distance);
      into.position.set(mix(a.p[0], b.p[0], u), mix(a.p[1], b.p[1], u), mix(a.p[2], b.p[2], u));
      _t.set(mix(a.t[0], b.t[0], u), mix(a.t[1], b.t[1], u), mix(a.t[2], b.t[2], u)).normalize();
      _u.set(mix(a.up[0], b.up[0], u), mix(a.up[1], b.up[1], u), mix(a.up[2], b.up[2], u));
      _r.crossVectors(_u, _t).normalize();
      _u.crossVectors(_t, _r);
      into.turn.setFromRotationMatrix(_m.makeBasis(_r, _u, _t));
    },
  };
}
