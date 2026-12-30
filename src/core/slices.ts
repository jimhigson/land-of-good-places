/**
 * **Work too long for one frame, done a little at a time.** Written as a
 * generator that yields every so often: {@link atOnce} runs it through where
 * nobody is watching, and {@link inSlices} hands it to the frames, which each
 * give it a share ({@link runSlices}, `Game`'s, on a frame that draws the
 * park). One piece of work at a time, in the order they were handed over.
 */
export type Slices<T> = Generator<void, T, void>;

/** All of it, now. */
export function atOnce<T>(work: Slices<T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

interface Waiting {
  /** Goes on with it; true once it is done. */
  readonly step: () => boolean;
}

const queue: Waiting[] = [];

/** A bit of it each frame; what it comes to, when it is done. */
export function inSlices<T>(work: Slices<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    queue.push({
      step: () => {
        try {
          const step = work.next();
          if (step.done) resolve(step.value);
          return step.done === true;
        } catch (error) {
          reject(error as Error);
          return true;
        }
      },
    });
  });
}

/** Goes on with what is waiting for up to `budgetMs`, and at least one step of it. */
export function runSlices(budgetMs: number): void {
  const until = performance.now() + budgetMs;
  while (queue.length > 0) {
    if (queue[0]!.step()) queue.shift();
    if (performance.now() >= until) return;
  }
}
