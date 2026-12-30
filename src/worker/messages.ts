/** What the pages and the worker (`sw.ts`) say to each other, besides `updateProgress.ts`. */

/** A page with no worker over it: take it, if `entry`, its first script, is of your build. */
export const TAKE_THIS_PAGE = 'lgp-take-this-page';
/** The answer when it is not. */
export const OTHER_BUILD = 'lgp-other-build';
/** Store what this device does not have yet. Said again and again until the answer: a browser stops a worker nobody talks to. */
export const STORE_THE_REST = 'lgp-store-the-rest';
/** It has every file, and opens offline. */
export const ALL_STORED = 'lgp-all-stored';
