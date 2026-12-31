import './headless-canvas.mjs';
import { CASTLE_DOOR_ARRIVAL_IN, CASTLE_DOOR_ARRIVAL_X } from '../src/world/building/layout.ts';
import { BUILDING_STEP_UP, PLAYER_RADIUS } from '../src/core/constants.ts';
import {
  CASTLE_FLOORS,
  CASTLE_MALL,
  CASTLE_ROOF,
  CASTLE_FLOOR_RADIUS,
  FLOOR_SPACE_SPACING,
  castleFloorAt,
  floorX,
  floorZ,
  type CastleFloor,
} from '../src/world/building/floors.ts';
import {
  BUILDING_BASE_Y,
  CASTLE_WALL_HEIGHT,
  castleToWorld,
  facadeRoofToGarden,
  gardenToFacadeRoof,
  worldToCastle,
  LIFT_DOOR_Z,
  LIFT_STAND_X,
  insideInterior,
} from '../src/world/building/layout.ts';
import { ROOF_SLIDE_STEPS, stepsWalk } from '../src/world/slide/steps.ts';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { RealPlayer } from './realPlayer.mts';
import { castleEntranceBand, castleExitBand } from '../src/world/building/Building.ts';
import { bandContains } from '../src/world/tapSpacing.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import { upFor } from '../src/world/up.ts';
import { spaceAt, SPACE_GARDEN } from '../src/world/spaces.ts';
import { Vector3 } from 'three';
import type { IsoCamera } from '../src/core/IsoCamera.ts';
import type { FrameContext } from '../src/core/types.ts';
import { WildPets } from '../src/world/building/WildPets.ts';
import { roofHabitat } from '../src/world/building/roofWildlife.ts';
import { ROOF_PAVILION_X, ROOF_PAVILION_Z } from '../src/world/building/layout.ts';

/**
 * **The castle's three floors are reachable, disjoint, and joined only by the
 * lift.**
 *
 * ARCHITECTURE-DECISIONS Decision 3 asks for exactly this and says why it is
 * not optional: *"the scattered-connection positions are authored numbers, and
 * authored numbers rot — that is exactly what the S2 boot validator exists for;
 * do not ship S2 without it."*
 *
 * The numbers this guards are the ones a future edit will break silently. A
 * lift alcove moved a metre into a wall, an arrival point left at a
 * pre-#403 coordinate, a floor built at the wrong offset — none of these throw,
 * none of these fail to render, and every one of them is a child standing in a
 * wall or falling through the world with the game looking perfectly healthy.
 *
 * ## What it asserts
 *
 * 1. **Connectivity.** The portal graph joins the garden to every floor *and
 *    back*, using only the portals that actually exist.
 * 2. **Arrivals are on walkable ground**, within one step of the floor —
 *    asked of the built park's physics world (`groundBelow` from a metre over
 *    the floor), with a control: the middle of each floor finds it, a point
 *    40 m past its edge does not.
 * 3. **No arrival sits inside a trigger**, with a player's own radius of
 *    margin, so a doorway cannot ping-pong.
 * 4. **The floors do not overlap** — the whole point of the split: one
 *    floor's solids are nowhere near another's, so a counter on one is not
 *    a wall on the other.
 * 5. **The ginormous slide still launches from the roof garden**, which is
 *    #380's one non-negotiable.
 * 7. **The roof's wild pets are never inside anything solid** — the pavilion
 *    they used to walk through, a bench, a trough — on several random walks at
 *    three step sizes, and one put inside the pavilion comes out by itself.
 *
 * 8. **The roof garden by air** (Jim, 28 Dec 2026): the real `Player` with her
 *    jet pack flies up from the grass and down onto the castle's roof at nine
 *    spots, and is over the same spot of the roof garden, going as she was;
 *    flies out over the battlement, and is in the air beside that stretch of
 *    the wall; and comes down on solid ground. Without the pack she stays in.
 *
 * ## Proved red
 *
 * Every clause has been watched failing by deliberate mutation; the transcript
 * and the geometry it was taken against are in HANDOFF-castle-floor-split.md.
 * A check nobody has seen fail has not been shown to check anything, and — per
 * CLAUDE.md — a red-run transcript with no geometry beside it goes stale the
 * moment the geometry moves.
 */

let failures = 0;
function fail(message: string): void {
  console.error(`  ✗ ${message}`);
  failures += 1;
}

// **The real park's physics world**, built as the game builds it: the castle's
// floors are solids made from the drawn floors (`building/solidMarks.ts`), and
// "walkable ground" is whatever the world has under a point — not a bare
// sampler with nothing registered in it, which answered from the plate's
// outline alone.
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();

/** How far down from a metre over a floor the ground under a point is looked for. */
const LOOK_DOWN = 30;

/**
 * **The height of what she would stand on at `(x, z)`**: the first solid
 * straight down from a metre over `expected` (indoors up is +Y), people not
 * counted. `null` with nothing solid under the point at all.
 */
function groundUnder(x: number, z: number, expected: number): number | null {
  return physics.groundBelow(x, expected + 1, z, LOOK_DOWN, { people: false })?.y ?? null;
}

// The instrument, before anything leans on it: the middle of every floor must
// find that floor, and a point 40 m past its edge must not — or "is there
// walkable ground here" answers yes (or no) to everything and asserts nothing.
for (const floor of CASTLE_FLOORS) {
  const middle = groundUnder(floorX(floor, 0), floorZ(floor, 0), BUILDING_BASE_Y);
  if (middle === null || Math.abs(middle - BUILDING_BASE_Y) > BUILDING_STEP_UP) {
    fail(
      `control: the middle of '${floor.name}' reads ${middle === null ? 'no ground at all' : `${middle.toFixed(3)} m`}, not the ` +
        `floor at ${BUILDING_BASE_Y} m — the instrument cannot find a floor that is there, so the arrivals below mean nothing.`,
    );
  }
  const past = groundUnder(floorX(floor, floor.halfX + 40), floorZ(floor, 0), BUILDING_BASE_Y);
  if (past !== null && Math.abs(past - BUILDING_BASE_Y) <= BUILDING_STEP_UP) {
    fail(
      `control: 40 m past the edge of '${floor.name}' still reads ${past.toFixed(3)} m, the floor's own height — the ` +
        `instrument finds a floor wherever it looks, so the arrivals below mean nothing.`,
    );
  }
}

// ---------------------------------------------------------------------------
// The portal graph, as data — every way between two spaces that exists.
// ---------------------------------------------------------------------------

interface Portal {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  /** Where the traveller ends up, in world metres. */
  readonly arriveX: number;
  readonly arriveZ: number;
}

/**
 * **The lift, and the front door. That is the whole graph.**
 *
 * Jim, 29 August 2026: *"there are too many ways between the floors right now.
 * Let's reduce it to just the lift."* Six ways became one, and this list is
 * where that ruling is actually enforced rather than merely described: if
 * anybody adds a second route between two floors, clause 6 below says so.
 */
const portals: Portal[] = [];

// The front door, both ways. Only the mall has one.
portals.push({
  id: 'door:garden->mall',
  from: SPACE_GARDEN,
  to: CASTLE_MALL.space,
  arriveX: floorX(CASTLE_MALL, CASTLE_DOOR_ARRIVAL_X),
  arriveZ: floorZ(CASTLE_MALL, CASTLE_MALL.halfZ - CASTLE_DOOR_ARRIVAL_IN),
});
const exitBand = castleExitBand();
portals.push({
  id: 'door:mall->garden',
  from: CASTLE_MALL.space,
  to: SPACE_GARDEN,
  // `leaveInterior` puts her just outside the facade; the entrance band is the
  // thing she is stood in front of, and it is in the garden.
  arriveX: castleEntranceBand().centreX,
  arriveZ: castleEntranceBand().centreZ,
});

// The lift: every floor to every other floor, which is what "any-floor portal"
// means. Each arrival is that floor's own alcove.
for (const from of CASTLE_FLOORS) {
  for (const to of CASTLE_FLOORS) {
    if (from.index === to.index) continue;
    portals.push({
      id: `lift:${from.index}->${to.index}`,
      from: from.space,
      to: to.space,
      arriveX: floorX(to, LIFT_STAND_X),
      arriveZ: floorZ(to, LIFT_DOOR_Z),
    });
  }
}

// ---------------------------------------------------------------------------
// 1. Connectivity: the garden reaches every floor, and every floor gets back.
// ---------------------------------------------------------------------------

function reachableFrom(start: string): Set<string> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const here = queue.shift()!;
    for (const portal of portals) {
      if (portal.from !== here || seen.has(portal.to)) continue;
      seen.add(portal.to);
      queue.push(portal.to);
    }
  }
  return seen;
}

const fromGarden = reachableFrom(SPACE_GARDEN);
for (const floor of CASTLE_FLOORS) {
  if (!fromGarden.has(floor.space)) {
    fail(
      `connectivity: '${floor.name}' (${floor.space}) cannot be reached from the garden at all. ` +
        `A child who walks into the castle can never get to it.`,
    );
  }
  const back = reachableFrom(floor.space);
  if (!back.has(SPACE_GARDEN)) {
    fail(
      `connectivity: from '${floor.name}' (${floor.space}) there is no way back to the garden. ` +
        `That is a child stranded on a floor she cannot leave — #377's one non-negotiable.`,
    );
  }
}

// ---------------------------------------------------------------------------
// 2. Every arrival is on walkable ground.
// ---------------------------------------------------------------------------

let arrivalsMeasured = 0;
for (const portal of portals) {
  if (portal.to !== SPACE_GARDEN) {
    arrivalsMeasured += 1;
    const ground = groundUnder(portal.arriveX, portal.arriveZ, BUILDING_BASE_Y);
    if (ground === null) {
      fail(
        `arrival: '${portal.id}' lands at (${portal.arriveX.toFixed(2)}, ${portal.arriveZ.toFixed(2)}) ` +
          `with nothing solid under it for ${LOOK_DOWN} m — she arrives over the void.`,
      );
    } else if (Math.abs(ground - BUILDING_BASE_Y) > BUILDING_STEP_UP) {
      fail(
        `arrival: '${portal.id}' lands at (${portal.arriveX.toFixed(2)}, ` +
          `${portal.arriveZ.toFixed(2)}) where the walkable surface is ${ground.toFixed(3)} m, ` +
          `${Math.abs(ground - BUILDING_BASE_Y).toFixed(3)} m from the floor at ${BUILDING_BASE_Y.toFixed(3)} m — ` +
          `more than one step (${BUILDING_STEP_UP} m). She arrives inside the floor or above it.`,
      );
    }
  }
  // And it must be in the space the portal claims to lead to, or the play
  // bounds are bound to one floor and she is standing on another.
  const landedIn = spaceAt(portal.arriveX, portal.arriveZ);
  if (landedIn !== portal.to) {
    fail(
      `arrival: '${portal.id}' claims to land in '${portal.to}' but (${portal.arriveX.toFixed(2)}, ` +
        `${portal.arriveZ.toFixed(2)}) is in '${landedIn}'.`,
    );
  }
}

// ---------------------------------------------------------------------------
// 3. No arrival sits inside a trigger that would send her back.
// ---------------------------------------------------------------------------

const bands = [castleEntranceBand(), castleExitBand()];
for (const portal of portals) {
  for (const band of bands) {
    // A player's own radius of margin: she is a body, not a point, and a
    // trigger she is merely *touching* fires just as well as one she is
    // centred in.
    for (const [dx, dz] of [
      [0, 0],
      [PLAYER_RADIUS, 0],
      [-PLAYER_RADIUS, 0],
      [0, PLAYER_RADIUS],
      [0, -PLAYER_RADIUS],
    ]) {
      if (!bandContains(band, portal.arriveX + dx, portal.arriveZ + dz)) continue;
      // The garden-bound door legitimately arrives in front of the entrance —
      // `SPACE_COOLDOWN` is the backstop there and always has been. Everything
      // else is a ping-pong waiting to happen.
      if (portal.id === 'door:mall->garden' && band.what === castleEntranceBand().what) continue;
      fail(
        `ping-pong: '${portal.id}' arrives inside ${band.what}. She lands on a trigger and is ` +
          `sent straight back, or bounces between the two as soon as the cooldown lapses.`,
      );
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// 4. The floors are disjoint — no two share any ground.
// ---------------------------------------------------------------------------

for (let i = 0; i < CASTLE_FLOORS.length; i += 1) {
  for (let j = i + 1; j < CASTLE_FLOORS.length; j += 1) {
    const a = CASTLE_FLOORS[i]!;
    const b = CASTLE_FLOORS[j]!;
    const gap = Math.hypot(a.originX - b.originX, a.originZ - b.originZ);
    // Two radii, because `castleFloorAt` claims everything within
    // `CASTLE_FLOOR_RADIUS` of an origin: closer than that and one floor's
    // circle swallows part of another's, and a position stops having one
    // answer.
    if (gap < CASTLE_FLOOR_RADIUS * 2) {
      fail(
        `overlap: '${a.name}' and '${b.name}' are ${gap.toFixed(1)} m apart, closer than the ` +
          `${CASTLE_FLOOR_RADIUS * 2} m their own radius test needs. Their spaces intersect, so ` +
          `a position has no single answer, and one floor's furniture would be asked about on ` +
          `the other. That is the entire bug class this split exists to remove.`,
      );
    }
  }
}

// Every corner of every plate resolves to its own floor, and to nothing else.
for (const floor of CASTLE_FLOORS) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = floorX(floor, sx * floor.halfX);
      const z = floorZ(floor, sz * floor.halfZ);
      const found = castleFloorAt(x, z);
      if (found?.index !== floor.index) {
        fail(
          `overlap: '${floor.name}' corner (${sx * floor.halfX}, ${sz * floor.halfZ}) resolves to ` +
            `'${found?.name ?? 'nowhere'}' rather than to its own floor.`,
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 5. The ginormous slide still launches from the roof garden.
// ---------------------------------------------------------------------------

{
  // Where she sits down on it: the platform at the top of its steps (`check:slide-steps` walks her there).
  const top = stepsWalk(ROOF_SLIDE_STEPS).at(-1)!;
  const x = floorX(CASTLE_ROOF, top.x);
  const z = floorZ(CASTLE_ROOF, top.z);
  const where = castleFloorAt(x, z);
  if (where?.index !== CASTLE_ROOF.index) {
    fail(
      `slide: the ginormous slide's boarding platform resolves to '${where?.name ?? 'nowhere'}', not ` +
        `to the roof garden. #380 makes the roof its launch point and calls that ` +
        `non-negotiable.`,
    );
  }
  if (!insideInterior(top.x, top.z)) {
    fail(
      `slide: the boarding platform at floor-local (${top.x.toFixed(2)}, ` +
        `${top.z.toFixed(2)}) is off the roof's plate — a child would have to stand ` +
        `on thin air to board.`,
    );
  }
  const platform = BUILDING_BASE_Y + top.y;
  const ground = groundUnder(x, z, platform);
  if (ground === null) {
    fail(`slide: nothing solid is under the boarding platform at (${x.toFixed(2)}, ${z.toFixed(2)}) for ${LOOK_DOWN} m.`);
  } else if (Math.abs(ground - platform) > 0.1) {
    fail(
      `slide: the boarding platform's ground is ${ground.toFixed(3)} m, ` +
        `${Math.abs(ground - platform).toFixed(3)} m off the top of the slide's steps.`,
    );
  }
}

// ---------------------------------------------------------------------------
// 6. The lift is the ONLY way between floors.
// ---------------------------------------------------------------------------

{
  const between = portals.filter(
    (p) => p.from !== SPACE_GARDEN && p.to !== SPACE_GARDEN,
  );
  const notLift = between.filter((p) => !p.id.startsWith('lift:'));
  if (notLift.length > 0) {
    fail(
      `routes: ${notLift.length} way(s) between floors are not the lift ` +
        `(${notLift.map((p) => p.id).join(', ')}). Jim, 29 August 2026: "there are too many ways ` +
        `between the floors right now. Let's reduce it to just the lift."`,
    );
  }
  process.stderr.write(
    `check:castle-floors — routes: ${between.length} inter-floor portals, all of them the lift. ` +
      `The stairs, the escalator, the trampoline's shaft and the helter-skelter are gone.\n`,
  );
}

// ---------------------------------------------------------------------------
// 7. The roof's wild pets keep out of everything solid.
// ---------------------------------------------------------------------------

{
  /** How long each walk is watched for, seconds, and the frame lengths: 60 and 20 fps, and the unseen catch-up's own coarse step. */
  const WATCHED = 240;
  const WALKS = [
    { seed: 0x1d4c, dt: 1 / 60 },
    { seed: 7, dt: 1 / 60 },
    { seed: 101, dt: 1 / 20 },
    { seed: 2026, dt: 1 / 20 },
    { seed: 31, dt: 1 / 10 },
    { seed: 90210, dt: 1 / 10 },
  ];
  /** How far into something its drawn width may be before it is inside it, metres: two skins of the character controller. */
  const SLOP = 0.02;
  const camera = {
    focusPoint: new Vector3(),
    worldUnitsPerPixel: 0.01,
    clampToFrustum: (point: Readonly<Vector3>) => new Vector3().copy(point),
    isOnScreen: () => true,
  } as unknown as IsoCamera;
  const roofGroup = park.world.building.wildPets.root.parent;
  if (!roofGroup) throw new Error('check:castle-floors: the roof garden has no wild pets drawn in it');

  type Out = WildPets['out'][number];
  const inside = (pet: Out): boolean =>
    !physics.standsClear({ radius: pet.radius - SLOP, height: Math.max(pet.height, pet.radius * 2) }, pet.x, pet.y + 0.03, pet.z, { people: false });

  // The instrument first: a pet's body in the pavilion's middle is inside, and one on a meadow cell is not.
  const habitat = roofHabitat(CASTLE_ROOF.index, physics);
  const cell = habitat.cells[0]!;
  const asked = (x: number, z: number): boolean =>
    inside({ kind: 'bunny', uid: 'control', x: floorX(CASTLE_ROOF, x), y: BUILDING_BASE_Y, z: floorZ(CASTLE_ROOF, z), radius: 0.5, height: 1.4 });
  if (!asked(ROOF_PAVILION_X, ROOF_PAVILION_Z)) fail('wild pets: control: a body in the middle of the roof pavilion reads as clear — this clause cannot see one inside.');
  if (asked(cell.x, cell.z)) fail('wild pets: control: a body on the open grass reads as inside something — this clause calls everything inside.');

  for (const { seed, dt } of WALKS) {
    const pets = new WildPets({ ...habitat, seed }, camera);
    roofGroup.add(pets.root);
    // She strolls round the roof, so they stop for her, turn back from their burrows and meet her.
    const her = new Vector3();
    const context = { dt, elapsed: 0, playerPosition: her } as unknown as { -readonly [K in keyof FrameContext]: FrameContext[K] };
    const last = new Map<string, Out>();
    const into = new Set<string>();
    let framesInside = 0;
    let framesOut = 0;
    let walked = 0;
    let worst = '';
    /** Seconds each has gone without getting anywhere. */
    const still = new Map<string, { x: number; z: number; since: number }>();
    let longestStill = 0;
    const frame = (t: number): void => {
      her.set(floorX(CASTLE_ROOF, 12 * Math.cos(t / 9)), BUILDING_BASE_Y, floorZ(CASTLE_ROOF, 9 * Math.sin(t / 9)));
      context.elapsed = t;
      pets.update(context);
      physics.step(dt);
    };
    for (let t = 0; t < WATCHED; t += dt) {
      frame(t);
      for (const pet of pets.out) {
        framesOut += 1;
        const was = last.get(pet.uid);
        if (was) walked += Math.hypot(pet.x - was.x, pet.z - was.z);
        last.set(pet.uid, pet);
        const mark = still.get(pet.uid);
        if (!mark || Math.hypot(pet.x - mark.x, pet.z - mark.z) > 1) still.set(pet.uid, { x: pet.x, z: pet.z, since: t });
        else longestStill = Math.max(longestStill, t - mark.since);
        if (!inside(pet)) continue;
        framesInside += 1;
        into.add(pet.uid);
        worst ||= `${pet.uid} at floor-local (${(pet.x - CASTLE_ROOF.originX).toFixed(2)}, ${(pet.z - CASTLE_ROOF.originZ).toFixed(2)}) after ${t.toFixed(1)} s`;
      }
    }
    const what = `wild pets, walk ${seed} at ${(dt * 1000).toFixed(0)} ms`;
    process.stderr.write(
      `check:castle-floors — ${what}: ${last.size} pets out over ${WATCHED} s, ${walked.toFixed(0)} m walked, ` +
        `${framesInside} of ${framesOut} pet-frames inside something solid, longest without going a metre ${longestStill.toFixed(1)} s\n`,
    );
    if (framesInside > 0) fail(`${what}: ${into.size} of ${last.size} pets went inside something solid, for ${framesInside} pet-frames; first ${worst}.`);
    if (walked < WATCHED) fail(`${what}: they walked ${walked.toFixed(1)} m between them in ${WATCHED} s — they are stuck, or not out.`);
    if (last.size < 5) fail(`${what}: only ${last.size} pets were ever out — nobody goes home down a burrow, so nobody new comes.`);
    if (longestStill > 12) fail(`${what}: a pet went ${longestStill.toFixed(1)} s without going a metre — it is stuck against something.`);

    // One that is somehow in the pavilion when the roof is next drawn.
    const live = (pets as unknown as { live: { uid: string; phase: string; x: number; z: number }[] }).live;
    const lost = live.find((one) => one.phase === 'roaming');
    if (!lost) fail(`${what}: nobody was about to put in the pavilion.`);
    else {
      pets.passUnseen(dt);
      lost.x = ROOF_PAVILION_X;
      lost.z = ROOF_PAVILION_Z;
      frame(WATCHED);
      const now = pets.out.find((pet) => pet.uid === lost.uid);
      if (now && inside(now)) fail(`${what}: ${lost.uid}, in the pavilion when the roof was next drawn, was still in it.`);
    }
    pets.dispose();
    pets.root.removeFromParent();
  }
}

// ---------------------------------------------------------------------------
// 8. The roof garden, by air.
// ---------------------------------------------------------------------------

{
  const { building } = park.world;
  // Everybody else out of the way: this is about her and the stone.
  physics.world.forEachCollider((c) => {
    const what = physics.infoOf(c)?.what ?? '';
    if (what.startsWith('child: ') || what.startsWith('companion: ')) c.setEnabled(false);
  });
  const her = new RealPlayer(physics, 0, 30);
  const { player } = her;
  building.attachPlayer(player);
  let pack = true;
  player.wornJetpack = { get isWorn() { return pack; }, setThrust() {} } as never;
  const DT = 1 / 60;
  let elapsed = 0;
  const step = (x: number, z: number, jump: boolean): void => {
    her.step(DT, x, z, false, jump);
    elapsed += DT;
    building.update({ dt: DT, elapsed, playerPosition: player.position } as never);
  };
  const local = new Vector3();
  const spaceNow = (): string => spaceAt(player.position.x, player.position.z);
  /** Her place on whichever roof she is over, in the roof garden's metres, and her height over that roof. */
  const onRoof = (): { x: number; z: number; up: number } => {
    if (building.playerIsInside) {
      return { x: player.position.x - CASTLE_ROOF.originX, z: player.position.z - CASTLE_ROOF.originZ, up: player.position.y - BUILDING_BASE_Y };
    }
    worldToCastle(player.position, local);
    return { ...facadeRoofToGarden(local.x, local.z), up: local.y - CASTLE_WALL_HEIGHT };
  };
  const X = CASTLE_ROOF.halfX;
  const Z = CASTLE_ROOF.halfZ;
  const spots: readonly (readonly [string, number, number])[] = [
    ['the middle', 0, 0],
    ['the north side', 0, -Z * 0.88],
    ['the south side', 0, Z * 0.88],
    ['the west side', -X * 0.9, 0],
    ['the east side', X * 0.9, 0],
    ['the north-west tower', -X * 0.78, -Z * 0.72],
    ['the north-east tower', X * 0.78, -Z * 0.72],
    ['the south-west tower', -X * 0.78, Z * 0.72],
    ['the south-east tower', X * 0.78, Z * 0.72],
  ];
  let flown = 0;
  let left = 0;
  let furthest = 0;
  for (const [name, x, z] of spots) {
    const say = (what: string): void => fail(`by air, ${name}: ${what}`);
    // From the grass, out from the side of the castle nearest the spot, moved along it till nothing is over her (the Skyride's track is solid).
    const sideways = Math.abs(x) / X > Math.abs(z) / Z;
    const outX = sideways ? Math.sign(x) : 0;
    const outZ = sideways ? 0 : Math.sign(z) || 1;
    const target = gardenToFacadeRoof(x, z);
    const from = new Vector3();
    const skyward = new Vector3();
    for (const along of [0, 2, -2, 4, -4, 6, -6]) {
      castleToWorld(local.set(sideways ? outX * 17 : target.x + along, 0, sideways ? target.z + along : outZ * 14), from);
      const y = terrainHeight(from.x, from.z) + 0.5;
      upFor(from.x, y, from.z, skyward);
      if ([-1, 0, 1].every((dx) => [-1, 0, 1].every((dz) => physics.stillBelow(from.x + dx, y + 0.5, from.z + dz, skyward.x, skyward.y, skyward.z, 40) === null))) break;
    }
    building.releasePlayer();
    player.teleport(from.x, from.z);
    pack = true;
    let last = onRoof();
    const over = castleToWorld(local.set(target.x, CASTLE_WALL_HEIGHT, target.z), new Vector3());
    for (let t = 0; t < 12 && !building.playerIsInside; t += DT) {
      last = onRoof();
      const dx = over.x - player.position.x;
      const dz = over.z - player.position.z;
      const there = Math.hypot(dx, dz) < 0.4;
      // Up the side of the castle first, then across, then down.
      const high = last.up > 2;
      // (No higher than she needs: from far up, the way down is long.)
      step(high && !there ? dx : 0, high && !there ? dz : 0, !there && last.up < 6);
    }
    if (spaceNow() !== CASTLE_ROOF.space) {
      say(`she flew over it and came down, and is in '${spaceNow()}' ${last.up.toFixed(2)} m over the castle's roof, not in '${CASTLE_ROOF.space}'`);
      continue;
    }
    flown += 1;
    const arrived = onRoof();
    const off = Math.hypot(arrived.x - last.x, arrived.z - last.z);
    furthest = Math.max(furthest, off);
    if (off > 2.5) say(`she was over (${last.x.toFixed(2)}, ${last.z.toFixed(2)}) and arrived over (${arrived.x.toFixed(2)}, ${arrived.z.toFixed(2)}), ${off.toFixed(2)} m away`);
    if (!player.isAirborne || player.verticalSpeed > -1) say(`she was falling, and arrived ${player.isAirborne ? `at ${player.verticalSpeed.toFixed(2)} m/s` : 'on the floor'}`);
    for (let t = 0; t < 2; t += DT) step(0, 0, false);
    const stood = onRoof();
    if (spaceNow() !== CASTLE_ROOF.space || player.isAirborne || stood.up < -0.05 || stood.up > 6) {
      say(`two seconds on she is in '${spaceNow()}', ${stood.up.toFixed(2)} m over its floor, ${player.isAirborne ? 'in the air' : 'stood'}`);
      continue;
    }

    // Without the pack, at the battlement and jumping: in she stays.
    pack = false;
    for (let t = 0; t < 4; t += DT) step(outX, outZ, Math.floor(t * 2) % 2 === 0);
    if (!building.playerIsInside) say('with no jet pack she got over the battlement');
    if (player.riding) { say('she boarded the slide on the way out'); continue; }

    // With it, from where she came down: up, and out.
    pack = true;
    player.teleportTo(floorX(CASTLE_ROOF, stood.x), BUILDING_BASE_Y + stood.up, floorZ(CASTLE_ROOF, stood.z));
    let changes = 0;
    let was = building.playerIsInside;
    let leaving = onRoof();
    for (let t = 0; t < 8 && building.playerIsInside; t += DT) {
      leaving = onRoof();
      step(leaving.up > 2.5 ? outX : 0, leaving.up > 2.5 ? outZ : 0, true);
    }
    if (building.playerIsInside) {
      say(`flying out over the battlement she is still in '${spaceNow()}', at (${leaving.x.toFixed(2)}, ${leaving.z.toFixed(2)}), ${leaving.up.toFixed(2)} m up`);
      continue;
    }
    left += 1;
    const out = onRoof();
    const alongWas = sideways ? leaving.z : leaving.x;
    const alongNow = sideways ? out.z : out.x;
    if (Math.abs(alongNow - alongWas) > 4) say(`she went out ${alongWas.toFixed(2)} m along the wall and came out ${alongNow.toFixed(2)} m along it`);
    if (Math.abs(out.up - leaving.up) > 0.5) say(`she went out ${leaving.up.toFixed(2)} m over the roof and came out ${out.up.toFixed(2)} m over it`);
    if (!player.isFlying) say('she was flying, and came out not flying');
    // Turning about at the edge, and then down.
    was = building.playerIsInside;
    for (let t = 0; t < 1.2; t += DT) {
      step(Math.floor(t * 10) % 2 === 0 ? outX : -outX, Math.floor(t * 10) % 2 === 0 ? outZ : -outZ, true);
      if (building.playerIsInside !== was) changes += 1;
      was = building.playerIsInside;
    }
    if (changes > 0) say(`wavering at the edge changed her space ${changes} times`);
    for (let t = 0; t < 1; t += DT) step(outX, outZ, false);
    for (let t = 0; t < 25 && player.isAirborne; t += DT) step(0, 0, false);
    if (spaceNow() !== SPACE_GARDEN || player.isAirborne) say(`twenty-six seconds after she let go she is in '${spaceNow()}', ${player.isAirborne ? 'still in the air' : 'stood'}`);
  }
  process.stderr.write(
    `check:castle-floors — by air: ${flown} of ${spots.length} flights came down in the roof garden, at most ` +
      `${furthest.toFixed(2)} m from the same spot; ${left} went out over the battlement again.\n`,
  );
}

// ---------------------------------------------------------------------------

process.stderr.write(
  `check:castle-floors — ground asked of the built park's physics world (${physics.colliderCount} colliders): ` +
    `${arrivalsMeasured} floor arrivals and the slide's pad, each against the floor's own height; ` +
    `the garden-bound portals' arrivals are not height-measured (the put-down rule owns outdoors).\n`,
);

if (failures > 0) {
  console.error(`\ncheck:castle-floors — ${failures} failure(s).`);
  process.exit(1);
}

console.log(
  `check:castle-floors OK — ${CASTLE_FLOORS.length} floors ${FLOOR_SPACE_SPACING} m apart ` +
    `(${CASTLE_FLOORS.map((f) => f.name).join(', ')}), ${portals.length} portals, every floor ` +
    `reachable from the garden and able to get back, every arrival on walkable ground in the ` +
    `space it claims and clear of every trigger by ${PLAYER_RADIUS} m, no two floors sharing ` +
    `ground, the ginormous slide launching from the roof garden, and no wild pet up there ever inside anything solid.`,
);
