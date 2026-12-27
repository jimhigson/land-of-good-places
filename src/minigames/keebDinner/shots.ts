import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { AT } from './script';

/**
 * Where the dinner is seen from. A shot says what must be in it, in metres
 * across and up, and the camera stands as far back as the screen's shape needs,
 * so a phone held upright and a television both see all of it.
 */
interface View {
  /** What is in the middle. */
  readonly at: readonly [number, number, number];
  /** Metres that must be in sight, across and up. */
  readonly wide: number;
  readonly tall: number;
  /** Round from the front towards her side, and up, radians. */
  readonly round: number;
  readonly up: number;
}

interface Shot {
  readonly from: number;
  readonly start: View;
  /** Where it has drifted to by the next shot. Omitted: it holds still. */
  readonly end?: View;
  /** On a screen taller than it is wide, further round behind her, so the two of them fit. */
  readonly upright?: number;
}

const both: View = { at: [0, 1.35, 0], wide: 6, tall: 3.7, round: 0, up: 0.24 };
const SHOTS: readonly Shot[] = [
  { from: 0, start: { ...both, wide: 7.2, up: 0.34 }, end: { ...both, wide: 6.4 }, upright: 1.15 },
  { from: AT.feast, start: { at: [-0.1, 1.05, 0], wide: 3.3, tall: 2.7, round: 0.35, up: 0.72 }, end: { at: [0.1, 1.05, 0], wide: 3, tall: 2.5, round: -0.3, up: 0.6 } },
  { from: AT.hungry, start: { at: [-2.05, 1.75, 0], wide: 2.1, tall: 2.8, round: -0.75, up: 0.1 }, end: { at: [-2.05, 1.75, 0], wide: 1.9, tall: 2.6, round: -0.7, up: 0.1 } },
  { from: AT.eyeing, start: { at: [1.9, 1.5, 0], wide: 2.3, tall: 2.1, round: 0.7, up: 0.12 }, end: { at: [1.8, 1.5, 0], wide: 2.1, tall: 2, round: 0.62, up: 0.12 } },
  { from: AT.breathe, start: { ...both, at: [0.1, 1.4, 0], wide: 6.6, up: 0.3 }, end: { ...both, at: [0.2, 1.45, 0], wide: 6, up: 0.26 }, upright: 1.15 },
  { from: AT.breathe + 2.4, start: { at: [0.95, 1.5, 0], wide: 4, tall: 3.2, round: 0.3, up: 0.16 }, end: { at: [1.05, 1.6, 0], wide: 3.9, tall: 3.3, round: 0.42, up: 0.1 } },
  { from: AT.full, start: { at: [1.95, 1.65, 0], wide: 3.4, tall: 3.2, round: 0.5, up: 0.06 }, end: { at: [1.95, 1.65, 0], wide: 3.1, tall: 3, round: 0.45, up: 0.06 } },
  { from: AT.plate, start: { at: [-1.7, 1.5, 0], wide: 2.3, tall: 2.7, round: -0.62, up: 0.42 }, end: { at: [-1.6, 1.4, 0], wide: 2, tall: 2.4, round: -0.55, up: 0.46 } },
  { from: AT.oops, start: { at: [1.75, 1.6, 0.1], wide: 3.1, tall: 2.9, round: 0.5, up: 0.12 } },
  { from: AT.share, start: { ...both, wide: 6.9 }, end: { ...both, wide: 6.6 }, upright: 1.15 },
  { from: AT.caught, start: { at: [-1.95, 1.5, 0.1], wide: 1.9, tall: 2.3, round: -0.95, up: 0.16 }, end: { at: [-1.95, 1.55, 0.1], wide: 1.8, tall: 2.1, round: -0.9, up: 0.1 } },
  { from: AT.cheer - 0.6, start: { ...both, wide: 6.6 }, end: { ...both, wide: 6.3 }, upright: 1.15 },
];

const middle = new Vector3();

export function cameraShot(camera: PerspectiveCamera, at: number, aspect: number): void {
  let index = 0;
  while (index + 1 < SHOTS.length && at >= SHOTS[index + 1]!.from) index += 1;
  const { from, start, end = start, upright = 0 } = SHOTS[index]!;
  const until = SHOTS[index + 1]?.from ?? AT.end;
  const u = MathUtils.smoothstep(at, from, until);
  const mix = (a: number, b: number): number => a + (b - a) * u;
  const standing = MathUtils.clamp((1 - aspect) / 0.5, 0, 1) * upright;
  const round = mix(start.round, end.round) + standing;
  const up = mix(start.up, end.up) + standing * 0.34;
  // Seen from further round, the two of them are nearer together across the screen.
  const wide = mix(start.wide, end.wide) * Math.cos(standing) + 0.95 * Math.sin(standing);
  const half = Math.tan(MathUtils.degToRad(camera.fov) / 2);
  const away = Math.max(mix(start.tall, end.tall) / 2 / half, wide / 2 / (half * aspect));
  middle.set(mix(start.at[0], end.at[0]), mix(start.at[1], end.at[1]), mix(start.at[2], end.at[2]));
  camera.position.set(-Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up)).multiplyScalar(away).add(middle);
  camera.lookAt(middle);
}
