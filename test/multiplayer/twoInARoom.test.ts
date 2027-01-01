import { beforeAll, describe, expect, it } from 'vitest';
import type { Object3D } from 'three';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { PlayerSession } from '../../src/game/session/PlayerSession';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { PortalBand } from '../../src/world/tapSpacing';
import type { World } from '../../src/world/World';

/**
 * **Two children and one building's doors** (`world/occupancy.ts`): either
 * child walks in and out on her own, the room stays drawn while anyone is in
 * it, and one child's door, cooldown and refusal are never the other's.
 *
 * The real park, headless (`scripts/park-harness.mts`, every room furnished
 * up front), with two real `Player`s. A child "walks through" a band by being
 * stood in it: a walk of no length inside a band is a band walked through
 * (`tapSpacing.ts`'s `bandCrossed`). Each building's `update` is called as
 * the world calls it. Every park module is imported after the checked-in park
 * is offered (`test/lazy/castleDoor.test.ts` says why).
 *
 * **Seen red** (1 Jan 2027, park 5, all five buildings on the list), each by
 * making that building's leave hide its room whatever the other child is
 * doing, the bug this is here for: the Penguin House `5 failed | 10 passed`,
 * the planetarium `5 failed | 10 passed`, the library `6 failed | 9 passed`
 * (its den's test with them), the Reptile House `4 failed | 11 passed`. And
 * all five at once, with `walkOthers` walking her on the `covered` it is
 * handed and not her own iris, and `cut` not calling a `ready` function:
 * `8 failed | 7 passed`, among them "the arcade: other child still inside, so
 * the room is still drawn: expected false to be true", "her own iris is up:
 * she stops" and "the room is asked for now, and nothing moves until it is
 * here: expected [] to deeply equal [ 'ready called' ]".
 */

/** One converted building, as this test drives it. */
interface Doors {
  readonly name: string;
  /** Its rooms' root: drawn while anyone is inside. */
  readonly root: () => Object3D;
  /** The way in from the park, and the way out of the room. */
  readonly bands: () => readonly [PortalBand, PortalBand];
  readonly update: (context: FrameContext) => void;
  readonly playerIsInside: () => boolean;
  readonly isInside: (player: Player) => boolean;
  readonly leaveNow: (then: () => void, player?: Player) => boolean;
  readonly releasePlayer: () => void;
  /** The room cannot be fetched from now (`true`), or can again. */
  readonly offline: (off: boolean) => void;
  /** Forget the furnished room, so the door has to fetch it: null where that cannot be done from here. */
  readonly unfurnish: (() => () => void) | null;
}

/** Controls whose iris runs at once, as the harness's does; a `ready` is waited on first, as every iris does. */
interface Hands extends SpaceTransitionControls {
  cancelled: number;
  snapped: number;
  /** Every wait an iris of hers is holding for. */
  readonly waits: Promise<unknown>[];
}

let world: World;
let one: Player;
let two: Player;
let hands: Hands;
let buildings: Doors[];
let elapsed = 0;
let sessionsModule: typeof import('../../src/game/session/PlayerSessions');
let doorsModule: typeof import('../../src/game/session/sessionDoors');
let spaceAt: (x: number, z: number) => string;

function makeHands(): Hands {
  const made: Hands = {
    cancelled: 0,
    snapped: 0,
    waits: [],
    cancelWalk: () => {
      made.cancelled += 1;
    },
    snapCamera: () => {
      made.snapped += 1;
    },
    iris: (midpoint, ready, opened) => {
      const go = (): void => {
        midpoint();
        opened?.();
      };
      if (ready === undefined) go();
      else made.waits.push((typeof ready === 'function' ? ready() : ready).then(go, go));
    },
  };
  return made;
}

/** A frame of one building. */
function frame(doors: Doors, dt = 1 / 60): void {
  elapsed += dt;
  doors.update({
    dt,
    elapsed,
    frame: Math.round(elapsed * 60),
    playerPosition: one.position,
    input: { manualMoveActive: false, moveAmount: 0, justPressed: () => false, peekX: 0, peekY: 0 },
  } as unknown as FrameContext);
}

/** Stands `player` in `band`, as the last step of a walk into it leaves her. */
function standIn(player: Player, band: PortalBand): void {
  player.position.set(band.centreX, band.y, band.centreZ);
  player.previousPosition.copy(player.position);
}

/** Long enough for a door's cooldown to have run out. */
function wait(doors: Doors): void {
  for (let i = 0; i < 70; i += 1) frame(doors);
}

/** Walks `player` through `doors`' way in, or its way out, and runs the frame that notices. */
function through(doors: Doors, player: Player, way: 'in' | 'out'): void {
  standIn(player, doors.bands()[way === 'in' ? 0 : 1]);
  frame(doors);
}

/** Both children out in the park, well away from any door, every cooldown run out. */
function reset(doors: Doors): void {
  doors.releasePlayer();
  world.releaseVisitor(two);
  for (const player of [one, two]) {
    player.position.set(0, 0, 0);
    player.previousPosition.copy(player.position);
  }
  wait(doors);
  expect(doors.root().visible, `${doors.name}: control: nobody inside, so nothing drawn`).toBe(false);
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
  const interiors = await import('../../src/world/interiors');
  sessionsModule = await import('../../src/game/session/PlayerSessions');
  doorsModule = await import('../../src/game/session/sessionDoors');
  spaceAt = (await import('../../src/world/spaces')).spaceAt;

  world = buildHeadlessPark().world;
  one = new PlayerClass(world.physics, new IsoCamera(), new Vector3(0, 0, 0));
  two = new PlayerClass(world.physics, new IsoCamera(), new Vector3(1, 0, 0));
  hands = makeHands();

  /** A lazy room made unfetchable, or fetchable again. */
  const fetching = (part: { load: () => Promise<unknown> }): ((off: boolean) => void) => {
    const real = part.load;
    return (off) => {
      part.load = off ? () => Promise.reject(new Error('offline')) : real;
    };
  };
  /** A furnished room forgotten (the building's own field), and put back by what this returns. */
  const forget = (building: object, field: string) => (): (() => void) => {
    const holder = building as Record<string, unknown>;
    const had = holder[field];
    if (had === null || had === undefined) throw new Error(`twoInARoom: no furnished ${field} to forget`);
    holder[field] = null;
    return () => {
      holder[field] = had;
    };
  };

  const { arcade, penguinHouse, planetarium, library, reptileHouse } = world;
  buildings = [
    {
      name: 'the arcade',
      root: () => arcade.roomRoot,
      bands: () => arcade.doorBands() as [PortalBand, PortalBand],
      update: (context) => arcade.update(context),
      playerIsInside: () => arcade.playerIsInside,
      isInside: (player) => arcade.isInside(player),
      leaveNow: (then, player) => arcade.leaveNow(then, player),
      releasePlayer: () => arcade.releasePlayer(),
      offline: fetching(interiors.ARCADE_ROOM),
      unfurnish: forget(arcade, 'room'),
    },
    {
      name: 'the Penguin House',
      root: () => penguinHouse.roomRoot,
      bands: () => penguinHouse.doorBands() as [PortalBand, PortalBand],
      update: (context) => penguinHouse.update(context),
      playerIsInside: () => penguinHouse.playerIsInside,
      isInside: (player) => penguinHouse.isInside(player),
      leaveNow: (then, player) => penguinHouse.leaveNow(then, player),
      releasePlayer: () => penguinHouse.releasePlayer(),
      offline: fetching(interiors.PENGUIN_ROOM),
      unfurnish: forget(penguinHouse, 'hall'),
    },
    {
      name: 'the planetarium',
      root: () => planetarium.roomRoot,
      bands: () => planetarium.doorBands() as [PortalBand, PortalBand],
      update: (context) => planetarium.update(context),
      playerIsInside: () => planetarium.playerIsInside,
      isInside: (player) => planetarium.isInside(player),
      leaveNow: (then, player) => planetarium.leaveNow(then, player),
      releasePlayer: () => planetarium.releasePlayer(),
      offline: fetching(interiors.PLANETARIUM_ROOM),
      unfurnish: forget(planetarium, 'room'),
    },
    {
      name: 'the library',
      root: () => library.roomRoot,
      bands: () => library.doorBands() as unknown as [PortalBand, PortalBand],
      update: (context) => library.update(context),
      playerIsInside: () => library.playerIsInside,
      isInside: (player) => library.isInside(player),
      leaveNow: (then, player) => library.leaveNow(then, player),
      releasePlayer: () => library.releasePlayer(),
      offline: fetching(interiors.LIBRARY_ROOM),
      unfurnish: forget(library, 'room'),
    },
    {
      name: 'the Reptile House',
      root: () => reptileHouse.hallRoot,
      bands: () => reptileHouse.doorBands() as [PortalBand, PortalBand],
      update: (context) => reptileHouse.update(context),
      playerIsInside: () => reptileHouse.playerIsInside,
      isInside: (player) => reptileHouse.isInside(player),
      leaveNow: (then, player) => reptileHouse.leaveNow(then, player),
      releasePlayer: () => reptileHouse.releasePlayer(),
      // Its hall is four files fetched together: what fails here is the whole of it.
      offline: (off) => {
        const house = reptileHouse as unknown as { furnish?: () => Promise<void> };
        if (off) house.furnish = () => Promise.reject(new Error('offline'));
        else delete house.furnish;
      },
      unfurnish: forget(reptileHouse, 'hall'),
    },
  ];

  // Player one as each building is told of her; player two as the park tells
  // them all (`World.attachVisitor`), with hands of her own.
  arcade.attachPlayer(one);
  penguinHouse.attachPlayer(one);
  planetarium.attachPlayer(one);
  library.attachPlayer(one);
  reptileHouse.attachPlayer(one);
  // Not aboard the cat bus: what is asked here is the doors, of a child on her own feet.
  const { arrival } = world.entrance;
  if (arrival) arrival.attachSecond = () => {};
  world.attachVisitor(two, hands);
  expect(two.riding, 'control: player two is on her own feet, or no door would open for her').toBe(false);
}, 240_000);

describe('two children and a building\'s doors', () => {
  it('has every converted building on the list, each with a way in and a way out', () => {
    expect(buildings.map((doors) => doors.name)).toEqual(['the arcade', 'the Penguin House', 'the planetarium', 'the library', 'the Reptile House']);
    for (const doors of buildings) expect(doors.bands().length, doors.name).toBeGreaterThanOrEqual(2);
  });

  it('lets player two in on her own: she is inside, player one is not, and the room is drawn', () => {
    for (const doors of buildings) {
      reset(doors);
      const snapped = hands.snapped;
      through(doors, two, 'in');
      expect(doors.isInside(two), `${doors.name}: player two is inside`).toBe(true);
      expect(doors.playerIsInside(), `${doors.name}: player one is not`).toBe(false);
      expect(doors.isInside(one), `${doors.name}: player one is not, asked by name`).toBe(false);
      expect(doors.root().visible, `${doors.name}: the room is drawn`).toBe(true);
      expect(hands.snapped, `${doors.name}: her own camera was put on her`).toBe(snapped + 1);
      expect(world.visitorServedIn(spaceAt(two.position.x, two.position.z)), `${doors.name}: she may be left in this room alone`).toBe(true);
    }
  });

  it('player one walks in and out: the room is still drawn for player two, whose door is untouched', () => {
    for (const doors of buildings) {
      reset(doors);
      through(doors, two, 'in');
      wait(doors);
      const at = two.position.clone();
      through(doors, one, 'in');
      expect(doors.playerIsInside(), `${doors.name}: player one is inside`).toBe(true);
      expect(doors.isInside(two), `${doors.name}: player two still is`).toBe(true);
      wait(doors);
      through(doors, one, 'out');
      expect(doors.playerIsInside(), `${doors.name}: player one is out`).toBe(false);
      expect(doors.isInside(two), `${doors.name}: the other child is still inside`).toBe(true);
      expect(doors.root().visible, `${doors.name}: other child still inside, so the room is still drawn`).toBe(true);
      expect(two.position.distanceTo(at), `${doors.name}: player two was not moved`).toBe(0);
      // Player one's door has only just fired: its cooldown is hers alone.
      through(doors, two, 'out');
      expect(doors.isInside(two), `${doors.name}: player two's door opens at once, whatever player one's cooldown`).toBe(false);
      expect(doors.root().visible, `${doors.name}: both out, nothing drawn`).toBe(false);
    }
  });

  it('player two walks out while player one stays: the room is still drawn', () => {
    for (const doors of buildings) {
      reset(doors);
      through(doors, one, 'in');
      through(doors, two, 'in');
      wait(doors);
      through(doors, two, 'out');
      expect(doors.isInside(two), `${doors.name}: player two is out`).toBe(false);
      expect(doors.playerIsInside(), `${doors.name}: player one still inside`).toBe(true);
      expect(doors.root().visible, `${doors.name}: still drawn for player one`).toBe(true);
    }
  });

  it('holds a child off her own door for its cooldown, and not the other child', () => {
    for (const doors of buildings) {
      reset(doors);
      through(doors, two, 'in');
      // Straight back into the way out: her cooldown refuses it (the exit is not guarded by it in every
      // building, so what is asked is the way in again, from outside).
      through(doors, two, 'out');
      through(doors, two, 'in');
      const heldOff = !doors.isInside(two);
      through(doors, one, 'in');
      expect(doors.playerIsInside(), `${doors.name}: player one's door opens while player two's is cooling`).toBe(true);
      expect(heldOff, `${doors.name}: control: player two was held off the door she had just come out of`).toBe(true);
    }
  });

  it('takes each child out by the map\'s way, player one unless told which', () => {
    for (const doors of buildings) {
      reset(doors);
      through(doors, one, 'in');
      through(doors, two, 'in');
      wait(doors);
      let out = 0;
      expect(doors.leaveNow(() => (out += 1), two), `${doors.name}: player two leaves`).toBe(true);
      expect([doors.isInside(two), doors.playerIsInside(), doors.root().visible], `${doors.name}: two out, one in, still drawn`).toEqual([false, true, true]);
      // The harness's iris, which is player one's here, runs nothing once open: only player two's `then` is counted.
      expect(doors.leaveNow(() => {}), `${doors.name}: player one leaves`).toBe(true);
      expect([doors.playerIsInside(), doors.root().visible, out], `${doors.name}: both out`).toEqual([false, false, 1]);
      expect(doors.leaveNow(() => {}, two), `${doors.name}: nobody to take out`).toBe(false);
    }
  });

  it('a child taken out by something that is not a door leaves nothing drawn behind her', () => {
    for (const doors of buildings) {
      reset(doors);
      through(doors, two, 'in');
      world.releaseVisitor(two);
      expect(doors.isInside(two), `${doors.name}: player two is no longer inside`).toBe(false);
      expect(doors.root().visible, `${doors.name}: nobody inside, nothing drawn`).toBe(false);
      // And with player one in it, it stays drawn.
      two.position.set(0, 0, 0);
      two.previousPosition.copy(two.position);
      wait(doors);
      through(doors, one, 'in');
      through(doors, two, 'in');
      world.releaseVisitor(two);
      expect([doors.playerIsInside(), doors.root().visible], `${doors.name}: player one still in her room`).toEqual([true, true]);
    }
  });

  it('a second child put down in a room without its door is taken for inside it', () => {
    for (const doors of buildings) {
      reset(doors);
      through(doors, one, 'in');
      // As `standBeside` leaves her: beside player one, told to no building.
      two.position.copy(one.position);
      two.previousPosition.copy(two.position);
      frame(doors);
      expect(doors.isInside(two), `${doors.name}: she is inside`).toBe(true);
      wait(doors);
      through(doors, one, 'out');
      expect(doors.root().visible, `${doors.name}: and her room outlives player one's leaving`).toBe(true);
    }
  });

  it('a door that refused one child still opens for the other', async () => {
    for (const doors of buildings) {
      if (!doors.unfurnish) continue;
      reset(doors);
      const restore = doors.unfurnish();
      doors.offline(true);
      const refusals: unknown[] = [];
      const error = console.error;
      console.error = (...said: unknown[]) => void refusals.push(said);
      try {
        through(doors, two, 'in');
        await Promise.all(hands.waits.splice(0));
        expect(doors.isInside(two), `${doors.name}: the room could not be fetched, so player two stays out`).toBe(false);
        expect(refusals.length, `${doors.name}: control: the door said it refused`).toBe(1);
        // Still in the doorway, cooldown over: the door does not fire again under her.
        wait(doors);
        standIn(two, doors.bands()[0]);
        frame(doors);
        expect(hands.waits.length, `${doors.name}: a refused door waits for her to step away`).toBe(0);
      } finally {
        console.error = error;
        doors.offline(false);
        restore();
      }
      through(doors, one, 'in');
      expect(doors.playerIsInside(), `${doors.name}: player one's door is not refused`).toBe(true);
    }
  });
});

describe('the library\'s secret den, with two children', () => {
  it('stays drawn and open for a child in it when the other walks out of the library', async () => {
    const { LIBRARY_DEN_DOORWAY_STAND, LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z, LIBRARY_FLOOR_Y } = await import('../../src/world/library/layout');
    const { library } = world;
    const doors = buildings.find(({ name }) => name === 'the library')!;
    reset(doors);
    through(doors, one, 'in');
    through(doors, two, 'in');
    expect(library.denRoot.visible, 'control: the shelf is shut and nobody is in the den, so it is not drawn').toBe(false);
    // Player two in the den, as a jet pack over the wall leaves her.
    const warn = console.warn;
    console.warn = () => {};
    try {
      two.position.set(LIBRARY_ORIGIN_X + LIBRARY_DEN_DOORWAY_STAND.x, LIBRARY_FLOOR_Y, LIBRARY_ORIGIN_Z + LIBRARY_DEN_DOORWAY_STAND.z);
      two.previousPosition.copy(two.position);
      frame(doors);
    } finally {
      console.warn = warn;
    }
    expect(library.denRoot.visible, 'player two is in the den: it is drawn though player one is not in it').toBe(true);
    wait(doors);
    through(doors, one, 'out');
    frame(doors);
    expect([doors.root().visible, library.denRoot.visible], 'player one has left: the room and the den are still drawn for player two').toEqual([true, true]);
    world.releaseVisitor(two);
    expect([doors.root().visible, library.denRoot.visible], 'nobody in the library: nothing of it drawn').toEqual([false, false]);
  });
});

describe('a door with no iris', () => {
  it('runs the midpoint and then what follows it, at once', () => {
    const said: string[] = [];
    doorsModule.cut(
      () => said.push('midpoint'),
      undefined,
      () => said.push('opened'),
    );
    expect(said).toEqual(['midpoint', 'opened']);
  });

  it('calls a `ready` that is a function exactly once, before the midpoint, and waits for it', async () => {
    const said: string[] = [];
    let finish = (): void => {};
    const ready = (): Promise<void> => {
      said.push('ready called');
      return new Promise<void>((resolve) => {
        finish = () => {
          said.push('room built');
          resolve();
        };
      });
    };
    doorsModule.cut(() => said.push('midpoint'), ready, () => said.push('opened'));
    expect(said, 'the room is asked for now, and nothing moves until it is here').toEqual(['ready called']);
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(said).toEqual(['ready called', 'room built', 'midpoint', 'opened']);
  });

  it('still runs the midpoint when what it waited for failed: the owner refuses, the door never hangs', async () => {
    let ran = 0;
    doorsModule.cut(() => (ran += 1), Promise.reject(new Error('offline')));
    await Promise.resolve();
    await Promise.resolve();
    expect(ran).toBe(1);
  });

  it('is what a child\'s door is until her half has an iris, and her half\'s iris after', () => {
    const asked: string[] = [];
    const session = {
      wipe: null as PlayerSession['wipe'],
      tapNavigator: { cancel: () => asked.push('cancel') },
      camera: { snapToPlayer: () => asked.push('snap') },
      player: { position: {} },
    };
    const controls = doorsModule.doorControlsFor(() => session as unknown as PlayerSession);
    expect(controls.throughDoor, 'no close-up camera for her door').toBeUndefined();
    controls.cancelWalk();
    controls.snapCamera();
    controls.iris(() => asked.push('midpoint'));
    expect(asked).toEqual(['cancel', 'snap', 'midpoint']);
    const ready = Promise.resolve();
    const opened = (): void => {};
    session.wipe = (midpoint, onOpened, waits) => {
      asked.push(onOpened === opened && waits === ready ? 'her iris, in its own order' : 'her iris, arguments crossed');
      midpoint();
    };
    controls.iris(() => asked.push('behind it'), ready, opened);
    expect(asked.slice(3)).toEqual(['her iris, in its own order', 'behind it']);
  });
});

describe('the other child\'s walk', () => {
  /** A session as `walkOthers` reads one: where she is, whether her iris is up, and what her walk was told. */
  function fake(space: string, wiping: boolean): PlayerSession & { walkedCovered: boolean | null } {
    const made = {
      space,
      wiping,
      walkedCovered: null as boolean | null,
      player: { riding: false },
      frame: {},
      keepTime: () => {},
      walk: (_paused: boolean, covered: boolean) => {
        made.walkedCovered = covered;
      },
    };
    return made as unknown as PlayerSession & { walkedCovered: boolean | null };
  }
  const clock = { dt: 1 / 60, elapsed: 0, frame: 0 } as unknown as FrameContext;

  it('goes on while player one\'s own iris is up, and stops for her own or the whole screen\'s', () => {
    const first = fake('garden', true);
    const second = fake('garden', false);
    const sessions = new sessionsModule.PlayerSessions(first);
    sessions.join(second);
    sessions.walkOthers(clock, false, false, 1 / 60);
    expect(second.walkedCovered, 'player one is behind her iris: player two still moves').toBe(false);

    (second as unknown as { wiping: boolean }).wiping = true;
    sessions.walkOthers(clock, false, false, 1 / 60);
    expect(second.walkedCovered, 'her own iris is up: she stops').toBe(true);

    (second as unknown as { wiping: boolean }).wiping = false;
    sessions.walkOthers(clock, false, true, 1 / 60);
    expect(second.walkedCovered, 'the whole screen is covered: she stops').toBe(true);
  });
});
