import { HILLS_TOO_STEEP, LAWN_GRADE_MOST, PATH_GRADE_MOST, RAIL_GRADE_MOST } from '../../src/world/gentleGround.ts';
import { HILL_HEIGHT, HILL_WIDTH } from '../../src/world/hills.ts';
import type { RestartRecord } from './acceptedPark.mts';

const percent = (grade: number): string => `${Math.round(grade * 1000) / 10}%`;

/** Restarts in a row that must give up mostly on the hills before the loop stops for it. */
const BEATEN_AFTER = 3;

/**
 * **Whether the hills are why no park is found**, said for whoever has just
 * tuned them: three restarts running that each refused a steep place more
 * often than anything else. Another two hundred would only say it again.
 */
export function beatenByTheHills(attempts: readonly Pick<RestartRecord, 'forcedBy'>[]): string | null {
  const last = attempts.slice(-BEATEN_AFTER).map((a) => a.forcedBy.find((f) => f.measure === 'build')?.first.match(MOSTLY_THE_HILLS)?.[1]);
  if (last.length < BEATEN_AFTER || last.some((what) => what === undefined)) return null;
  return (
    `These hills are too steep for the park: HILL_HEIGHT ${HILL_HEIGHT} m and HILL_WIDTH ${HILL_WIDTH} m (src/world/hills.ts). ` +
    `${BEATEN_AFTER} layouts running failed mostly on ${[...new Set(last)].join(', ')}. The most a path may climb is ${percent(PATH_GRADE_MOST)}, ` +
    `the railway ${percent(RAIL_GRADE_MOST)}, the lawn ${percent(LAWN_GRADE_MOST)} (src/world/gentleGround.ts). Make the hills lower or wider.`
  );
}
/** `ParkSolve`'s give-up line, when the refusal it gave most often was for a steep place: what was too steep. */
const MOSTLY_THE_HILLS = new RegExp(`most refused: \\d+x \\w+: (?:railway loop: |paths: )?${HILLS_TOO_STEEP} ([^,]+),`);
