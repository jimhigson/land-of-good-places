import { courseOf } from '../thrillRide/course';
import type { RideCourse } from '../thrillRide/types';
import { FAST_CIRCUIT, FAST_LENGTH } from './circuit';

/** The fast coaster's circuit as something that can be ridden. */
export const FAST_COURSE: RideCourse = /* @__PURE__ */ courseOf(FAST_CIRCUIT, FAST_LENGTH);
