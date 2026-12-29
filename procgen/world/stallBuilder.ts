import { STALL_LAYOUT_IDS, STALL_PLACEMENTS, STALL_STAND_DISTANCE, clearStallShifts, setStallShift, stallShift, type StallPlacement } from '../../src/minigames/stallPlacement';
import { shapesOverlap, type Claim, type GroundClaims } from '../../src/boot/groundClaims';
import { boothBoxFor, boothClaims, type BoothBox } from '../../src/minigames/boothFootprint';
import { PLAYER_RADIUS } from '../../src/core/constants';
import { placedEntry } from '../../src/world/parkLayout';
import { ANCHORS_BY_ID } from '../../src/world/anchors';
import type { Physics } from '../../src/physics/Physics';
import { KID_HEIGHT } from '../../src/art/models/kidHeight';
import { refusal, type FeatureBuilder, type Increment, type Refusal } from '../boot/featureBuilder';
import { PARK_BOUNDARY } from '../../src/world/boundary';
import { clearOfFootprints } from './parkLayout';
import { STALL_SHIFT_REACH, type BoothRelocator } from '../../src/world/stallsFeature';
import { BOOTH_RIDES, boothApproach, boothOpenGround, boothSpotCost, boothSpots, hasTicketBooth } from '../../src/world/ticketBooth/spots';
/**
 * **The stalls' builder** — which booths stand, and where one steps aside to.
 * Moved verbatim from `src/world/stallsFeature.ts`, which keeps the booth
 * relocation types. Build-time only.
 */

/** Rings tried, nearest first: a booth always makes the smallest move that works. */
const SHIFT_RING_STEP = 0.3;

const SHIFT_BEARINGS = 16;


/** How finely a candidate booth's body is swept against the collision world. */
const BODY_SAMPLE_STEP = 0.35;


/** The stalls, in the order {@link STALL_PLACEMENTS} declares them. */
function stallIds(): readonly string[] {
  return Object.keys(STALL_PLACEMENTS);
}


function placementOf(id: string): StallPlacement {
  const placement = (STALL_PLACEMENTS as Readonly<Record<string, StallPlacement>>)[id];
  if (!placement) throw new Error(`stalls: no placement for '${id}'`);
  return placement;
}


function standOf(placement: StallPlacement): readonly [number, number] {
  const reach = placement.standDistance ?? STALL_STAND_DISTANCE;
  return [
    placement.position[0] + Math.sin(placement.facing) * reach,
    placement.position[1] + Math.cos(placement.facing) * reach,
  ];
}


/**
 * The claims one booth commits: its four walls as the ground it occupies, and
 * its stand point as ground a child must be able to stand on.
 *
 * The `walkable` claim is the point of the exercise as much as the footprint
 * is. `keepOutsFor` is this repo's one owner of where a child has to be able to
 * stand, and a counter with nothing to stand at is a shop she cannot use — so
 * the stand spot is published, and anything solid that would sit on it is
 * refused by the registry rather than found by a six-year-old.
 */
function claimsFor(id: string, placement: StallPlacement): Claim[] {
  const box = boothBoxFor(id);
  const [sx, sz] = standOf(placement);
  return [
    ...boothClaims(placement.position[0], placement.position[1], placement.facing, box),
    { kind: 'walkable', shape: { shape: 'disc', x: sx, z: sz, radius: PLAYER_RADIUS } },
    // A ride's ticket booth is seen from the path, and the way to it is open.
    ...(hasTicketBooth(id)
      ? boothOpenGround(placement.position, boothApproach(BOOTH_RIDES[id], ANCHORS_BY_ID[id].position, ANCHORS_BY_ID[id].entrance, placement.position))
      : []),
  ];
}


/** The ground round the rides' ticket booths that a child walks, for whatever is placed before the booths are ({@link claimsFor}). */
export function groundRoundTheBooths(): readonly Claim[] {
  return stallIds().filter(hasTicketBooth).flatMap((id) => claimsFor(id, placementOf(id)).filter(({ kind }) => kind === 'walkable'));
}

/** Every point a candidate booth's body covers, at {@link BODY_SAMPLE_STEP}. */
function* bodyPoints(x: number, z: number, yaw: number, box: BoothBox): Generator<[number, number], void, void> {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  for (let lx = -box.halfWidth; lx <= box.halfWidth + 1e-9; lx += BODY_SAMPLE_STEP) {
    for (let lz = box.back; lz <= box.front + 1e-9; lz += BODY_SAMPLE_STEP) {
      yield [x + lx * cos + lz * sin, z - lx * sin + lz * cos];
    }
  }
}


/**
 * **Where the paving that serves this booth ends** — the point a child walks
 * to the counter *from*, and so the point the straight-line gate in
 * {@link stallBuilder}'s `accepts` marches from.
 *
 * Total on purpose. Seven booths have a plot of their own and it is that
 * plot's doormat. The ferris kiosk has no plot — `ferrisKiosk()` places it
 * *by relation*, beside the wheel's deck on the near side of its entrance —
 * so its spur end is that entrance, which is a plot doormat too
 * (`anchors.ts` builds `entrance` from a `placedEntry`'s `entranceX/entranceZ`,
 * and `paths.ts` paves to it). Same question, same kind of answer, asked of
 * the same owner that decided where the kiosk stands.
 *
 * **It throws rather than returning null**, and that is the point of it. The
 * first cut guarded the march with `if (layoutId)`, which meant the one booth
 * with no plot silently skipped the test this class calls the one that
 * decides — reachable by nothing today, which is exactly how a silent skip
 * survives long enough to matter. A stall added later with neither a plot nor
 * a stated relation now fails loudly, here, instead of quietly getting a
 * weaker gate than every other booth.
 */
function spurEndFor(id: string): readonly [number, number] {
  const layoutId = STALL_LAYOUT_IDS[id];
  if (layoutId) {
    const entry = placedEntry(layoutId);
    return [entry.entranceX, entry.entranceZ];
  }
  if (id === 'spaceFerrisWheel') return ANCHORS_BY_ID.ferrisWheel.entrance;
  if (hasTicketBooth(id)) return ANCHORS_BY_ID[id].entrance;
  throw new Error(
    `stalls: '${id}' has no plot in STALL_LAYOUT_IDS and no stated relation, so there is no spur ` +
      'end to measure its counter from. Give it one, or it gets a weaker acceptance gate than ' +
      'every other booth and nothing says so — see spurEndFor in world/stallsFeature.ts.',
  );
}


/**
 * **The stalls builder of a park that was not searched** — one hydrated from
 * its park file — picked up where the search left it: every booth the registry
 * holds a `stalls` section for, committed in ledger order, against the hydrated
 * park's own collision world, registry and booths.
 *
 * `scripts/lib/stallAccommodate.mts` needs it so `check:stall-accommodate` can
 * be asked of a checked-in park (`validate:parks`) without solving the seed
 * again. It is the same {@link stallBuilder}: only `committed` is supplied
 * rather than grown by `advance()`, and a hydrated registry holds exactly the
 * sections the search committed (`worldPhase.ts`' `hydrateWorldPhase`).
 *
 * Null when the registry's `stalls` sections are not 0..n-1 over a prefix of
 * {@link STALL_PLACEMENTS}' order — then there is no ledger to resume, and the
 * caller must say so rather than measure some other builder.
 */
export function resumedStallBuilder(
  physics: Physics,
  claims: GroundClaims,
  relocator: BoothRelocator,
): FeatureBuilder | null {
  const sections = claims.contributionsOf('stalls').map(([section]) => section);
  const ids = stallIds();
  if (sections.length === 0 || sections.length > ids.length || sections.some((section, i) => section !== i)) return null;
  return stallBuilder(physics, claims, relocator, ids.slice(0, sections.length));
}


export function stallBuilder(
  physics: Physics,
  claims: GroundClaims,
  relocator: BoothRelocator,
  alreadyCommitted: readonly string[] = [],
): FeatureBuilder {
  /** Stall ids committed so far, in ledger order — a section index is an index into this. */
  const committed: string[] = [...alreadyCommitted];

  /**
   * Is `(x, z)` a spot this booth may stand at? Every question the placement
   * rules have ever asked of a stall, asked again: clear of every other
   * feature's claims and of the asker's refused ones, clear of the real
   * collision world (the castle, the railway, a bridge ramp — none of which
   * is in the registry), inside the park, off every plot but its own, and —
   * the one that decides it — with a counter a child can still reach.
   *
   * The booth's own colliders must already be withdrawn, or it refuses itself.
   */
  const accepts = (id: string, x: number, z: number, keepClearOf: readonly Claim[]): boolean => {
    const base = placementOf(id);
    const candidate: StallPlacement = { ...base, position: [x, z] };
    const box = boothBoxFor(id);
    if (PARK_BOUNDARY.distanceToEdge(x, z) < box.halfWidth + PLAYER_RADIUS) return false;
    const layoutId = STALL_LAYOUT_IDS[id];
    // Off every plot but the booth's own. The ferris kiosk has no plot of its
    // own — it belongs beside the wheel's entrance — so it is asked with no
    // exception, which is the stricter question and the right one for it.
    // A ticket booth stands against its ride, by the rule that says how close.
    const ride = hasTicketBooth(id) ? ANCHORS_BY_ID[id] : null;
    if (ride && hasTicketBooth(id) && boothSpotCost(BOOTH_RIDES[id], ride.position, ride.entrance, [x, z]) === null) return false;
    if (!clearOfFootprints(x, z, box.halfWidth, layoutId ?? ride?.id)) return false;
    const wanted = claimsFor(id, candidate);
    if (claims.blockers('stalls', wanted).length > 0) return false;
    if (wanted.some((claim) => keepClearOf.some((other) => shapesOverlap(claim.shape, other.shape)))) return false;
    // **The registry cannot answer this one.** Every booth is a section of the
    // one `stalls` feature, and the registry never refuses a feature by its
    // own claims — a street may branch from itself — so `blockers` above is
    // blind to the other seven booths. Their bodies are caught by the
    // physics sweep below (their solids are made; only this booth's have
    // been withdrawn), but their **stand points** are not solid and would be
    // walked onto silently. Asked explicitly.
    for (const other of committed) {
      if (other === id) continue;
      const theirs = claimsFor(other, placementOf(other));
      if (wanted.some((claim) => theirs.some((their) => shapesOverlap(claim.shape, their.shape)))) return false;
    }
    for (const [px, pz] of bodyPoints(x, z, candidate.facing, box)) {
      if (!physics.groundClear(px, pz, box.wallHalfThickness, KID_HEIGHT)) return false;
    }
    // The counter must still be usable: somewhere to stand, and a straight
    // walk to it from where the path spur ends. Tap-to-move does not
    // path-find (`minigames/stalls.ts`), so "straight" is the real test.
    const [standX, standZ] = standOf(candidate);
    if (!physics.groundClear(standX, standZ, PLAYER_RADIUS, KID_HEIGHT)) return false;
    // **Every booth, with no exception.** `spurEndFor` is total — see its own
    // comment for why the ferris kiosk is not the exception it looks like.
    const walk = ride && hasTicketBooth(id) ? boothApproach(BOOTH_RIDES[id], ride.position, ride.entrance, [x, z]) : [spurEndFor(id), [standX, standZ] as const];
    return walk.every((to, i) => {
      const from = walk[i - 1];
      return from === undefined || walkableStraightLine(physics, from[0], from[1], to[0], to[1]);
    });
  };

  const increment = (id: string, placement: StallPlacement, label: string): Increment => ({
    claims: claimsFor(id, placement),
    label,
  });

  /** Stands a ticket booth in the first of its spots the built park has room for ({@link boothSpots}), or answers null with it where it was. */
  const takeClearSpot = (id: string): Increment | null => {
    const booth = relocator(id);
    if (!booth || !hasTicketBooth(id)) return null;
    const ride = ANCHORS_BY_ID[id];
    const [homeX, homeZ] = placementOf(id).position;
    booth.withdrawCollision();
    for (const [x, z] of boothSpots(BOOTH_RIDES[id], ride.position, ride.entrance)) {
      if (Math.hypot(x - homeX, z - homeZ) > STALL_SHIFT_REACH) continue; // flat-ok: a step of a metre or so
      if (!accepts(id, x, z, [])) continue;
      setStallShift(id, x - homeX, z - homeZ);
      booth.placeAt(x, z);
      return increment(id, placementOf(id), `${id} at (${x.toFixed(1)}, ${z.toFixed(1)})`);
    }
    booth.placeAt(homeX, homeZ);
    return null;
  };

  return {
    name: 'stalls',
    deps: [],
    /**
     * **Askable by anything.** The driver's own precedence would let only a
     * feature placed *before* the stalls ask one to move, and the stalls are
     * first — they are the heaviest thing in this phase and everything else
     * wants to know where they are. Jim put the judgement in this class
     * instead of in the driver, which is what this flag hands over: anyone may
     * ask, and {@link FeatureBuilder.accommodate} below is free to say no.
     */
    movable: true,
    *advance() {
      const ids = stallIds();
      if (committed.length >= ids.length) return 'done';
      const id = ids[committed.length] as string;
      const placement = placementOf(id);
      const wanted = claimsFor(id, placement);
      const blockers = claims.blockers('stalls', wanted).map((b) => b.feature);
      // A ticket booth's best spot was chosen beside its ride before the park
      // stood: asked now of the park as built, it takes the next that is clear,
      // or refuses the park.
      if (hasTicketBooth(id)) {
        const chosen = takeClearSpot(id);
        if (chosen) {
          committed.push(id);
          return chosen;
        }
        return refusal(`stalls: no clear spot beside ${id} for its ticket booth`, { blockers, claims: wanted });
      }
      if (blockers.length > 0) {
        return refusal(
          `stalls: ${id} at (${placement.position[0].toFixed(1)}, ${placement.position[1].toFixed(1)}) ` +
            `refused by ${blockers.join(', ')}`,
          { blockers, claims: wanted },
        );
      }
      committed.push(id);
      return increment(id, placement, `${id} at (${placement.position[0].toFixed(1)}, ${placement.position[1].toFixed(1)})`);
    },
    back() {
      const id = committed.pop();
      if (id === undefined) return;
      // A booth that had stepped aside goes back to where the layout drew it,
      // mesh and colliders with it, so `back()` is exact.
      const [dx, dz] = stallShift(id);
      if (dx !== 0 || dz !== 0) {
        setStallShift(id, 0, 0);
        const booth = relocator(id);
        if (booth) {
          booth.withdrawCollision();
          const back = placementOf(id);
          booth.placeAt(back.position[0], back.position[1]);
        }
      }
    },
    supply: () => 1,
    /**
     * **The stall's own answer to "would you move?"**
     *
     * Nearest ring first, so the booth makes the smallest move that works, and
     * the same ring order on every run from the same seed — no random draw at
     * all, because there is nothing here a re-roll would buy. `attempt` turns
     * the ladder, so a second ask of the same booth gives a different answer
     * rather than the same one.
     */
    accommodate(claimIndex: number, attempt: number, keepClearOf: readonly Claim[]): Increment | Refusal {
      const section = claims.sectionOfClaim('stalls', claimIndex);
      const id = committed[section];
      if (id === undefined) return refusal(`stalls: no booth owns claim ${claimIndex}`);
      const booth = relocator(id);
      if (!booth) {
        return refusal(`stalls: ${id} is built from world coordinates and does not move`);
      }
      const from = placementOf(id);
      // Rings are measured from where the **layout** drew the booth, not from
      // wherever it has already shifted to, so however many times a booth is
      // asked its total distance from its plot never exceeds
      // {@link STALL_SHIFT_REACH} — a booth cannot walk across the park one
      // accommodation at a time.
      const [baseDx, baseDz] = stallShift(id);
      const originX = from.position[0] - baseDx;
      const originZ = from.position[1] - baseDz;
      // The booth's own walls come out of the world first, or every candidate
      // overlapping where it currently stands refuses itself.
      //
      // **From here to the `placeAt` on either exit, this booth is drawn but
      // not solid, and the only thing that makes that safe is that nothing
      // catches.** `accepts` below can throw (`spurEndFor` does, by design),
      // and `parkSolve.ts` has no `try`/`catch` anywhere — so a throw kills the
      // build outright and no child ever meets the half-built booth. **If you
      // ever wrap the driver's `accommodate` call in a `catch`, wrap this
      // search in `try`/`finally` in the same change** and re-place the booth
      // in the `finally`; otherwise a swallowed exception leaves a stall a
      // child can see and walk straight through, which is the one thing this
      // file exists to prevent.
      booth.withdrawCollision();
      for (let ring = 1; ring * SHIFT_RING_STEP <= STALL_SHIFT_REACH + 1e-9; ring += 1) {
        const radius = ring * SHIFT_RING_STEP;
        for (let b = 0; b < SHIFT_BEARINGS; b += 1) {
          const bearing = ((b + attempt) % SHIFT_BEARINGS) * ((Math.PI * 2) / SHIFT_BEARINGS);
          const x = originX + Math.cos(bearing) * radius;
          const z = originZ + Math.sin(bearing) * radius;
          if (x === from.position[0] && z === from.position[1]) continue;
          setStallShift(id, x - originX, z - originZ);
          if (!accepts(id, x, z, keepClearOf)) continue;
          booth.placeAt(x, z);
          const moved = placementOf(id);
          return increment(
            id,
            moved,
            `${id} stepped aside ${radius.toFixed(1)} m from (${from.position[0].toFixed(1)}, ${from.position[1].toFixed(1)}) ` +
              `to (${x.toFixed(1)}, ${z.toFixed(1)})`,
          );
        }
      }
      // Nothing worked: the booth goes back exactly where it was, walls and all.
      setStallShift(id, baseDx, baseDz);
      booth.placeAt(from.position[0], from.position[1]);
      return refusal(
        `stalls: ${id} at (${from.position[0].toFixed(1)}, ${from.position[1].toFixed(1)}) found no spot within ` +
          `${STALL_SHIFT_REACH} m that keeps its counter reachable`,
      );
    },
    reset() {
      for (const id of [...committed].reverse()) {
        const [dx, dz] = stallShift(id);
        if (dx === 0 && dz === 0) continue;
        const booth = relocator(id);
        if (!booth) continue;
        booth.withdrawCollision();
        setStallShift(id, 0, 0);
        const back = placementOf(id);
        booth.placeAt(back.position[0], back.position[1]);
      }
      committed.length = 0;
      clearStallShifts();
    },
  };
}


/**
 * Can a child walk straight from `(ax, az)` to `(bx, bz)`? Marched at a
 * player's own radius, which is the step her body is safe to walk at.
 */
function walkableStraightLine(
  physics: Physics,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): boolean {
  const span = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(span / PLAYER_RADIUS));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    if (!physics.groundClear(ax + (bx - ax) * t, az + (bz - az) * t, PLAYER_RADIUS, KID_HEIGHT)) return false;
  }
  return true;
}
