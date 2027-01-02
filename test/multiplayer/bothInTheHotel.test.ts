import { beforeAll, describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { SaveFlags } from '../../src/state/flags';
import type { CharacterStore } from '../../src/state/store';
import type { HotelRoom } from '../../src/world/hotel/layout';
import type { InteractZone, ZoneAction } from '../../src/world/interact';
import type { Actor, ActorParts, ActorScreen } from '../../src/world/players';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { World } from '../../src/world/World';

/**
 * **Inside the hotel, what either child does is done for her** (`hotel/stay.ts`,
 * `hotel/interior.ts`): the desk and her own key, her own chair, her own nap,
 * her own lift, her own look out of a window. The other child is the control
 * in every clause: not moved, not sat, not asleep, not given a key.
 *
 * The real park, headless (`scripts/park-harness.mts`, the hotel furnished up
 * front), with two real `Player`s: player one by `World.attachPlayer`, a
 * second by `World.attachVisitor`, seated in the park's list with a store and
 * flags of her own (`guestProfile`). A child is put in a room by standing her
 * in it; the hotel's `update` is called as the world calls it.
 *
 * **Seen red** (1 Jan 2027, park 5), each by putting player one back in the
 * clause: the messages are quoted in `HANDOFF-mp-s2-hotel.md`.
 */

interface Presses {
  jump: boolean;
  any: boolean;
  /** Her stick or keys, pushed sideways: what gets her up off the telly sofa. */
  sideways: boolean;
}

let world: World;
let one: Player;
let two: Player;
let second: Actor;
let hers: CharacterStore;
let herFlags: SaveFlags;
let myFlags: SaveFlags;
let layout: typeof import('../../src/world/hotel/layout');
let spaceAt: (x: number, z: number) => string;
let terrainHeight: (x: number, z: number) => number;
let elapsed = 0;
const presses: Presses = { jump: false, any: false, sideways: false };
/** What the hotel claimed and took of her screen, while a fake one is seated. */
const screenLog = { claims: 0, letGo: 0, taken: 0, given: 0, press: null as (() => void) | null };

const QUIET = { manualMoveActive: false, moveAmount: 0, moveX: 0, moveY: 0, anyPress: false, pointerPress: false, justPressed: () => false, keyJustPressed: () => false, peekX: 0, peekY: 0 };

function frame(dt = 1 / 60): void {
  elapsed += dt;
  world.hotel.update({ dt, elapsed, frame: Math.round(elapsed * 60), playerPosition: one.position, input: QUIET } as unknown as FrameContext);
}

function frames(count: number): void {
  for (let i = 0; i < count; i += 1) frame();
}

/** Her controls, as the hotel reads them: a jump or any press when the test says so. */
const herControls = {
  get manualMoveActive(): boolean {
    return presses.sideways;
  },
  get moveX(): number {
    return presses.sideways ? 1 : 0;
  },
  moveY: 0,
  keyJustPressed: () => false,
  get anyPress(): boolean {
    return presses.any;
  },
  pointerPress: false,
  justPressed: (action: string): boolean => action === 'jump' && presses.jump,
};

const fakeScreen = {
  overlay: () => {
    throw new Error('bothInTheHotel: nothing should be mounted in her pane here');
  },
  wipe: (midpoint: () => void) => midpoint(),
  wiping: false,
  claim: null,
  controlsTaken: false,
  claimCamera: () => {
    screenLog.claims += 1;
    return () => {
      screenLog.letGo += 1;
    };
  },
  takeControls: (panel: { press?(): void }) => {
    screenLog.taken += 1;
    screenLog.press = panel.press ?? null;
    return () => {
      screenLog.given += 1;
      screenLog.press = null;
    };
  },
} as unknown as ActorScreen;

/** Her line of pets, as the hotel asks it: two pets, and what was done with each. */
const herPets = {
  sent: [] as { uid: string; spot: object }[],
  woken: [] as string[],
  petsInLine: () => [
    { uid: 'hers-a', itemId: 'pet.bunny', x: 0, z: 0 },
    { uid: 'hers-b', itemId: 'pet.bunny', x: 0, z: 0 },
  ],
  sendPetToBed: (uid: string, spot: object): boolean => {
    herPets.sent.push({ uid, spot });
    return true;
  },
  wakePetFromBed: (uid: string): void => void herPets.woken.push(uid),
  petBedPhase: (uid: string, spot: object): string | null => (herPets.sent.some((sent) => sent.uid === uid && sent.spot === spot) && !herPets.woken.includes(uid) ? 'asleep' : null),
  sendPetToPlace: () => false,
  petAtPlace: () => false,
  callPetBack: () => {},
};

/** Seats her in the park's list: her store and controls, and a screen and pets of her own when asked. */
function seat(screen: boolean, pets = false): void {
  world.players.seat(second, { store: hers, controls: herControls, walkTo: () => false, ...(screen ? { screen: fakeScreen } : {}), ...(pets ? { parade: herPets } : {}) } as unknown as ActorParts);
}

/** Stands `player` in `room` at its local (x, z), off whatever held her, and runs the frame that finds her there. */
function putIn(player: Player, room: HotelRoom, x = 0, z = 0): void {
  if (player.riding) player.letGo();
  player.teleportTo(room.originX + x, 0, room.originZ + z, 0);
  frames(2);
}

function zonesOf(by?: Actor): InteractZone[] {
  return world.hotel.interactZones(by);
}

function zone(id: string, by?: Actor): InteractZone {
  const found = zonesOf(by).find((candidate) => candidate.id === id);
  if (!found) throw new Error(`bothInTheHotel: no zone ${id} among ${zonesOf(by).map((candidate) => candidate.id).join(', ')}`);
  return found;
}

function first(actions: readonly ZoneAction[] | undefined): ZoneAction {
  const action = actions?.[0];
  if (!action) throw new Error('bothInTheHotel: the zone offers nothing');
  return action;
}

function roomOf(player: Player): string {
  return spaceAt(player.position.x, player.position.z);
}

/** Her stay, which is private to the hotel's inside. */
function stayOf(index: number): { lift: { call(): void; go(n: number): void; panelState(): { mode: string } | null; floors(): readonly { readonly here: boolean; readonly name: string }[] }; seatedAt: string | null; out: boolean } {
  const interior = (world.hotel as unknown as { interior: { stays: unknown[] } }).interior;
  return interior.stays[index] as ReturnType<typeof stayOf>;
}

beforeAll(async () => {
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  await import('../../procgen/install.ts');
  const HARNESS = '../../scripts/park-harness.mts';
  const { buildHeadlessPark } = (await import(/* @vite-ignore */ HARNESS)) as { buildHeadlessPark: () => { world: World } };
  const { Vector3 } = await import('three');
  const { IsoCamera } = await import('../../src/core/IsoCamera');
  const { Player: PlayerClass } = await import('../../src/entities/Player');
  const { guestProfile } = await import('../../src/state/profile');
  myFlags = (await import('../../src/state/flags')).saveFlags;
  layout = await import('../../src/world/hotel/layout');
  spaceAt = (await import('../../src/world/spaces')).spaceAt;
  terrainHeight = (await import('../../src/world/terrain')).terrainHeight;

  world = buildHeadlessPark().world;
  expect(world.hotel.furnished, 'control: the hotel is furnished').toBe(true);
  const profile = guestProfile(2);
  hers = profile.store;
  herFlags = profile.flags;
  one = new PlayerClass(world.physics, new IsoCamera(), new Vector3(0, 0, 0));
  two = new PlayerClass(world.physics, new IsoCamera(), new Vector3(1, 0, 0), hers);
  world.attachPlayer(one);
  const doors: SpaceTransitionControls = { cancelWalk: () => {}, snapCamera: () => {}, iris: (midpoint, _ready, opened) => (midpoint(), opened?.()) };
  world.attachVisitor(two, doors);
  second = world.players.of(two)!;
  seat(false);
  // Off the cat bus, both, and into the lobby: player one by the hotel's own link, player two found standing there.
  for (const player of [one, two]) if (player.riding) player.endRide({ x: 3, y: terrainHeight(3, 4), z: 4 });
  expect(world.hotel.requestEnterLobby(), 'control: player one is let in').toBe(true);
  putIn(two, layout.LOBBY, 2, 6);
  expect(world.hotel.playerIsInside, 'control: player one is inside').toBe(true);
  expect(world.hotel.isInside(two), 'control: player two is inside').toBe(true);
}, 240_000);

describe('the desk: each child checks in for her own key', () => {
  it("offers a second child the room's zones, every one of them every child's", () => {
    const forHer = zonesOf(second);
    expect(forHer.map((candidate) => candidate.id)).toContain('hotel-reception');
    const player1Only = forHer.filter((candidate) => !candidate.everyone).map((candidate) => candidate.id);
    process.stderr.write(`bothInTheHotel: the lobby offers a second child ${forHer.length} zones; not every child's: ${player1Only.join(', ') || 'none'}\n`);
    expect(player1Only).toEqual([]);
  });

  it('player two checks in: her save has the key, player one\'s has not, and the desk knows which is which', () => {
    expect(myFlags.hasHotelKey(), 'control: player one has no key').toBe(false);
    expect(herFlags.hasHotelKey(), 'control: player two has no key').toBe(false);
    const desk = zone('hotel-reception', second);
    expect(first(desk.actions?.(second)).label).toBe('Check in here!');
    first(desk.actions?.(second)).run(second);
    expect(herFlags.hasHotelKey(), 'her own key').toBe(true);
    expect(myFlags.hasHotelKey(), "not player one's").toBe(false);
    expect(first(zone('hotel-reception', second).actions?.(second)).label, 'the desk says hello to her').toBe('Say hello!');
    expect(first(zone('hotel-reception').actions?.()).label, 'and still checks player one in').toBe('Check in here!');
  });

  it('the suite door opens for the child with a key and turns back the one without', () => {
    frame();
    expect(world.hotel.suiteDoorSolid, 'the lock is down: somebody has a key').toBeNull();
    const band = (kind: string) => layout.hotelDoorBands(layout.CORRIDOR).find((candidate) => candidate.kind === kind)!;
    // Player one, no key: stood in the door, she is eased back and stays in the corridor.
    putIn(one, layout.CORRIDOR);
    one.position.set(band('suite-portal').centreX, 0, band('suite-portal').centreZ);
    one.previousPosition.copy(one.position);
    frame();
    expect(roomOf(one), 'player one is still in the corridor').toBe(layout.CORRIDOR.space);
    expect(first(zone('hotel-yours-door').actions?.()).label).toBe('Where is my key?');
    // Her second push, inside the refusal's own 1.8 s, with the wall down: she was let out through the doorway and
    // off the floor (1 Jan 2027). Wherever past the wall's face she is found, she is put back in the corridor.
    const end = layout.CORRIDOR.originX + layout.CORRIDOR.halfX;
    for (const past of [-0.5, 0, 0.5, 4]) {
      one.position.set(end + past, 0, layout.CORRIDOR.originZ);
      one.previousPosition.copy(one.position);
      frame();
      expect(one.position.x, `no key: found ${past} m past the end wall, she is back in the corridor`).toBeLessThan(end - 0.92);
    }
    // Player two, her own key: through.
    putIn(two, layout.CORRIDOR);
    expect(first(zone('hotel-yours-door', second).actions?.(second)).label).toBe('Go in — this is yours!');
    frames(70);
    two.position.set(band('suite-portal').centreX, 0, band('suite-portal').centreZ);
    two.previousPosition.copy(two.position);
    frame();
    expect(roomOf(two), 'player two is in the suite').toBe(layout.SUITE.space);
    expect(roomOf(one), 'player one was not taken with her').toBe(layout.CORRIDOR.space);
  });
});

describe('the lift: each child has her own', () => {
  it('takes player two from the lobby to the top floor, and player one stays where she is', () => {
    putIn(one, layout.BREAKFAST, 0, 3);
    const liftBand = layout.hotelDoorBands(layout.LOBBY).find((candidate) => candidate.kind === 'lift')!;
    putIn(two, layout.LOBBY);
    two.position.set(liftBand.centreX, 0, liftBand.centreZ);
    two.previousPosition.copy(two.position);
    const at = one.position.clone();
    frames(3);
    const lift = stayOf(1).lift;
    expect(lift.panelState()?.mode, 'her lift is waiting to be called').toBe('call');
    expect(lift.floors().find((floor) => floor.here)?.name, 'and knows the floor she is on, not the one player one is on').toBe('Lobby');
    expect(world.hotel.liftPanel.panelState(), "player one's panel shows nothing: she is not at the doors").toBeNull();
    lift.call();
    frames(240);
    expect(lift.panelState()?.mode, 'she is in the car').toBe('floors');
    expect(two.riding).toBe(true);
    lift.go(layout.HOTEL_FLOORS.length - 1);
    frames(600);
    expect(roomOf(two), 'she is on the top floor').toBe(layout.CORRIDOR.space);
    expect(two.riding, 'and let out').toBe(false);
    expect(one.position.distanceTo(at), 'player one was not moved').toBe(0);
    expect(one.riding, 'nor taken aboard').toBe(false);
    expect(roomOf(one)).toBe(layout.BREAKFAST.space);
  });

  it('brings her back down alone: a child left upstairs has a way out', () => {
    const liftBand = layout.hotelDoorBands(layout.CORRIDOR).find((candidate) => candidate.kind === 'lift')!;
    two.position.set(liftBand.centreX, 0, liftBand.centreZ);
    two.previousPosition.copy(two.position);
    frames(3);
    const lift = stayOf(1).lift;
    lift.call();
    frames(240);
    lift.go(0);
    frames(600);
    expect(roomOf(two), 'she is in the lobby').toBe(layout.LOBBY.space);
    expect(two.riding).toBe(false);
  });
});

describe('breakfast: a chair is one child\'s, first come, first served', () => {
  it('player two sits and eats; player one is not sat, is not offered her chair, and sits at another', () => {
    putIn(one, layout.BREAKFAST, 0, 3);
    putIn(two, layout.BREAKFAST, 1, 3);
    const chairs = zonesOf(second).filter((candidate) => candidate.id.startsWith('hotel-chair-'));
    expect(chairs.length).toBeGreaterThan(1);
    const herChair = chairs[0]!;
    expect(herChair.everyone).toBe(true);
    first(herChair.actions?.(second)).run(second);
    expect(two.riding, 'player two is sat').toBe(true);
    expect(one.riding, 'player one is not').toBe(false);
    expect(stayOf(1).seatedAt).toBe(herChair.id.replace('hotel-chair-', ''));
    expect(stayOf(0).seatedAt).toBeNull();
    expect(zonesOf().some((candidate) => candidate.id === herChair.id), 'her chair is not offered to player one').toBe(false);
    // Sat, she is offered the cereals and the way out; she eats one.
    const sat = zone(herChair.id, second).actions?.(second) ?? [];
    expect(sat.map((action) => action.id)).toContain('hop-down');
    sat.find((action) => action.id.startsWith('eat-'))!.run(second);
    frames(5);
    // Player one sits at another chair, and getting up is each child's own.
    const mine = zonesOf().find((candidate) => candidate.id.startsWith('hotel-chair-'))!;
    first(mine.actions?.()).run();
    expect(one.riding, 'player one is sat too').toBe(true);
    zone(herChair.id, second).actions?.(second).find((action) => action.id === 'hop-down')!.run(second);
    expect(two.riding, 'player two is up').toBe(false);
    expect(one.riding, 'player one is still sat').toBe(true);
    one.letGo();
    expect(stayOf(0).seatedAt, "and let go, player one's chair is free").toBeNull();
  });
});

describe('a nap is one child\'s', () => {
  it('player two sleeps: player one is awake, her bed is not offered, and each wakes on her own', () => {
    seat(true);
    putIn(one, layout.SUITE, 2, 0);
    putIn(two, layout.SUITE, 3, 0);
    const beds = zonesOf(second).filter((candidate) => candidate.id.startsWith('hotel-bed-'));
    expect(beds.length).toBe(3);
    const taken = screenLog.taken;
    first(beds[0]!.actions?.(second)).run(second);
    expect(world.hotel.nappingOf(two), 'player two is asleep').toBe(true);
    expect(two.sleeping).toBe(true);
    expect(world.hotel.isNapping, "the hotel's own nap is player one's, and she is awake").toBe(false);
    expect(world.hotel.nappingOf(one)).toBe(false);
    expect(one.riding).toBe(false);
    expect(screenLog.taken, 'her use button is the nap\'s').toBe(taken + 1);
    expect(zone(beds[0]!.id).actions?.() ?? [], 'her bed offers player one nothing').toEqual([]);
    // Player one sleeps in another, and is woken alone.
    first(zone(beds[1]!.id).actions?.()).run();
    expect(world.hotel.isNapping).toBe(true);
    world.hotel.wakeNap();
    expect(world.hotel.isNapping, 'player one is up').toBe(false);
    expect(world.hotel.nappingOf(two), 'player two sleeps on').toBe(true);
    // Her own hop wakes her.
    presses.jump = true;
    frame();
    presses.jump = false;
    expect(world.hotel.nappingOf(two), 'her own jump woke her').toBe(false);
    expect(two.riding).toBe(false);
    expect(screenLog.given, 'and her use button is hers again').toBe(taken + 1);
  });
});

describe('her pets go to bed with her, in the beds that are free', () => {
  it("sends player two's own pets to beds in her bedroom, and gets them up when she wakes", () => {
    seat(true, true);
    putIn(one, layout.SUITE, 2, 0);
    putIn(two, layout.SUITE, 3, 0);
    const beds = world.hotel.petBeds;
    expect(beds.length, 'control: the suite has pet beds').toBeGreaterThan(0);
    const bed = zonesOf(second).find((candidate) => candidate.id.startsWith('hotel-bed-'))!;
    first(bed.actions?.(second)).run(second);
    // Each bedroom has one little bed for each of player one's pets (one, with none): that many of hers have a bed, in line order.
    expect(herPets.sent.length, 'a pet of hers was sent to bed').toBeGreaterThan(0);
    expect(herPets.sent[0]!.uid).toBe('hers-a');
    const spots = beds.map((candidate) => candidate.spot as object);
    expect(herPets.sent.every((sent) => spots.includes(sent.spot)), "to the suite's own little beds").toBe(true);
    expect(new Set(herPets.sent.map((sent) => sent.spot)).size, 'no two in one bed').toBe(herPets.sent.length);
    expect(world.hotel.petBeds.filter((candidate) => candidate.asleep).length, 'and the hotel says those beds have a pet asleep in them').toBe(herPets.sent.length);
    world.hotel.wakeNap(two);
    expect(herPets.woken, 'up with her').toEqual(herPets.sent.map((sent) => sent.uid));
    expect(world.hotel.petBeds.some((candidate) => candidate.asleep), 'and the beds are empty again').toBe(false);
    seat(true);
  });
});

describe('the telly, for either child and for both', () => {
  it('player two sits and watches with her own controls; player one is free, and offered the place beside her', () => {
    seat(false);
    putIn(one, layout.SUITE, 2, 0);
    putIn(two, layout.SUITE, 3, 0);
    const sofa = zone('hotel-tv-sofa', second);
    expect(sofa.everyone, "the sofa is every child's").toBe(true);
    expect(first(sofa.actions?.(second)).label).toBe('Watch TV');
    first(sofa.actions?.(second)).run(second);
    expect(world.hotel.watchingTv, 'the telly is on').toBe(true);
    expect(two.riding, 'player two is sat').toBe(true);
    expect(one.riding, 'player one is not').toBe(false);
    expect(first(zone('hotel-tv-sofa').actions?.()).label, 'player one is offered the place beside her').toBe('Watch TV');
    // Player one's controls are not the remote's: QUIET says nothing, and hers gets her up.
    frames(3);
    expect(world.hotel.watchingTv, 'still watching').toBe(true);
    presses.sideways = true;
    frame();
    presses.sideways = false;
    expect(world.hotel.watchingTv, 'her own push sideways got her up').toBe(false);
    expect(two.riding).toBe(false);
    // And then it is player one's to sit at, as ever.
    first(zone('hotel-tv-sofa').actions?.()).run();
    expect(one.riding, 'player one is sat').toBe(true);
    // Player two sits down beside her: one telly, the two of them side by side.
    first(zone('hotel-tv-sofa', second).actions?.(second)).run(second);
    expect(two.riding && one.riding, 'both are sat').toBe(true);
    expect(one.position.distanceTo(two.position), 'not in one another').toBeGreaterThan(1.2);
    expect(zone('hotel-tv-sofa', second).actions?.(second) ?? [], 'nowhere left to sit').toEqual([]);
    frames(3);
    // Player two has had enough: up she gets, and player one watches on.
    presses.sideways = true;
    frame();
    presses.sideways = false;
    // Seen red with her getting up ending the watch for both: "expected false to be true".
    expect(one.riding && world.hotel.watchingTv, 'player one watches on').toBe(true);
    expect(two.riding).toBe(false);
    // And the other way about: player one goes, and the telly and the remote are player two's.
    first(zone('hotel-tv-sofa', second).actions?.(second)).run(second);
    one.letGo();
    expect(one.riding).toBe(false);
    expect(two.riding && world.hotel.watchingTv, 'player two watches on').toBe(true);
    frames(3);
    presses.sideways = true;
    frame();
    presses.sideways = false;
    expect(world.hotel.watchingTv || two.riding, 'with her own controls, up she gets, and the telly is off').toBe(false);
    // Both again. The red button gets up whoever pressed it, and the other watches on.
    first(zone('hotel-tv-sofa', second).actions?.(second)).run(second);
    first(zone('hotel-tv-sofa').actions?.()).run();
    expect(one.riding && two.riding).toBe(true);
    const { suiteTv } = (world.hotel as unknown as { interior: { suiteTv: { press(id: string, by?: Player): void } } }).interior;
    suiteTv.press('off', two);
    frames(60);
    expect(two.riding, 'player two turned it off for herself').toBe(false);
    // Seen red with the button ending the watch for both: "expected false to be true".
    expect(one.riding && world.hotel.watchingTv, 'and player one watches on').toBe(true);
    // And it goes off for both when something ends it.
    first(zone('hotel-tv-sofa', second).actions?.(second)).run(second);
    expect(one.riding && two.riding).toBe(true);
    world.hotel.stopWatchingTv();
    expect(one.riding || two.riding || world.hotel.watchingTv).toBe(false);
    seat(true);
  });
});

describe('a look out of the window, with two players, is in her own picture', () => {
  it('leaves the hotel drawn for the other child, and says whose picture is the park\'s', () => {
    putIn(one, layout.SUITE, 2, 0);
    putIn(two, layout.SUITE, 3, 0);
    const claims = screenLog.claims;
    const inside = (world.hotel as unknown as { interior: { lookOutside(room: HotelRoom, by?: Actor): void } }).interior;
    inside.lookOutside(layout.SUITE, second);
    frames(3);
    expect(world.hotel.looksOut(two), 'her picture is the park\'s').toBe(true);
    expect(world.hotel.looksOut(one)).toBe(false);
    expect(world.hotel.hotelRoot.visible, 'the hotel is still drawn for player one').toBe(true);
    expect(world.hotel.playerIsInside, 'player one is indoors still').toBe(true);
    expect(world.hotel.showsParkOnTv, 'the park is kept in the scene for her picture').toBe(true);
    expect(screenLog.claims, 'her own screen has the camera').toBe(claims + 1);
    expect(one.riding, 'player one is free').toBe(false);
    two.letGo();
    frames(2);
    expect(world.hotel.looksOut(two)).toBe(false);
    expect(world.hotel.showsParkOnTv).toBe(false);
    expect(screenLog.letGo, 'and gives it back').toBe(claims + 1);
  });

  it('a painting is looked at by one child at a time', () => {
    putIn(one, layout.LOBBY, 2, 6);
    putIn(two, layout.LOBBY, 3, 6);
    const art = zonesOf(second).find((candidate) => candidate.id.startsWith('hotel-art-'));
    expect(art, 'control: the lobby has a painting').toBeDefined();
    first(art!.actions?.(second)).run(second);
    expect(two.riding).toBe(true);
    expect(zone(art!.id).actions?.() ?? [], 'player one is not offered it meanwhile').toEqual([]);
    two.letGo();
    expect(zone(art!.id).actions?.().length, 'and is once she has done').toBe(1);
  });
});
