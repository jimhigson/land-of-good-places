import { CylinderGeometry, type BufferGeometry } from 'three';
import { PALETTE } from '../../core/palette';
import { BALL_LEAST, LUMP, sphere } from '../../core/detail';
import { starGeometry } from '../../art/style/shapes';
import {
  CAR_FLOOR_RADIUS,
  CAR_PIVOT_Y,
  CAR_ROOM_RADIUS,
  CAR_WINDOW,
  HER_WINDOW,
  GONDOLA_EYE,
  roundHer,
  type CarKind,
} from './carPlan';
import { buildBench } from './bench';
import { buildBoosters } from './boosters';
import { flat, indexed, joined, painted, rib, shell, stood, type Ring } from './paintedShape';

/**
 * **The space wheel's cars**: a rocket, a flying saucer, a planet with a ring,
 * and a crescent moon with a glass bubble in its arms.
 *
 * Built once at the size they are ridden in (`carPlan.ts`) and used for both the
 * cars on the wheel in the park and the one she sits in, so what she got into
 * is what she is in. Every kind is one round room of glass: windows all the way
 * round, a glass floor, and a bench across the back for her and her pet.
 *
 * Three shapes a car: its painted body, its glass, and what it lights.
 */
export interface CarShapes {
  readonly body: BufferGeometry;
  readonly glass: BufferGeometry;
  readonly lamps: BufferGeometry;
}

/** The faint tint that says there is glass there at all; the floor has more, so that she believes in it. */
const WINDOW_GLASS = 0.13;
const FLOOR_GLASS = 0.24;

/** The four window bars, clear of the way ahead, behind and to each side. */
const CORNERS = [1, 3, 5, 7].map((eighth) => (eighth * Math.PI) / 4);
/**
 * And as she sees it: the front two as far to one side of her as to the other,
 * where the sights go by, from where she sits.
 */
const HER_CORNERS = [CORNERS[0]!, CORNERS[3]!, ...[-1, 1].map((side) => {
  const [across, ahead] = [Math.sin(HER_WINDOW.clear) * side, -Math.cos(HER_WINDOW.clear)];
  // Out from her eye along that way until it meets the glass, which is drawn round her (`roundHer`).
  const middle = GONDOLA_EYE.z * ahead;
  const far = -middle + Math.sqrt(middle * middle - GONDOLA_EYE.z ** 2 + CAR_ROOM_RADIUS ** 2);
  return Math.atan2(across * far, GONDOLA_EYE.z + ahead * far);
})];
/** The sleeve round the bar a car hangs from. */
const HANGER = 0.38;
const BAR_WIDE = 0.21;
const BAR_DEEP = 0.13;

/** What each kind's room is made of: the skin under the window, the window, and the roof over it. */
interface Room {
  readonly window: readonly Ring[];
  readonly bars: number;
  readonly seat: number;
  readonly cushion: number;
}

const round = (radius: number, y: number): Ring => [radius, radius, y];
const R = CAR_ROOM_RADIUS;

/** The glass round a room, from its sill to its head, as a dome or a straight wall. */
const DOME = (sill: number, head: number, top: number): readonly Ring[] => {
  const rings: Ring[] = [];
  for (let i = 0; i <= 5; i += 1) {
    const up = i / 5;
    // A quarter turn over from upright, flattened so there is head room at the edges.
    rings.push(round(top + (R - top) * Math.cos((up ** 1.7 * Math.PI) / 2) ** 0.8, sill + (head - sill) * up));
  }
  return rings;
};

function room(kind: CarKind): Room {
  const { sill, head } = CAR_WINDOW[kind];
  switch (kind) {
    case 'rocket':
      return { window: [round(R, sill), round(R + 0.1, 1), round(R + 0.1, 2.05), round(R, 2.6), round(1.44, head)], bars: PALETTE.slideRail, seat: PALETTE.ballPitD, cushion: PALETTE.markerLemon };
    case 'saucer':
      return { window: DOME(sill, head, 0.5), bars: PALETTE.buildingTrimDeep, seat: PALETTE.markerLilac, cushion: PALETTE.markerMint };
    case 'planet':
      return { window: [round(R + 0.05, sill), round(R + 0.1, 1.25), round(R, 2.05), round(1.42, 2.65), round(1.16, head)], bars: PALETTE.slideChuteDeep, seat: PALETTE.stonePink, cushion: PALETTE.markerSky };
    case 'moon':
      return { window: DOME(sill, head, 0.5), bars: PALETTE.moon, seat: PALETTE.skyDawnTop, cushion: PALETTE.fairyWarm };
  }
}

/** How far out the glass of a car of this kind is, `y` over its floor. */
export function glassAt(kind: CarKind, y: number): number {
  const rings = room(kind).window;
  const above = rings.findIndex(([, , high]) => high >= y);
  if (above <= 0) return above === 0 ? rings[0]![0] : 0;
  const [low, high] = [rings[above - 1]!, rings[above]!];
  return low[0] + ((high[0] - low[0]) * (y - low[2])) / (high[2] - low[2]);
}

/** How round her own car is; the others on the wheel are less, and their boosters plainer. */
export const HER_SIDES = 28;

/** What her own car's skirt and rim are painted. */
const HER_COLOURS: Readonly<Record<CarKind, readonly [skirt: number, rim: number]>> = {
  rocket: [PALETTE.buildingWall, PALETTE.slideRail],
  saucer: [PALETTE.stoneGreyLight, PALETTE.buildingTrimDeep],
  planet: [PALETTE.slideChute, PALETTE.markerLilac],
  moon: [PALETTE.skyDawnTop, PALETTE.moon],
};

/** `sides`: how round the round parts are. `from`: her own car, as it is drawn round her, is all window ({@link HER_WINDOW}); `the sun` sees neither the bench inside nor the small boosters under it. */
export function buildCar(kind: CarKind, sides: number, from: 'outside' | 'her seat' | 'the sun' = 'outside'): CarShapes {
  const hers = from === 'her seat';
  const { bars, seat, cushion, ...outside } = room(kind);
  const window = hers ? DOME(HER_WINDOW.sill, HER_WINDOW.head, HER_WINDOW.cap) : outside.window;
  const body: BufferGeometry[] = [];
  const lamps: BufferGeometry[] = [];
  const near = sides > 20;
  const skin = (rings: readonly Ring[], colour: number): void => void body.push(painted(shell(rings, sides), colour));

  // --- what every kind has ---------------------------------------------------
  for (const bearing of hers ? HER_CORNERS : CORNERS) body.push(painted(rib(window, bearing, hers ? HER_WINDOW.bar : BAR_WIDE, hers ? HER_WINDOW.bar : BAR_DEEP), bars));
  // The bar's sleeve, across the top of the car.
  if (!hers) body.push(painted(new CylinderGeometry(HANGER, HANGER, 0.9, 12), PALETTE.stoneGreyMid, stood([0, CAR_PIVOT_Y, 0], [0, 0, Math.PI / 2])));
  const bench = buildBench(sides < HER_SIDES, { base: bars, seat, rest: cushion });
  if (from === 'outside') body.push(...bench);

  const glass = [
    painted(shell(window, sides), PALETTE.glassTint, undefined, WINDOW_GLASS),
    painted(shell([[0, 0, 0], round(CAR_FLOOR_RADIUS, 0)].reverse() as Ring[], sides), PALETTE.glassTint, undefined, FLOOR_GLASS),
  ];
  // The little light over her head.
  lamps.push(painted(sphere(0.13, near ? BALL_LEAST : LUMP), PALETTE.fairyWarm, stood([0, hers ? HER_WINDOW.head - 0.04 : CAR_PIVOT_Y - HANGER - 0.05, 0], [0, 0, 0], [1, 0.8, 1])));

  if (hers) {
    // Of the kind, only what is under her or right over her: its colours, a flat rim below the sill, and a cap.
    const [skirt, rim] = HER_COLOURS[kind];
    skin([round(CAR_FLOOR_RADIUS, -0.02), round(R + 0.01, HER_WINDOW.sill)], skirt);
    skin([[R + 0.02, R + 0.02, -0.1], [R + 0.24, R + 0.24, -0.16], [R + 0.24, R + 0.24, -0.04], [R + 0.02, R + 0.02, 0.02]], rim);
    skin([round(HER_WINDOW.cap, HER_WINDOW.head), round(HER_WINDOW.cap * 0.7, HER_WINDOW.head + 0.1), [0, 0, HER_WINDOW.head + 0.13]], rim);
    if (kind === 'saucer') {
      for (let i = 0; i < 8; i += 1) {
        const bearing = ((i + 0.5) / 8) * Math.PI * 2;
        lamps.push(painted(sphere(0.12, BALL_LEAST), i % 2 ? PALETTE.fairyWarm : PALETTE.fairyPink, stood([Math.sin(bearing) * (R + 0.14), 0.02, Math.cos(bearing) * (R + 0.14)])));
      }
    }
    for (const shape of [...body, ...glass, ...lamps]) {
      const at = shape.getAttribute('position');
      for (let i = 0; i < at.count; i += 1) at.setX(i, at.getX(i) + roundHer(at.getX(i), at.getZ(i)));
    }
    return { body: joined([...body, ...bench]), glass: joined(glass), lamps: joined(lamps) };
  }

  const boosters = buildBoosters(kind, sides < HER_SIDES);
  if (from !== 'the sun') body.push(...boosters.body);
  lamps.push(...boosters.lamps);

  // --- what makes it that kind -------------------------------------------------
  const { sill, head } = CAR_WINDOW[kind];
  switch (kind) {
    case 'rocket': {
      // Under the window, a cream band and the skirt its engine blows out of; open in the middle, under the glass floor.
      skin([round(1.24, -0.32), round(CAR_FLOOR_RADIUS, -0.18), round(R - 0.02, -0.08)], PALETTE.stoneGreyMid);
      skin([round(R - 0.02, -0.08), round(R + 0.1, 0.02), round(R + 0.1, sill - 0.08), round(R, sill)], PALETTE.buildingWall);
      // The nose: a band, the cone, and a tip of its own colour.
      skin([round(1.44, head), round(1.54, head + 0.04), round(1.5, head + 0.18), round(1.36, head + 0.22)], PALETTE.slideRail);
      skin([round(1.36, head + 0.22), round(1.2, head + 0.5), round(0.94, head + 0.78), round(0.72, head + 0.96)], PALETTE.buildingWall);
      skin([round(0.72, head + 0.96), round(0.44, head + 1.16), round(0.2, head + 1.27), [0, 0, head + 1.3]], PALETTE.slideRail);
      // A round light each side of the nose.
      for (const side of [-1, 1]) lamps.push(painted(new CylinderGeometry(0.27, 0.27, 0.18, 12), PALETTE.fairyBlue, stood([side * 1.15, head + 0.58, 0], [0, 0, Math.PI / 2 - side * 0.7])));
      break;
    }
    case 'saucer': {
      skin([round(CAR_FLOOR_RADIUS - 0.08, -0.32), [CAR_FLOOR_RADIUS + 0.12, 1.75, -0.14], [1.84, 2.02, 0.08]], PALETTE.stoneGreyLight);
      skin([[1.84, 2.02, 0.08], [1.95, 2.16, 0.18], [1.95, 2.16, 0.42], [1.84, 2.02, 0.52]], PALETTE.buildingTrimDeep);
      skin([[1.84, 2.02, 0.52], [R + 0.1, 1.76, sill - 0.04], round(R, sill)], PALETTE.stoneGreyLight);
      // The cap over the dome, and its aerial.
      skin([round(0.5, head), round(0.74, head + 0.05), round(0.74, head + 0.2), round(0.5, head + 0.44), [0, 0, head + 0.56]], PALETTE.buildingTrimDeep);
      body.push(painted(new CylinderGeometry(0.08, 0.1, 0.4, 8), PALETTE.stoneGreyLight, stood([0, head + 0.68, 0])));
      lamps.push(painted(sphere(0.25, near ? BALL_LEAST : LUMP), PALETTE.fairyPink, stood([0, head + 1.02, 0])));
      for (let i = 0; i < 8; i += 1) {
        const bearing = ((i + 0.5) / 8) * Math.PI * 2;
        lamps.push(painted(sphere(0.18, LUMP), i % 2 ? PALETTE.fairyWarm : PALETTE.fairyPink, stood([Math.sin(bearing) * 1.77, 0.6, Math.cos(bearing) * 1.9])));
      }
      break;
    }
    case 'planet': {
      // Bands round it, as on a big planet of gas, under her window and over it.
      const foot = sill - 0.02;
      skin([round(CAR_FLOOR_RADIUS - 0.25, -0.3), round(CAR_FLOOR_RADIUS - 0.05, -0.1)], PALETTE.slideChuteDeep);
      skin([round(CAR_FLOOR_RADIUS - 0.05, -0.1), round(CAR_FLOOR_RADIUS + 0.03, 0.02)], PALETTE.pathEdge);
      skin([round(CAR_FLOOR_RADIUS + 0.03, 0.02), round(R - 0.02, foot * 0.55)], PALETTE.slideChute);
      skin([round(R - 0.02, foot * 0.55), round(R + 0.05, sill)], PALETTE.slideRail);
      skin([round(1.16, head), round(1.06, head + 0.13)], PALETTE.slideRail);
      skin([round(1.06, head + 0.13), round(0.9, head + 0.28)], PALETTE.slideChute);
      skin([round(0.9, head + 0.28), round(0.68, head + 0.42)], PALETTE.pathEdge);
      skin([round(0.68, head + 0.42), round(0.42, head + 0.55)], PALETTE.slideChuteDeep);
      skin([round(0.42, head + 0.55), [0, 0, head + 0.64]], PALETTE.slideChute);
      // The ring: low in front of her, high behind, so the way ahead is clear.
      const turn = stood([0, 0.72, 0], [0.28, 0, 0]);
      const ring = (inX: number, inZ: number, outX: number, outZ: number, half: number, colour: number): void => {
        const [midX, midZ] = [(inX + outX) / 2, (inZ + outZ) / 2];
        body.push(painted(shell([[inX, inZ, -half * 0.6], [midX, midZ, -half], [outX, outZ, -half * 0.6], [outX, outZ, half * 0.6], [midX, midZ, half], [inX, inZ, half * 0.6], [inX, inZ, -half * 0.6]], sides), colour, turn));
      };
      // Two, with the gap between them that says it is a planet's.
      ring(1.73, 1.8, 1.82, 1.99, 0.05, PALETTE.markerLemon);
      ring(1.87, 2.06, 1.98, 2.3, 0.06, PALETTE.markerLilac);
      // Its storm, an oval in the bands over her window, and a small one behind.
      for (const [bearing, up, size] of [[2.5, 0.2, 0.3], [-0.6, 0.34, 0.2]] as const) {
        const out = up < 0.3 ? 0.99 : 0.79;
        body.push(painted(sphere(size, near ? BALL_LEAST : LUMP), PALETTE.stonePink, stood([Math.sin(bearing) * out, head + up, Math.cos(bearing) * out], [0, bearing, 0], [1, 0.42, 0.42])));
      }
      break;
    }
    case 'moon': {
      skin([round(CAR_FLOOR_RADIUS - 0.2, -0.22), round(CAR_FLOOR_RADIUS + 0.02, 0), round(R, sill)], PALETTE.skyDawnTop);
      skin([round(0.5, head), round(0.7, head + 0.05), round(0.7, head + 0.2), round(0.45, head + 0.4), [0, 0, head + 0.5]], PALETTE.skyDawnTop);
      body.push(painted(crescent(near ? 20 : 11), PALETTE.moon));
      // Craters, on both its cheeks.
      for (const side of [-1, 1]) {
        for (const [y, z, size] of [[1.95, 1.95, 0.21], [1.1, 1.98, 0.3], [2.65, 1.5, 0.18], [0.3, 1.58, 0.21]] as const) {
          body.push(painted(new CylinderGeometry(size, size * 1.15, 0.1, near ? 12 : 8), PALETTE.snowPrint, stood([side * crescentHalf(y, z), y, z], [0, 0, Math.PI / 2])));
        }
      }
      // A star off the tip of its top horn, over her window rather than in it.
      const tip = HORNS[1] + 0.2;
      lamps.push(painted(starGeometry(0.6, 0.18, 5, 0, Math.PI), PALETTE.fairyWarm, stood([0, OUTER.y + Math.sin(tip) * OUTER.radius, OUTER.z + Math.cos(tip) * OUTER.radius], [0, Math.PI / 2, 0])));
      break;
    }
  }
  return { body: joined(body), glass: joined(glass), lamps: joined(lamps) };
}

// --- the crescent ------------------------------------------------------------------

/** Its two circles, in the plane of `Z` and `Y`: the inner one is what the glass sits in. */
const OUTER = { z: 0.22, y: 1.47, radius: 2.1 } as const;
const INNER_RADIUS = 1.38;
/** Where it starts under her and ends over the window, as bearings from straight behind her, upward. */
const HORNS = [-1.42, 1.98] as const;
const THICK_HALF = 0.74;

/** At `along` it (0 to 1): the bearing, how thick, and how far to each side. */
function crescentAt(along: number): { bearing: number; inner: number; outer: number; half: number } {
  const bearing = HORNS[0] + (HORNS[1] - HORNS[0]) * along;
  const full = Math.sin(Math.PI * along) ** 0.7;
  const outer = OUTER.radius;
  return { bearing, inner: outer - 0.05 - (outer - 0.05 - INNER_RADIUS) * full, outer, half: 0.05 + (THICK_HALF - 0.05) * full };
}

/** How far to the side its cheek is, at a point of it. */
function crescentHalf(y: number, z: number): number {
  const bearing = Math.atan2(y - OUTER.y, z - OUTER.z);
  return crescentAt((bearing - HORNS[0]) / (HORNS[1] - HORNS[0])).half;
}

function crescent(steps: number): BufferGeometry {
  const at: number[] = [];
  const corners: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const { bearing, inner, outer, half } = crescentAt(i / steps);
    const deep = outer - inner;
    // Six corners: a flat cheek each side, a round back.
    for (const [out, side] of [[inner, -0.6], [inner, 0.6], [inner + deep * 0.3, 1], [inner + deep * 0.75, 1], [outer, 0.45], [outer, -0.45], [inner + deep * 0.75, -1], [inner + deep * 0.3, -1]] as const) {
      at.push(side * half, OUTER.y + Math.sin(bearing) * out, OUTER.z + Math.cos(bearing) * out);
    }
  }
  const n = 8;
  for (let i = 0; i < steps; i += 1) for (let k = 0; k < n; k += 1) {
    const [a, b] = [i * n + k, i * n + ((k + 1) % n)];
    corners.push(a, a + n, b + n, a, b + n, b);
  }
  for (let k = 1; k + 1 < n; k += 1) corners.push(0, k, k + 1, steps * n, steps * n + k + 1, steps * n + k);
  return steps > 14 ? indexed(at, corners) : flat(at, corners);
}
