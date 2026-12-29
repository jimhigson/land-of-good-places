import { Vector3 } from 'three';
import { lazyView } from '../../boot/lazyView';
import { BUILDING_HALF_Z, BUILDING_WALL_THICKNESS } from '../../core/constants';
import {
  CASTLE_TOWERS,
  CASTLE_WALL_HEIGHT,
  ROOF_EDGE_X,
  ROOF_PARAPET_THICKNESS,
  distanceOutsideTowerLocal,
  worldToCastle,
} from '../building/layout';
import { CHUTE_ENVELOPE, chuteCurve } from '../building/SlideRide';
import { SLIDE_PLAN } from './plan';
import { STEPS_HALF_WIDTH, STEPS_PLATFORM_LENGTH, STEPS_POLE_ACROSS, STEPS_RAIL_HEIGHT } from './stepsSize';

/**
 * **The steps up to the top of the ginormous slide, in both of the places they
 * stand** — the one owner of how high they are and where.
 *
 * Jim, 25 December 2026: *"the top of the slide on the castle sometimes reaches
 * higher than the top of the castle. In this case, put classic slide stairs
 * (modelled) to get up to the start, on the top of the castle, and make the
 * rooftop scene match it."* Measured on the sixteen checked-in parks, it is
 * higher on every one: the chute's floor starts 2.8 to 5.6 m over the roof.
 *
 * The castle's roof seen from the park and the roof garden she stands on are
 * two different places, 600 m apart and at different sizes. The **height** is
 * one number for both, {@link SlideStepsPlace.rise}, read off the chute as it is
 * built; where each flight stands is that roof's own.
 */
export interface SlideStepsPlace {
  /** The middle of the platform's front edge, where the chute begins: roof-local plan metres. */
  readonly x: number;
  readonly z: number;
  /** The way the steps climb, about up: 0 is +Z. */
  readonly yaw: number;
  /** The platform's top over the roof's floor, metres. */
  readonly rise: number;
  /** How far behind the platform's front edge its two poles stand on the roof, metres. */
  readonly poles: number;
}

/** The platform's top is this far under the chute's floor: a lip she never feels, and no shared plane. */
const UNDER_THE_CHUTE = 0.02;
/** The chute's middle line over the roof's floor, where it starts at the platform's front. */
export function slideTopOver(place: SlideStepsPlace): number {
  return place.rise + UNDER_THE_CHUTE + CHUTE_ENVELOPE.below;
}
/** Where the poles stand when nothing is in their way: just under the platform's back edge. */
const POLES_UNDER = STEPS_PLATFORM_LENGTH - 0.15;
/** The steps keep this clear of the castle's corner towers, metres. */
const TOWER_CLEAR = 0.12;
/** The poles stand this far in from the battlement, metres. */
const POLE_CLEAR = 0.2;
/** Turn a step at a time, up to the most the platform's round front still meets the chute at. */
const TURN_STEP = Math.PI / 90;
const MOST_TURN = Math.PI / 6;

/** The way the steps climb, as a plan direction. */
export function stepsForward(place: SlideStepsPlace): { readonly x: number; readonly z: number } {
  return { x: Math.sin(place.yaw), z: Math.cos(place.yaw) };
}

/** The roof-local point `across` and `behind` the middle of the platform's front edge. */
export function stepsPoint(place: SlideStepsPlace, across: number, behind: number): { readonly x: number; readonly z: number } {
  const f = stepsForward(place);
  return { x: place.x + f.z * across - f.x * behind, z: place.z - f.x * across - f.z * behind };
}

/** How far behind the platform's front edge the flight's foot is: it falls a metre a metre. */
export function stepsFootBehind(place: SlideStepsPlace): number {
  return STEPS_PLATFORM_LENGTH + place.rise;
}

/** Whether a disc on the roof's floor touches the steps' footprint. */
export function stepsCover(place: SlideStepsPlace, x: number, z: number, radius: number): boolean {
  const f = stepsForward(place);
  const dx = x - place.x;
  const dz = z - place.z;
  const behind = -(dx * f.x + dz * f.z);
  const across = dx * f.z - dz * f.x;
  return Math.abs(across) < STEPS_HALF_WIDTH + radius && behind > -radius && behind < stepsFootBehind(place) + radius;
}

/** How far past the flight's foot she stands to start up it, metres: her body (0.62 m round) clear of the first tread. */
const STAND_OFF = 1;

/**
 * **The way up**, roof-local with `y` over the roof's floor: a stride short of
 * the foot, the foot, the top of the slope, and the platform's middle, where
 * she sits down on the slide.
 */
export function stepsWalk(place: SlideStepsPlace): readonly { readonly x: number; readonly y: number; readonly z: number }[] {
  const foot = stepsFootBehind(place);
  return [
    { ...stepsPoint(place, 0, foot + STAND_OFF), y: 0 },
    { ...stepsPoint(place, 0, foot), y: 0 },
    { ...stepsPoint(place, 0, STEPS_PLATFORM_LENGTH), y: place.rise },
    { ...stepsPoint(place, 0, STEPS_PLATFORM_LENGTH / 2), y: place.rise },
  ];
}

/** Is she stood on the platform, `height` over the roof's floor? A stride on from the top step, not on the roof under it. */
export function onStepsPlatform(place: SlideStepsPlace, x: number, z: number, height: number): boolean {
  if (Math.abs(height - place.rise) > PLATFORM_REACH) return false;
  const f = stepsForward(place);
  const dx = x - place.x;
  const dz = z - place.z;
  return Math.abs(dx * f.z - dz * f.x) < STEPS_HALF_WIDTH && dx * f.x + dz * f.z > -(STEPS_PLATFORM_LENGTH - 0.2);
}
/** How far off the platform's height her feet may be and be on it, metres: a small hop's. */
const PLATFORM_REACH = 0.6;

const onCastle = new WeakMap<object, SlideStepsPlace>();
const onRoof = new WeakMap<object, SlideStepsPlace>();

/**
 * Worked out once for each slide the driver decides, not at every read: the
 * castle's zones ask where the steps are in every frame of the game, and
 * trying them against the towers each time took over a millisecond of it.
 */
function oncePerSlide(known: WeakMap<object, SlideStepsPlace>, work: () => SlideStepsPlace): SlideStepsPlace {
  const { points } = SLIDE_PLAN;
  if (!Array.isArray(points)) return work(); // the import-time scan's inert stub
  let place = known.get(points);
  if (!place) known.set(points, (place = work()));
  return place;
}

/** On the castle in the park, castle-local: from the chute's own start, over the battlement, down onto the roof. */
export const CASTLE_SLIDE_STEPS: SlideStepsPlace = lazyView(() => oncePerSlide(onCastle, castlePlace));

function castlePlace(): SlideStepsPlace {
  const curve = chuteCurve(SLIDE_PLAN.points);
  const start = worldToCastle(curve.getPointAt(0, new Vector3()), new Vector3());
  const on = worldToCastle(curve.getPointAt(1 / curve.getLength(), new Vector3()), new Vector3());
  const along = Math.atan2(on.x - start.x, on.z - start.z);
  const rise = start.y - CASTLE_WALL_HEIGHT - CHUTE_ENVELOPE.below - UNDER_THE_CHUTE;
  // Straight on from the chute, or turned the least that clears the corner towers.
  for (let turn = 0; turn <= MOST_TURN; turn += TURN_STEP) {
    for (const yaw of [along + turn, along - turn]) {
      const place = { x: start.x, z: start.z, yaw, rise, poles: POLES_UNDER };
      if (clearsTowers(place)) return { ...place, poles: polesInsideTheBattlement(place) };
    }
  }
  throw new Error(`the slide's steps: no way down onto the castle's roof from (${start.x.toFixed(2)}, ${start.z.toFixed(2)}) clears its towers`);
}

/** In the roof garden, floor-local: the platform round the place the ride has always been boarded, the chute going out over the battlement. */
export const ROOF_SLIDE_STEPS: SlideStepsPlace = lazyView(() => oncePerSlide(onRoof, roofPlace));

const roofPlace = (): SlideStepsPlace => ({
  // On the gap the slide leaves by, or as near it as keeps the flight off the east battlement.
  x: Math.min(SLIDE_PLAN.entryX, ROOF_EDGE_X - ROOF_PARAPET_THICKNESS - STEPS_HALF_WIDTH - 0.1),
  z: SLIDE_PLAN.entryZ + STEPS_PLATFORM_LENGTH / 2,
  yaw: 0,
  rise: CASTLE_SLIDE_STEPS.rise,
  // Up out of the battlement's stone, under the platform's front edge: stood on the
  // floor, they and the battlement shut her out of the corner behind the steps.
  poles: 0,
});

const _probe = /* @__PURE__ */ new Vector3();

/** Is every edge of the platform, the flight and their handrails clear of the corner towers? */
function clearsTowers(place: SlideStepsPlace): boolean {
  const foot = stepsFootBehind(place);
  for (let behind = 0; behind <= foot; behind += 0.1) {
    const top = place.rise - Math.max(0, behind - STEPS_PLATFORM_LENGTH);
    for (const across of [-STEPS_HALF_WIDTH, STEPS_HALF_WIDTH]) {
      const at = stepsPoint(place, across, behind);
      for (const up of [-0.3, 0, STEPS_RAIL_HEIGHT]) {
        _probe.set(at.x, CASTLE_WALL_HEIGHT + top + up, at.z);
        for (const tower of CASTLE_TOWERS) if (distanceOutsideTowerLocal(tower, _probe) < TOWER_CLEAR) return false;
      }
    }
  }
  return true;
}

/** The nearest the poles can stand to the platform's front with both feet on the roof, inside the south wall. */
function polesInsideTheBattlement(place: SlideStepsPlace): number {
  const inside = BUILDING_HALF_Z - BUILDING_WALL_THICKNESS / 2 - POLE_CLEAR;
  let behind = POLES_UNDER;
  while (Math.max(stepsPoint(place, STEPS_POLE_ACROSS, behind).z, stepsPoint(place, -STEPS_POLE_ACROSS, behind).z) > inside) behind += 0.05;
  return behind;
}
