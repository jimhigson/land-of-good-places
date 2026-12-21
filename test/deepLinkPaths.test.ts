import { describe, expect, it } from 'vitest';
import { OTHER_DEEP_LINK_PATHS, RIDE_DEEP_LINKS, SLOTS_PATH, pathThisBuildAnswers } from '../src/deepLinkPaths.ts';

/**
 * `deepLinkPaths.ts` — the one list of paths a build answers, which the boot
 * asks before it decides whether to wait for a newer build (`bootstrap.ts`).
 */
describe('pathThisBuildAnswers', () => {
  it('answers the park, the picker and every link it parses', () => {
    expect(pathThisBuildAnswers('/')).toBe(true);
    expect(pathThisBuildAnswers('')).toBe(true);
    expect(pathThisBuildAnswers(SLOTS_PATH)).toBe(true);
    for (const path of Object.keys(RIDE_DEEP_LINKS)) expect(pathThisBuildAnswers(path), path).toBe(true);
    for (const path of OTHER_DEEP_LINK_PATHS) expect(pathThisBuildAnswers(path), path).toBe(true);
    expect(pathThisBuildAnswers('/balloon')).toBe(true);
  });

  it('does not answer a path it has no link for — a newer build’s, or a typo', () => {
    expect(pathThisBuildAnswers('/a-ride-from-next-week')).toBe(false);
    expect(pathThisBuildAnswers('/balloon/')).toBe(false);
    // Not fooled by what every object has.
    expect(pathThisBuildAnswers('constructor')).toBe(false);
    expect(pathThisBuildAnswers('toString')).toBe(false);
  });
});
