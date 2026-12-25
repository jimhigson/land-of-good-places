import { chunkPart } from '../lazyChunks';
import { smoothed } from '../thrillRide/circuit';
import { courseOf } from '../thrillRide/course';
import { RidePlace } from '../thrillRide/frame';
import { buildStation } from '../thrillRide/station';
import { ThrillRide } from '../thrillRide/ThrillRide';
import { RideWind } from '../thrillRide/wind';
import type * as LogFlumeModule from './LogFlume';

/**
 * What both big rides are built of, 25 KB, kept in the boot: a third chunk
 * shared by the two rides' own could never be fetched again if it once failed
 * (`check:boot-chunk`). Used here, or the bundler takes it for unwanted.
 */
Object.freeze([smoothed, courseOf, RidePlace, buildStation, ThrillRide, RideWind]);

/** The log flume is a chunk of its own, fetched alongside the game rather than in the boot set (`main.ts`'s `loadGame`). */
export const LOG_FLUME_PART = chunkPart<typeof LogFlumeModule>(
  'the log flume',
  'src/world/flume/LogFlume.ts',
  () => import('./LogFlume'),
);
