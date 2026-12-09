/**
 * **Can a child get into the fountain, can she get out, and is she left alone
 * when she is only walking past?** Measured on one built park, by her body.
 *
 * The one owner of the question. `test/procgen`'s `aTapOnTheFountainWadesIn`
 * asks it of every supported park, on the park that suite has already built,
 * and `scripts/check-fountain-hop.mts` asks it of whatever park its process
 * builds.
 *
 * The fountain is drawn as a basin (its floor 0.16 m up) inside a wall and a
 * rim whose crest stands 1.27 m over the plaza, and her body stands on what is
 * drawn. So getting in is a jump, as Jim asked of it (29 August 2026: *"make
 * the fountain wall hoppable"*), and so is getting out; walking up to it, the
 * wall stops her. Each clause walks her body (`CharacterBody`, her size and
 * her rules) at the rim on {@link BEARINGS} bearings — once just walking, once
 * jumping whenever she lands — and counts who ends up on the other side.
 *
 * The people standing about (everyone in `PEOPLE_GROUPS`: the crowd, her
 * companions, her own body if she has one yet) are taken out of the world while
 * it measures and put back after: they are not what is measured, and a child
 * of the crowd on the plaza would stop a walk for a reason that is not the
 * fountain.
 *
 * It returns every clause with its verdict, so a passing run can still say
 * what it measured (the numbers are in the text of each clause).
 */
import { Vector3 } from 'three';
import { BOWL_RADIUS, type Fountain } from './Fountain';
import { JUMP_SPEED, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../core/constants';
import { KID_HEIGHT } from '../art/models/kidHeight';
import { CharacterBody } from '../physics/CharacterBody';
import { PEOPLE_GROUPS, type Collider, type Physics } from '../physics/Physics';
import { terrainHeight } from './terrain';

export interface FountainHopClause {
  readonly ok: boolean;
  readonly what: string;
}

/** How many bearings round the rim each walk is tried on. */
const BEARINGS = 24;
/** How long each walk at the rim lasts, seconds: time enough for a run-up, a few jumps, and to cross the basin. */
const WALK_SECONDS = 5;
const DT = 1 / 60;
/** What a walk is: past the water's edge by this much, metres, either way. */
const CROSSED = 0.3;

export function measureFountainHop(
  fountain: Fountain,
  /** Whatever holds the park's physics world (`World`, or a harness's collision world). */
  collision: { readonly physics: Physics },
  /** The walk sampler (`HeadlessPark.sample`): unused — her body stands on what is drawn. Transitional (#891). */
  _parkSample: (x: number, z: number, y: number) => number,
): FountainHopClause[] {
  const clauses: FountainHopClause[] = [];
  const check = (ok: boolean, what: string): void => {
    clauses.push({ ok, what });
  };
  const physics = collision.physics;
  physics.flush();
  const centre = fountain.centre;
  const rim = fountain.rimRadius;
  // In the water: the ring between the fountain's solid middle (the bowl, at
  // her shoulders) and the rim, which is where a wading child stands.
  const inWater = (BOWL_RADIUS + PLAYER_RADIUS + 0.35 + (rim - 0.3 - PLAYER_RADIUS - 0.1)) / 2;
  const outside = rim + 2.5;

  // The people, out of the way for the measurement and back afterwards.
  const people: Collider[] = [];
  physics.world.forEachCollider((c) => {
    if (c.isEnabled() && c.collisionGroups() === PEOPLE_GROUPS) people.push(c);
  });
  for (const c of people) c.setEnabled(false);
  physics.stepWorld();
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'fountain hop');
  const direction = new Vector3();

  /** Her body stood on whatever is under `(r, bearing)` from the fountain's centre. */
  const standAt = (r: number, bearing: number): boolean => {
    const x = centre.x + Math.cos(bearing) * r;
    const z = centre.z + Math.sin(bearing) * r;
    const floor = body.floorBelow(x, terrainHeight(x, z) + 3, z, 6);
    if (!floor) return false;
    body.place(floor.x, floor.y, floor.z);
    return true;
  };
  /** Walks her from `fromR` towards `toR` along `bearing`, jumping whenever she lands if `jump`; where she ends, from the centre. */
  const walk = (fromR: number, toR: number, bearing: number, jump: boolean): number => {
    if (!standAt(fromR, bearing)) return fromR;
    direction.set(Math.cos(bearing), 0, Math.sin(bearing)).multiplyScalar(Math.sign(toR - fromR) * PLAYER_MAX_SPEED);
    for (let t = 0; t < WALK_SECONDS; t += DT) {
      body.velocity.copy(direction);
      if (jump && body.supported && body.vUp <= 0) body.vUp = JUMP_SPEED;
      body.move(DT);
      physics.step(DT);
    }
    return Math.hypot(body.feet.x - centre.x, body.feet.z - centre.z);
  };

  try {
    let walkedIn = 0;
    let walkedOut = 0;
    let jumpedIn = 0;
    let jumpedOut = 0;
    let unstood = 0;
    for (let i = 0; i < BEARINGS; i += 1) {
      const bearing = ((i + 0.5) / BEARINGS) * Math.PI * 2;
      if (!standAt(outside, bearing) || !standAt(inWater, bearing)) unstood += 1;
      if (walk(outside, 0, bearing, false) < rim - CROSSED) walkedIn += 1;
      if (walk(inWater, outside, bearing, false) > rim + CROSSED) walkedOut += 1;
      if (walk(outside, 0, bearing, true) < rim - CROSSED) jumpedIn += 1;
      if (walk(inWater, outside, bearing, true) > rim + CROSSED) jumpedOut += 1;
    }
    check(unstood === 0, `her body stands in the water and on the plaza on every bearing (${BEARINGS - unstood}/${BEARINGS})`);
    check(
      walkedIn === 0,
      `walking past the fountain keeps her dry: walked at the rim from ${outside.toFixed(1)} m out, ` +
        `${walkedIn}/${BEARINGS} bearings got into the water`,
    );
    check(
      jumpedOut === BEARINGS,
      `a child in the water gets out again, jumping — the basin is not a trap: ` +
        `${jumpedOut}/${BEARINGS} bearings (walking alone, ${walkedOut}/${BEARINGS})`,
    );
    check(
      jumpedIn > 0,
      `a child on the plaza can jump into the water: ${jumpedIn}/${BEARINGS} bearings`,
    );
  } finally {
    body.dispose();
    for (const c of people) c.setEnabled(true);
    physics.stepWorld();
  }
  return clauses;
}
