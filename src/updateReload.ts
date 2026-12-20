/**
 * **Write everything down before an update reloads the page.**
 *
 * Taking a new build is a reload (`updateGateSetup.ts`), and the reload is
 * what decides where she stands next: the new build reads the save, and
 * nothing else. The autosave writes every five seconds and on `pagehide`, and
 * either would usually be in time — but "usually" is the wrong word for the one
 * moment the whole of her place hangs on (Jim, 20 Dec 2026: *"it needs to
 * migrate cleanly so they are still in the spot where they were before"*). So
 * the update path asks for the write itself, synchronously, the instant before
 * it asks the new worker to take over, and again before it reloads.
 *
 * A leaf on purpose: `updateGateSetup.ts` runs before the park is even loaded
 * and must keep working on the day `Game` throws, so it cannot import `Game` or
 * the save system. The save system registers here instead
 * (`SaveSystem.start`), and the update path calls whoever is registered.
 */

const writers = new Set<() => void>();

/** Registers a write to run before an update reloads the page; returns its unregister. */
export function beforeUpdateReload(write: () => void): () => void {
  writers.add(write);
  return () => {
    writers.delete(write);
  };
}

/**
 * Runs every registered write, now. A writer that throws is reported and the
 * rest still run — an update must never be stopped by the save that was meant
 * to keep her place across it.
 */
export function writeBeforeUpdateReload(): void {
  for (const write of writers) {
    try {
      write();
    } catch (error) {
      console.error('Land of Good Places: the save before an update could not be written.', error);
    }
  }
}
