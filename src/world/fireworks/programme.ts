import { Rng } from '../../core/mathUtils';
import type { FireworksPosture } from '../../entities/ridePose';

/**
 * **The show, written down**: every shot and every firework, second by second.
 * `FireworksShow.ts` plays it; nothing in it changes from one showing or one
 * park to the next.
 *
 * All places are in the picnic area's own frame (`PicnicArea.frame`): metres
 * right, up, and towards the fireworks.
 */

/** The middle of the sky the fireworks fill. */
export const SKY_MIDDLE = { x: 0, y: 35, z: 62 } as const;

export type BurstKind = 'peony' | 'double' | 'ring' | 'heart' | 'star' | 'willow' | 'crackle' | 'palm';

export interface Shell {
  /** When it bursts, seconds into the show. */
  readonly at: number;
  readonly kind: BurstKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** How far its sparks reach, metres. */
  readonly size: number;
  readonly colour: number;
  readonly second: number;
}

export type ShotKind = 'opening' | 'drone' | 'reaction' | 'shoulder' | 'farewell';

export interface Shot {
  readonly kind: ShotKind;
  readonly seconds: number;
  /** Which of that kind's camera moves (`shots.ts`). */
  readonly take: number;
  /** What the children do in it: mostly the first, some of the others. */
  readonly moods: readonly FireworksPosture[];
  /** How many of the standing children jump up and down, 0..1. */
  readonly jumping: number;
}

export const SHOTS: readonly Shot[] = [
  { kind: 'opening', take: 0, seconds: 6, moods: ['gazing', 'pointing'], jumping: 0 },
  { kind: 'shoulder', take: 0, seconds: 6, moods: ['gazing', 'gazing', 'pointing'], jumping: 0 },
  { kind: 'reaction', take: 0, seconds: 4, moods: ['gasping', 'pointing', 'gazing'], jumping: 0 },
  { kind: 'drone', take: 0, seconds: 7.5, moods: ['gazing', 'pointing'], jumping: 0 },
  { kind: 'reaction', take: 1, seconds: 4, moods: ['pointing', 'gasping', 'clapping'], jumping: 0.15 },
  { kind: 'shoulder', take: 1, seconds: 7, moods: ['gazing', 'pointing', 'clapping'], jumping: 0 },
  { kind: 'drone', take: 1, seconds: 7.5, moods: ['pointing', 'cheering'], jumping: 0.2 },
  { kind: 'reaction', take: 2, seconds: 4, moods: ['clapping', 'cheering', 'clapping'], jumping: 0.6 },
  { kind: 'shoulder', take: 2, seconds: 6, moods: ['pointing', 'cheering', 'gazing'], jumping: 0.15 },
  // The finale.
  { kind: 'drone', take: 2, seconds: 5.5, moods: ['cheering', 'clapping'], jumping: 0.5 },
  { kind: 'shoulder', take: 0, seconds: 5, moods: ['cheering', 'pointing', 'clapping'], jumping: 0.3 },
  { kind: 'reaction', take: 3, seconds: 4, moods: ['cheering', 'clapping'], jumping: 0.9 },
  { kind: 'farewell', take: 0, seconds: 8.5, moods: ['cheering', 'clapping', 'gazing'], jumping: 0.4 },
];

export const SHOW_SECONDS = SHOTS.reduce((total, shot) => total + shot.seconds, 0);

/** When shot `index` starts, seconds. */
export function shotStart(index: number): number {
  let at = 0;
  for (let i = 0; i < index; i += 1) at += SHOTS[i]!.seconds;
  return at;
}

export const FINALE_AT = shotStart(9);
/** Nothing new bursts after this: the last sparks fall in the farewell shot. */
export const LAST_BURST_AT = SHOW_SECONDS - 5.2;

/** Bright, and softened towards cream like everything else in the park. */
const COLOURS = [0xff7ab8, 0xffd45e, 0x7fe9c4, 0x82c4ff, 0xc49bff, 0xff8d76, 0xfff0c4] as const;
const GOLD = 0xffcf70;

function shells(): readonly Shell[] {
  const rng = new Rng(0x1043);
  const list: Shell[] = [];
  const two = (): { colour: number; second: number } => {
    const first = rng.int(0, COLOURS.length - 1);
    return { colour: COLOURS[first]!, second: COLOURS[(first + rng.int(1, COLOURS.length - 1)) % COLOURS.length]! };
  };
  const add = (at: number, kind: BurstKind, x: number, y: number, z: number, size: number, colours = two()): void => {
    list.push({ at, kind, x: SKY_MIDDLE.x + x, y: SKY_MIDDLE.y + y, z: SKY_MIDDLE.z + z, size, ...colours });
  };
  // The first rocket, alone, as the camera settles behind their shoulders.
  add(6.9, 'peony', 0, 2, 0, 15, { colour: COLOURS[0], second: COLOURS[1] });
  const kinds: readonly BurstKind[] = ['peony', 'ring', 'double', 'palm', 'crackle', 'peony', 'willow', 'double'];
  // Then one every second and a bit, wandering across the sky.
  let side = 1;
  let next = 0;
  for (let at = 8.6; at < FINALE_AT - 0.4; at += rng.range(1.0, 1.45)) {
    // The two set pieces have the sky to themselves.
    if (SET_PIECES.some((piece) => Math.abs(piece.at - at) < 1)) continue;
    side = -side;
    add(at, kinds[next % kinds.length]!, side * rng.range(5, 19), rng.range(-7, 8), rng.range(-9, 9), rng.range(10, 14.5));
    next += 1;
  }
  for (const piece of SET_PIECES) add(piece.at, piece.kind, 0, 1, 0, piece.size, { colour: piece.colour, second: 0xfff0c4 });
  // The finale: faster and faster, across the whole sky…
  for (let at = FINALE_AT + 0.2, k = 0; at < LAST_BURST_AT - 1.2; at += Math.max(0.36, 0.62 - k * 0.012), k += 1) {
    side = -side;
    add(at, kinds[(k * 3) % kinds.length]!, side * rng.range(3, 25), rng.range(-9, 10), rng.range(-11, 11), rng.range(11, 16));
  }
  // …and one last curtain of gold, right across it.
  for (const [k, x] of [-24, -12, 0, 12, 24].entries()) {
    add(LAST_BURST_AT - 0.5 + Math.abs(k - 2) * 0.18, 'willow', x, 5 - Math.abs(k - 2) * 1.5, 0, 17, { colour: GOLD, second: 0xfff0c4 });
  }
  return list.sort((a, b) => a.at - b.at);
}

/** The heart and the star, each over the children's shoulders with nothing else beside it. */
const SET_PIECES = [
  { at: shotStart(5) + 1.2, kind: 'heart', size: 13, colour: 0xff7ab8 },
  { at: shotStart(8) + 1.1, kind: 'star', size: 14, colour: 0xffd45e },
] as const;

export const SHELLS: readonly Shell[] = shells();
