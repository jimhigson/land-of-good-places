import type { PerspectiveCamera, WebGLRenderer, WebGLRenderTarget } from 'three';

/**
 * **What is on the suite's telly** (Jim, 20 Dec 2026): *"a documentary about
 * axolotls, a show featuring all the things in the park, showing previews and
 * hints of secrets, a keeb-kirb adventure show."*
 *
 * A show is a little film drawn live into the telly's picture: it keeps its
 * own clock ({@link TvShow.advance}), and draws whatever that moment looks
 * like into the target it is handed ({@link TvShow.draw}). Every show loops
 * gently, so she can sit and watch for as long as she likes.
 *
 * Shows are built the first time they are switched to and kept while the
 * hotel is; `SuiteTv` owns them.
 */
export type TvShowId = 'axolotls' | 'parkTour' | 'keebKerb';

/** What a show's audience does at a moment of it: `'big'` hop, `'small'` smile — {@link TvShow.takeCue}. */
export type TvCue = 'big' | 'small';

export interface TvShow {
  readonly id: TvShowId;
  /** On by `dt` seconds. */
  advance(dt: number): void;
  /** This moment, into `target` — which the caller has sized; restore anything changed on the renderer. */
  draw(renderer: WebGLRenderer, target: WebGLRenderTarget): void;
  /**
   * Gets every shader program the show will draw with ready, without drawing
   * — so switching it on links nothing in the middle of a frame. Resolves
   * when it is ready to {@link draw}.
   */
  warm(renderer: WebGLRenderer, target: WebGLRenderTarget): Promise<void>;
  /** Back to the opening shot. */
  rewind(): void;
  /**
   * **What is being said this moment**, for the subtitles under the picture
   * (`TvRemote`), or null between lines. Short, simple sentences, each held
   * long enough to read ({@link readingSeconds}).
   */
  subtitle(): string | null;
  /**
   * **A moment for her pets to react to**, crossed since the last ask, or
   * null — taken once (Jim, 20 Dec 2026: the pets in front of the telly *"jump
   * excitedly on punchlines etc"*). `'big'` is a punchline, a BOING, a big
   * reveal: they hop. `'small'` is a gentle one: a happy face. Where two were
   * crossed since the last ask, the bigger.
   */
  takeCue(): TvCue | null;
  /**
   * **Played to its end** — true once, the first time the film runs out since
   * it was last {@link rewind}ed. Only a show that has a deed for watching it
   * through provides this (`axolotlShow.ts`); changing channel, standing up
   * and sitting down all rewind, so only one unbroken showing counts.
   */
  takeFinished?(): boolean;
  /** Testing only (`/hotel-tv?filmEnd`): jump the film to `secondsLeft` before its end. */
  seekToEnd?(secondsLeft: number): void;
  dispose(): void;
}

/**
 * **The real park, drawn on the telly** — handed in by `Game`, which alone has
 * the park's sky and the camera-dependent culling (the crowd, the bridges).
 * The park tour (`parkTourShow.ts`) draws through it.
 *
 * The park is only in the scene graph while it is wanted (`DrawnSpaces`), so
 * `SuiteTv` says when it is ({@link SuiteTv.showsPark}) and `World` keeps the
 * garden attached for those frames.
 */
export interface ParkView {
  /** True while the park is in the scene graph, so there is something to draw or warm. */
  available(): boolean;
  /** The sky, then the world, through `camera` into `target`. Leaves the game's own view exactly as it found it. */
  draw(renderer: WebGLRenderer, camera: PerspectiveCamera, target: WebGLRenderTarget): void;
  /** Compiles what {@link draw} will draw, off the frame. */
  warm(renderer: WebGLRenderer, camera: PerspectiveCamera, target: WebGLRenderTarget): Promise<void>;
}

/**
 * **Seconds a subtitle stays up** — long enough for a six-year-old to read it
 * out loud (Jim, 20 Dec 2026: subtitles *"paced to read"*). A beginning reader
 * reads aloud at about a word a second, give or take; the floor is for a
 * line of one or two words, which still wants a moment to land.
 */
export function readingSeconds(line: string): number {
  const words = line.trim().split(/\s+/).filter((word) => word.length > 0).length;
  return Math.max(READING_FLOOR, READING_SETTLE + words * READING_PER_WORD);
}
const READING_FLOOR = 3;
const READING_SETTLE = 1.4;
const READING_PER_WORD = 0.75;

/** Seconds of no subtitle between one line and the next, so a new line reads as new. */
export const SUBTITLE_GAP = 0.35;

/**
 * **A run of lines on a clock** — which one is up `seconds` in, each held for
 * its {@link readingSeconds} then a {@link SUBTITLE_GAP}; null in a gap and
 * after the last. Also how long the run lasts, so a shot can be as long as
 * what is said over it.
 */
export class SubtitleRun {
  readonly lines: readonly string[];
  readonly seconds: number;
  private readonly ends: readonly number[];

  constructor(lines: readonly string[], hold: (line: string) => number = readingSeconds) {
    this.lines = lines;
    let at = 0;
    const ends: number[] = [];
    for (const line of lines) {
      at += hold(line);
      ends.push(at);
      at += SUBTITLE_GAP;
    }
    this.ends = ends;
    this.seconds = at;
  }

  /** Seconds into the run that line `index` comes up. */
  startOf(index: number): number {
    return index <= 0 ? 0 : (this.ends[index - 1] ?? this.seconds) + SUBTITLE_GAP;
  }

  /** The line up at `seconds` into the run, or null. */
  at(seconds: number): string | null {
    let start = 0;
    for (let i = 0; i < this.lines.length; i += 1) {
      const end = this.ends[i] ?? 0;
      if (seconds < start) return null;
      if (seconds < end) return this.lines[i] ?? null;
      start = end + SUBTITLE_GAP;
    }
    return null;
  }
}

/** One cue mark: seconds into a show's loop, and how big. */
export interface CueMark {
  readonly at: number;
  readonly kind: TvCue;
}

/**
 * **A show's cue marks, fired as its film passes them** ({@link TvShow.takeCue}).
 * The show tells it each step its film took ({@link pass}); a mark crossed is
 * held until {@link take}n, the bigger winning where two were crossed. A step
 * of a whole loop or more is a jump (a rewind, a seek), not a play, and fires
 * nothing.
 */
export class CueMarks {
  private marks: readonly CueMark[];
  private loop: number;
  private waiting: TvCue | null = null;

  constructor(marks: readonly CueMark[], loop: number) {
    this.marks = marks;
    this.loop = loop;
  }

  /** New marks and loop length (a show that replans its film). Anything waiting is kept. */
  reset(marks: readonly CueMark[], loop: number): void {
    this.marks = marks;
    this.loop = loop;
  }

  /** The film played from `from` to `to` seconds (unwrapped: `to` past the loop's end carries on into the next). */
  pass(from: number, to: number): void {
    const loop = this.loop;
    if (!(to > from) || !(loop > 0) || to - from >= loop) return;
    for (const mark of this.marks) {
      // The first time this mark comes round after `from`.
      let at = mark.at + Math.ceil((from - mark.at) / loop) * loop;
      if (at <= from) at += loop;
      if (at <= to) this.waiting = this.waiting === 'big' ? 'big' : mark.kind;
    }
  }

  /** The cue crossed since the last take, or null. */
  take(): TvCue | null {
    const cue = this.waiting;
    this.waiting = null;
    return cue;
  }
}
