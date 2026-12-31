/**
 * **Where the sun is on its arc, for a time on the park's clock.** It comes up
 * sooner than the clock says and **hangs low for the sunrise** (17° to 25° up from
 * 0.275 to 0.33), and is where the clock says by the end of {@link MORNING}. From
 * noon it comes down sooner, **hangs low for the golden hour** (23° to 15° up from
 * 0.65 to 0.755, a tenth of the day), sets, and by the end of {@link EVENING} is
 * where the clock says again. The clock never changes speed.
 */
type Place = readonly [clock: number, arc: number];
const MORNING: readonly Place[] = [
  [0.25, 0.25],
  [0.275, 0.297],
  [0.33, 0.32],
  [0.43, 0.43],
];
const EVENING: readonly Place[] = [
  [0.5, 0.5],
  [0.64, 0.675],
  [0.755, 0.705],
  [0.79, 0.765],
  [0.85, 0.85],
];

function slope(places: readonly Place[], i: number): number {
  const [from, to] = [places[i], places[i + 1]] as [Place, Place];
  return (to[1] - from[1]) / (to[0] - from[0]);
}

/** How steeply the curve passes each place: the harmonic mean of either side, so it never overshoots. */
const slopesOf = (places: readonly Place[]): readonly number[] =>
  places.map((_, i) => (i === 0 || i === places.length - 1 ? 1 : 2 / (1 / slope(places, i - 1) + 1 / slope(places, i))));

const CURVES = [MORNING, EVENING].map((places) => ({ places, slopes: slopesOf(places) }));

export function sunArc(time: number): number {
  for (const { places, slopes } of CURVES) {
    if (time <= (places[0] as Place)[0] || time >= (places.at(-1) as Place)[0]) continue;
    let i = 0;
    while (time > (places[i + 1] as Place)[0]) i += 1;
    const [from, to] = [places[i], places[i + 1]] as [Place, Place];
    const wide = to[0] - from[0];
    const u = (time - from[0]) / wide;
    const v = 1 - u;
    return (
      v * v * ((1 + 2 * u) * from[1] + u * wide * (slopes[i] as number)) +
      u * u * ((1 + 2 * v) * to[1] - v * wide * (slopes[i + 1] as number))
    );
  }
  return time;
}
