import { Matrix4, Vector3 } from 'three';
import type { CoursePose, RideCourse } from '../thrillRide/types';
import { FAST_CIRCUIT, FAST_LENGTH, type CircuitPoint } from './circuit';

/** The circuit as something that can be ridden: `circuit.ts`'s points, joined up. */
const COUNT = FAST_CIRCUIT.length;
const STEP = FAST_LENGTH / COUNT;
const LAST = FAST_CIRCUIT[COUNT - 1]!;
const SECONDS = LAST.time + STEP / LAST.v;

const _t = /* @__PURE__ */ new Vector3();
const _u = /* @__PURE__ */ new Vector3();
const _r = /* @__PURE__ */ new Vector3();
const _m = /* @__PURE__ */ new Matrix4();

const mix = (a: number, b: number, u: number): number => a + (b - a) * u;

function around(distance: number): { a: CircuitPoint; b: CircuitPoint; u: number } {
  const at = ((((distance / STEP) % COUNT) + COUNT) % COUNT);
  const i = Math.min(COUNT - 1, Math.floor(at));
  FOUND.a = FAST_CIRCUIT[i]!;
  FOUND.b = FAST_CIRCUIT[(i + 1) % COUNT]!;
  FOUND.u = at - i;
  return FOUND;
}
const FOUND = { a: FAST_CIRCUIT[0]!, b: FAST_CIRCUIT[0]!, u: 0 };

export const FAST_COURSE: RideCourse = {
  length: FAST_LENGTH,
  seconds: SECONDS,
  distanceAt(time) {
    if (time <= 0) return 0;
    if (time >= SECONDS) return FAST_LENGTH;
    let lo = 0;
    let hi = COUNT - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (FAST_CIRCUIT[mid]!.time <= time) lo = mid;
      else hi = mid - 1;
    }
    const from = FAST_CIRCUIT[lo]!;
    const to = lo + 1 < COUNT ? FAST_CIRCUIT[lo + 1]!.time : SECONDS;
    return from.s + (STEP * (time - from.time)) / (to - from.time);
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
