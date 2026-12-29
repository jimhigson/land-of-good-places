import { MathUtils, PerspectiveCamera, Vector3 } from 'three';

/**
 * Where a story is seen from. A shot says what must be in it, in metres
 * across and up, and the camera stands as far back as the screen's shape needs,
 * so a phone held upright and a television both see all of it.
 */
export interface View {
  /** What is in the middle. */
  readonly at: readonly [number, number, number];
  /** Metres that must be in sight, across and up. */
  readonly wide: number;
  readonly tall: number;
  /** Round from the front towards her side, and up, radians. */
  readonly round: number;
  readonly up: number;
}

export interface Shot {
  readonly from: number;
  readonly start: View;
  /** Where it has drifted to by the next shot. Omitted: it holds still. */
  readonly end?: View;
  /** On a screen taller than it is wide, further round behind her, so the two of them fit. */
  readonly upright?: number;
  /** On a screen taller than it is wide, seen like this instead. */
  readonly tallStart?: View;
  readonly tallEnd?: View;
}

/** Narrower than this, across over up, a screen is held upright. */
const TALL = 0.8;

const middle = new Vector3();

/** The camera a story is seen by. */
export interface Eye {
  readonly camera: PerspectiveCamera;
  /** To where it stands `at` seconds in. */
  aim(at: number): void;
  resize(width: number, height: number): void;
}

export function createEye(shots: readonly Shot[], end: number): Eye {
  const camera = new PerspectiveCamera(40, 1, 0.1, 60);
  let aspect = 1;
  let last = 0;
  const aim = (at: number): void => {
    last = at;
    cameraShot(camera, shots, end, at, aspect);
  };
  return {
    camera,
    aim,
    resize(width, height) {
      aspect = width / Math.max(1, height);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      aim(last);
    },
  };
}

function cameraShot(camera: PerspectiveCamera, shots: readonly Shot[], storyEnd: number, at: number, aspect: number): void {
  let index = 0;
  while (index + 1 < shots.length && at >= shots[index + 1]!.from) index += 1;
  const shot = shots[index]!;
  const { from, upright = 0 } = shot;
  const tall = aspect < TALL && shot.tallStart !== undefined;
  const start = tall ? shot.tallStart! : shot.start;
  const end = tall ? (shot.tallEnd ?? start) : (shot.end ?? start);
  const until = shots[index + 1]?.from ?? storyEnd;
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
