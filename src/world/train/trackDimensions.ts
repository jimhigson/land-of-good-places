/**
 * **The park railway's track, as numbers** — the one owner of every size the
 * track is built from.
 *
 * A leaf module with no imports, for the same reason as `trainDimensions.ts`:
 * `scripts/build-railway-track.mts` writes these into the Sculta constants file
 * the track's pieces are modelled from (`art/sculta/railway_track.sculta`), and
 * `track.ts` lays those pieces along the loop at the same numbers. Sculta cannot
 * read TypeScript, so it is handed these rather than keeping copies.
 *
 * Every height is metres above the ground under the track's centre line, in the
 * frame a carriage rides in (`ParkTrain.placeCars`: the centre-line point, the
 * planet's up there, and the heading) — so the rail head is exactly where the
 * wheels are drawn.
 *
 * Jim, 17 Dec 2026: *"the train tracks don't actually look much like train
 * tracks - they need two metal rails, with wooden sleepers, sitting on a raised
 * bed made from grey stones"*.
 */

/** Rail centre-to-centre. Narrow gauge, because it is a toy train. */
export const TRACK_GAUGE = 1.0;

/**
 * Height of the rail head above the ground. The train's wheels sit on this
 * (`trainModel.ts`), so the whole track is built down from it: the rail, then
 * the sleeper it is spiked to, then the stones the sleeper is bedded in. The
 * train is not raised for the new track, so nothing built over the railway has
 * to clear anything new.
 */
export const RAIL_HEIGHT = 0.17;

/** The rail's own depth, from the top of its head to the bottom of its foot. */
export const RAIL_DEPTH = 0.075;

/**
 * How far a rail's foot is let into the sleeper under it. Stood exactly on the
 * sleeper the two would share a plane (ART_DIRECTION §7); let in, the sleeper's
 * top meets the rail's foot along a line.
 */
export const RAIL_FOOT_LET_IN = 0.005;

/** The top of a sleeper, where the rails stand. */
export const SLEEPER_TOP = RAIL_HEIGHT - RAIL_DEPTH + RAIL_FOOT_LET_IN;

/** A sleeper's length, across the track. */
export const SLEEPER_LENGTH = 1.5;
/** A sleeper's width, along the track. */
export const SLEEPER_WIDTH = 0.22;
/** A sleeper's depth, top to bottom. */
export const SLEEPER_THICKNESS = 0.08;

/** Distance between sleeper centres (the loop is cut into a whole number of these, so it stretches a little). */
export const SLEEPER_SPACING = 0.78;

/**
 * The stones' level between the sleepers: the flat top of the bed. Below
 * {@link SLEEPER_TOP}, so each sleeper stands a little proud of the stones it
 * is bedded in, as a real one does.
 */
export const BALLAST_TOP = 0.075;

/**
 * The stones heaped past the sleepers' ends, as high as the sleepers stand
 * (5 mm under their tops, so the two never share a plane): the bed's shoulders,
 * what makes it read as a raised bed from the side.
 */
export const BALLAST_SHOULDER_TOP = SLEEPER_TOP - 0.005;

/** Half-width of the bed's top, to the outer edge of its shoulders, where its sloped sides begin. */
export const BALLAST_SHOULDER = 0.86;

/**
 * Half-width of the bed where its sloped sides meet the ground.
 *
 * Exported because the entrance's gateway path has to stop short of it: two
 * surfaces drawn on the same ground within a centimetre of each other is a
 * coplanar seam, and on seed 288 the railway crosses the gate's own approach
 * 4.5 m inside the wall. Asked for rather than restated — a 1.05 written down
 * in `Entrance.ts` would be the second definition this repo pays for most.
 *
 * Inside `TRACK_CLEARANCE` (1.3 m), which every prop beside the railway keeps,
 * so the raised bed takes no ground anything else was placed on.
 */
export const BALLAST_HALF_WIDTH = 1.05;

/**
 * How far below the ground the bed's sloped sides end. The sides are laid on
 * the ground under them rather than held level with the track, so they meet it
 * on a hillside too; let in this far, they go into it rather than stopping on it.
 */
export const BALLAST_TOE_SINK = 0.03;

/**
 * The pieces `art/sculta/railway_track.sculta` models, by the names the `.glb`
 * carries them under: the rail's polished head and its iron web and foot, a
 * length of the stone bed, a sleeper, and two stones to scatter over the bed.
 */
export const RAILWAY_TRACK_PARTS = ['rail_head', 'rail_foot', 'ballast', 'sleeper', 'stone_a', 'stone_b'] as const;
export type RailwayTrackPart = (typeof RAILWAY_TRACK_PARTS)[number];
