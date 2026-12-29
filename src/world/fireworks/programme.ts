import { Rng } from '../../core/mathUtils';
import type { FireworksPosture } from '../../entities/ridePose';
import { SKY_MIDDLE } from './picnicPlan';

/**
 * **The show, written down**: every shot and every firework, second by second.
 * `FireworksShow.ts` plays it; nothing in it changes from one showing or one
 * park to the next.
 *
 * All places are in the picnic area's own frame (`PicnicArea.frame`): metres
 * right, up, and towards the fireworks.
 */

/** The pictures drawn in the sky (`pictures.ts`). */
export const PICTURES = ['keeb', 'ripika', 'train'] as const;
export type PictureKind = (typeof PICTURES)[number];

export type BurstKind = PictureKind | 'peony' | 'double' | 'ring' | 'heart' | 'star' | 'willow' | 'crackle' | 'palm';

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
  /** The one firework this shot is there to see, bursting this far into it, seconds, with nothing beside it. */
  readonly piece?: { readonly kind: BurstKind; readonly after: number; readonly size: number; readonly colour: number };
}

export function isPicture(kind: BurstKind): kind is PictureKind {
  return (PICTURES as readonly string[]).includes(kind);
}

/** A picture's shot: its rocket climbs, it opens, rises, sinks and falls away (`sparks.ts`'s `FORMED`). */
const picture = (kind: PictureKind, take: number, size: number, colour: number): Shot => ({
  kind: 'shoulder',
  take,
  seconds: 7,
  moods: ['pointing', 'cheering', 'clapping'],
  jumping: 0.3,
  piece: { kind, after: 1.45, size, colour },
});

export const SHOTS: readonly Shot[] = [
  { kind: 'opening', take: 0, seconds: 6, moods: ['gazing', 'pointing'], jumping: 0 },
  { kind: 'shoulder', take: 0, seconds: 6, moods: ['gazing', 'gazing', 'pointing'], jumping: 0 },
  { kind: 'reaction', take: 0, seconds: 4, moods: ['gasping', 'pointing', 'gazing'], jumping: 0 },
  { kind: 'drone', take: 0, seconds: 7.5, moods: ['gazing', 'pointing'], jumping: 0 },
  picture('keeb', 3, 17, 0xff8fbf),
  { kind: 'reaction', take: 1, seconds: 4, moods: ['pointing', 'gasping', 'clapping'], jumping: 0.15 },
  { kind: 'shoulder', take: 1, seconds: 7, moods: ['gazing', 'pointing', 'clapping'], jumping: 0, piece: { kind: 'heart', after: 1.2, size: 17, colour: 0xff7ab8 } },
  { kind: 'drone', take: 1, seconds: 7.5, moods: ['pointing', 'cheering'], jumping: 0.2 },
  picture('ripika', 3, 17, 0xffd63f),
  { kind: 'reaction', take: 2, seconds: 4, moods: ['clapping', 'cheering', 'clapping'], jumping: 0.6 },
  { kind: 'shoulder', take: 2, seconds: 6, moods: ['pointing', 'cheering', 'gazing'], jumping: 0.15, piece: { kind: 'star', after: 1.1, size: 18, colour: 0xffd45e } },
  picture('train', 4, 18.5, 0xef5a52),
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

/** When the shot that shows this picture starts, seconds, or null if there is none. */
export function pictureShotAt(name: string): number | null {
  const index = SHOTS.findIndex((shot) => shot.piece?.kind === name && isPicture(shot.piece.kind));
  return index < 0 ? null : shotStart(index);
}

/** The heart, the star and the pictures, each over the children's shoulders. */
export const SET_PIECES = SHOTS.flatMap((shot, index) => (shot.piece ? [{ ...shot.piece, at: shotStart(index) + shot.piece.after, take: shot.take, shot: index }] : []));

export const FINALE_AT = shotStart(SHOTS.findIndex((shot) => shot.kind === 'drone' && shot.take === 2));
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
  add(6.9, 'peony', 0, 2, 0, 18, { colour: COLOURS[0], second: COLOURS[1] });
  const kinds: readonly BurstKind[] = ['peony', 'ring', 'double', 'palm', 'crackle', 'peony', 'willow', 'double'];
  // Then one every second and a bit, wandering across the sky.
  let side = 1;
  let next = 0;
  for (let at = 8.6; at < FINALE_AT - 0.4; at += rng.range(1.0, 1.45)) {
    // The two set pieces have the sky to themselves.
    if (SET_PIECES.some((piece) => at > piece.at - (isPicture(piece.kind) ? 2 : 1) && at < piece.at + (isPicture(piece.kind) ? 5.2 : 1))) continue;
    side = -side;
    const kind = kinds[next % kinds.length]!;
    // A willow is still falling four seconds on: never into a picture.
    add(at, kind === 'willow' && SET_PIECES.some((piece) => isPicture(piece.kind) && at < piece.at && at > piece.at - 5) ? 'peony' : kind, side * rng.range(5, 19), rng.range(-7, 8), rng.range(-9, 9), rng.range(13, 18));
    next += 1;
  }
  for (const piece of SET_PIECES) add(piece.at, piece.kind, 0, 1, 0, piece.size, { colour: piece.colour, second: 0xfff0c4 });
  // The finale: faster and faster, across the whole sky…
  for (let at = FINALE_AT + 0.2, k = 0; at < LAST_BURST_AT - 1.2; at += Math.max(0.36, 0.62 - k * 0.012), k += 1) {
    side = -side;
    add(at, kinds[(k * 3) % kinds.length]!, side * rng.range(3, 25), rng.range(-9, 10), rng.range(-11, 11), rng.range(14, 20));
  }
  // …and one last curtain of gold, right across it.
  for (const [k, x] of [-24, -12, 0, 12, 24].entries()) {
    add(LAST_BURST_AT - 0.5 + Math.abs(k - 2) * 0.18, 'willow', x, 5 - Math.abs(k - 2) * 1.5, 0, 21, { colour: GOLD, second: 0xfff0c4 });
  }
  return list.sort((a, b) => a.at - b.at);
}

export const SHELLS: readonly Shell[] = shells();
