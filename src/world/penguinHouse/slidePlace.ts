import { PLANET_PULL } from '../../core/constants';
import { SLIDE, slidePath, STEPS, STEPS_FOOT_X, type Spot } from './layout';

export * from './layout';

/** **Down the ice slide, and up to it**, for the penguins and for her pets, who are moved along it. Places are in the picture's frame. */
const PATH = slidePath();
/** How far along the slide each point of it is, metres. */
const ALONG: readonly number[] = PATH.reduce<number[]>((far, p, i) => {
  const before = PATH[i - 1];
  far.push(before ? far[i - 1]! + Math.hypot(p.x - before.x, p.y - before.y, p.z - before.z) : 0); // flat-ok: the hall is its own flat space, off the sphere
  return far;
}, []);
/** The points of the path up to this one go round. */
const BENDS_TILL = PATH.length - 7;
export const SLIDE_LENGTH = ALONG[ALONG.length - 1]!;
/** How far up the banked side whoever goes round fast is carried: the bend of the trough's own side, metres. */
const TROUGH_ROUND = 0.8;

export interface SlidePlace { x: number; y: number; z: number; slope: number; facing: number; lean: number }
export const placeOnSlide = (): SlidePlace => ({ x: 0, y: 0, z: 0, slope: 0, facing: 0, lean: 0 });

/** A place on the slide, `s` metres down it, for somebody going round it at `speed`: up the banked side, as far as that leans it. */
export function onSlide(s: number, out: SlidePlace, speed = 0): void {
  let i = 1;
  while (i < PATH.length - 1 && ALONG[i]! < s) i += 1;
  const [a, b] = [PATH[i - 1]!, PATH[i]!];
  const long = ALONG[i]! - ALONG[i - 1]!;
  const k = Math.min(1, Math.max(0, (s - ALONG[i - 1]!) / long));
  out.slope = (a.y - b.y) / long; // flat-ok: the hall is its own flat space, off the sphere
  out.facing = Math.atan2(b.x - a.x, b.z - a.z);
  // It eases onto the bank at the top, and off it on the straight.
  const straight = SLIDE_LENGTH - ALONG[BENDS_TILL]!;
  const bent = Math.min(1, s / 2) * Math.min(1, Math.max(0, (SLIDE_LENGTH - s) / straight));
  out.lean = Math.atan((speed * speed * bent) / (PLANET_PULL * Math.hypot(a.x - SLIDE.x, a.z - SLIDE.z)));
  const aside = Math.sin(out.lean) * TROUGH_ROUND;
  out.x = a.x + (b.x - a.x) * k - Math.cos(out.facing) * aside;
  out.y = a.y + (b.y - a.y) * k + (1 - Math.cos(out.lean)) * TROUGH_ROUND; // flat-ok: as above
  out.z = a.z + (b.z - a.z) * k + Math.sin(out.facing) * aside;
}

/** Round the slide's run-out and the steps, rather than into them. */
export function wayTo(from: Spot, to: Spot): Spot[] {
  const front = (p: Spot): boolean => p.x > -0.6 && p.z > -1.4;
  const pocket = (p: Spot): boolean => p.x > -0.6 && p.z <= -1.4;
  const round: Spot = { x: -1.1, z: -0.2 };
  const back: Spot = { x: -1.1, z: -3.7 };
  const way: Spot[] = [];
  if (front(from) && !front(to)) way.push(round);
  if (pocket(from) && front(to)) way.push(back, round);
  if (front(from) && pocket(to)) way.push(back);
  if (!front(from) && !pocket(from) && front(to)) way.push(round);
  if (to.z < -7.4 && from.z > -7.4 && from.x > STEPS_FOOT_X - 0.4) way.push({ x: STEPS_FOOT_X - 0.9, z: -6.8 });
  return [...way, to];
}

/** The way from there up the steps to the top of the slide. */
export const steps = (from: Spot): Spot[] => [...wayTo(from, { x: STEPS_FOOT_X - 0.6, z: STEPS.z }), { x: STEPS.topX + 0.4, z: STEPS.z }, { x: SLIDE.x - 0.5, z: STEPS.z }];
