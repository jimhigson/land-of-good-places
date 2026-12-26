import { PLANET_RADIUS } from '../../src/world/geo';

/**
 * **How much bigger the planet is than the one these tests' numbers were
 * measured on** (220 m). The planet grows with the park (`parkSize.ts`: 272.9 m
 * since the rides of #1073), and a ball twice the size is the same ball twice
 * the size: a place this many times further out leans by the same angle, and a
 * flat floor this many times wider leaves the ground by this many times more.
 * So a control is measured at `157 * PLANET_SCALE` and keeps its angle and its
 * threshold, instead of drifting towards "the ground is flat" at each growth.
 */
export const PLANET_SCALE = PLANET_RADIUS / 220;
