import { FLUME_CHANNEL_FROM, FLUME_CHANNEL_TO } from './channel';
import { FLUME_CIRCUIT, FLUME_LENGTH } from './circuit';
import { FLUME_CHANNEL_HALF, FLUME_FLOOR } from './dimensions';

/** How far through the trough's floor her feet may sink and still be on it, metres: a body's contact, no more. */
const SINK = 0.12;
const STEP = FLUME_CIRCUIT[1]!.s;

/**
 * **Is she in the trough? The one owner of the question**, for the fall that
 * takes her feet and the logs that wait for her. Her feet are over its floor
 * and no more than `over` metres above it, and between its sides: how far round
 * that is, or null. Under it, beside it or up through it she is not in it
 * (Jim, 27 Dec 2026: jumping under the fall put her on it). `feet` are in the
 * ride's frame; `from`, how far round to begin.
 */
export function inTrough(feet: { readonly x: number; readonly y: number; readonly z: number }, over: number, from = 0): number | null {
  for (let i = 0; i < FLUME_CIRCUIT.length; i += 1) {
    const { s, p, t, up } = FLUME_CIRCUIT[i]!;
    // Past its end it is the pool, until the trough begins again.
    if (s < from || (s > FLUME_CHANNEL_TO && s < FLUME_CHANNEL_FROM + FLUME_LENGTH)) continue;
    const x = feet.x - p[0];
    const y = feet.y - p[1];
    const z = feet.z - p[2];
    if (Math.abs(x * t[0] + y * t[1] + z * t[2]) > STEP) continue;
    const high = x * up[0] + y * up[1] + z * up[2] - FLUME_FLOOR;
    if (high < -SINK || high > over) continue;
    // Across it: what its way and its up leave.
    const across = x * (t[1] * up[2] - t[2] * up[1]) + y * (t[2] * up[0] - t[0] * up[2]) + z * (t[0] * up[1] - t[1] * up[0]);
    if (Math.abs(across) <= FLUME_CHANNEL_HALF) return s;
  }
  return null;
}
