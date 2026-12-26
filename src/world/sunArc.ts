/**
 * **Where the sun is on its arc, for a time on the park's clock.** The same
 * thing until noon. Then it comes down sooner, **hangs low for the golden hour**
 * (18° to 12° up from 0.65 to 0.75, about 16 s of the 150 s day), sets, and by
 * {@link CAUGHT_UP} is where the clock says again. The clock never changes speed.
 */
const PLACES: readonly (readonly [clock: number, arc: number])[] = [
  [0.5, 0.5],
  [0.64, 0.675],
  [0.755, 0.705],
  [0.79, 0.765],
  [0.85, 0.85],
];
const CAUGHT_UP = 0.85;

/** How steeply the curve passes each place: the harmonic mean of either side, so it never overshoots. */
const SLOPES = PLACES.map((_, i) => (i === 0 || i === PLACES.length - 1 ? 1 : 2 / (1 / slope(i - 1) + 1 / slope(i))));

function slope(i: number): number {
  const [from, to] = [PLACES[i], PLACES[i + 1]] as [readonly [number, number], readonly [number, number]];
  return (to[1] - from[1]) / (to[0] - from[0]);
}

export function sunArc(time: number): number {
  if (time <= 0.5 || time >= CAUGHT_UP) return time;
  let i = 0;
  while (time > (PLACES[i + 1] as readonly [number, number])[0]) i += 1;
  const [from, to] = [PLACES[i], PLACES[i + 1]] as [readonly [number, number], readonly [number, number]];
  const wide = to[0] - from[0];
  const u = (time - from[0]) / wide;
  const v = 1 - u;
  return (
    v * v * ((1 + 2 * u) * from[1] + u * wide * (SLOPES[i] as number)) +
    u * u * ((1 + 2 * v) * to[1] - v * wide * (SLOPES[i + 1] as number))
  );
}
