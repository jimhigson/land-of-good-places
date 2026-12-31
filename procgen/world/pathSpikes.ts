type Spot = readonly [number, number];

/** How finely a route is read, metres. */
const STEP = 0.25;

const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** How far a spot is from a line of points. */
function offLine(p: Spot, line: readonly Spot[]): number {
  let best = line.length === 1 ? far(p, line[0]!) : Infinity;
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, far(p, [a[0] + dx * t, a[1] + dz * t]));
  }
  return best;
}

/**
 * **A route with its spikes cut off**: a spike is where it goes out and comes
 * back to where it was, so on the ground a stub of path that stops in the
 * grass. The street search leaves one where it joins two pieces of a route
 * that overshoot each other (seed 5 solved again, 29 Dec 2026: 4.7 m out and
 * back at (48.2, 66.6)). Wherever the route comes back within half its own
 * width of itself, having walked further than its width to do so, it goes
 * straight across: over ground both passes already paved. The ends never move,
 * and a spike another path joins (`joins`) stays.
 */
export function withoutSpikes(points: readonly Spot[], width: number, joins: readonly Spot[]): [number, number][] {
  let line: [number, number][] = points.map(([x, z]) => [x, z]);
  for (let turns = 0; turns < 20; turns += 1) {
    const read: { at: [number, number]; leg: number; along: number }[] = [];
    let along = 0;
    for (let leg = 1; leg < line.length; leg += 1) {
      const [a, b] = [line[leg - 1]!, line[leg]!];
      const long = far(a, b);
      const steps = Math.max(1, Math.ceil(long / STEP));
      for (let s = leg === 1 ? 0 : 1; s <= steps; s += 1) {
        const t = s / steps;
        read.push({ at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], leg, along: along + long * t });
      }
      along += long;
    }
    let cut: [number, number][] | null = null;
    for (let i = 0; i < read.length && !cut; i += 1) {
      for (let j = read.length - 1; j > i && !cut; j -= 1) {
        const [from, to] = [read[i]!, read[j]!];
        const across = far(from.at, to.at);
        if (across > width / 2 || to.along - from.along - across <= width) continue;
        const kept: [number, number][] = [...line.slice(0, from.leg), from.at, to.at, ...line.slice(to.leg)];
        const tidy = kept.filter((p, k) => k === 0 || far(p, kept[k - 1]!) > 1e-3);
        const gone = read.slice(i, j + 1).map(({ at }) => at);
        const held = joins.some((join) => offLine(join, gone) < width / 2 && offLine(join, tidy) >= width / 2);
        if (!held && tidy.length > 1) cut = tidy;
      }
    }
    if (!cut) break;
    line = cut;
  }
  return line;
}
