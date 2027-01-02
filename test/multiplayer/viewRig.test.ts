import { readFileSync } from 'node:fs';
import { type Fog, type Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { FrameContext, FramePlayer } from '../../src/core/types.ts';
import type { Player } from '../../src/entities/Player.ts';
import type { World } from '../../src/world/World.ts';
import { realScene, standInFor } from '../../src/core/sceneStandIn.ts';
import { NpcView } from '../../src/entities/npc/simLod.ts';
import { contextAt, digestOfDay, loadDayNight, makeRig, stateOf } from './dayNightRig.ts';

/**
 * **Each picture of two is lit for its own child** (`game/views/worldScope.ts`):
 * what `DayNight` does for one picture of several and puts back, what the
 * park's own clock does while player one is in a room, and, on the real
 * `World`, that a picture's lights are the very ones one player has in that
 * space.
 */

/** The golden of `dayNightGolden.test.ts`: a day in which a rig is asked for and put back after every step must not move it. */
const GOLDEN = 'ddd58a508079cf796c30440ed0f21cf6bd7c066a5260dbbb92303df168ce5fb7';

beforeAll(loadDayNight);

describe('DayNight, a rig for one picture of several', () => {
  it('asked for a room, a night and the park after every step, and put back, is the day it always was', () => {
    const rig = makeRig();
    let switched = 0;
    const { digest } = digestOfDay(rig, (context) => {
      rig.dayNight.update(context);
      const before = stateOf(rig);
      rig.dayNight.useRig(true, true);
      const room = stateOf(rig);
      rig.dayNight.useRig(false, false);
      rig.dayNight.useRig(true, false);
      rig.dayNight.useRig(false, true);
      rig.dayNight.restRig();
      expect(stateOf(rig)).toEqual(before);
      if (room.some((value, i) => value !== before[i])) switched += 1;
    });
    // The control: asking for a room's rig with a night sky really changed something, on every step
    // but the 30 of the nap, when the frame's own is a room under a night sky already.
    expect(switched).toBe(390);
    expect(digest).toBe(GOLDEN);
  });

  it('shows a room no sun, and the park its sun back with the room left as it was', () => {
    const rig = makeRig();
    const { dayNight, scene } = rig;
    dayNight.update(contextAt(0, new Vector3()));
    const fog = scene.fog as Fog;
    const park = { near: fog.near, far: fog.far };
    dayNight.useRig(true, false);
    expect([dayNight.sunLight.visible, dayNight.moonLight.visible, dayNight.fillLight.visible, dayNight.ambientLight.visible]).toEqual([false, false, false, false]);
    expect(fog.near === park.near && fog.far === park.far, 'a room has its own haze').toBe(false);
    // Nothing is fitted to a camera under a room's rig: the shadow map is the park's.
    const target = dayNight.keyLight.target.position.clone();
    dayNight.fitShadowsTo(rig.ground, 0, new Vector3(500, 0, 500));
    expect(dayNight.keyLight.target.position).toEqual(target);
    dayNight.useRig(false, false);
    expect([dayNight.sunLight.visible, dayNight.moonLight.visible, dayNight.fillLight.visible, dayNight.ambientLight.visible]).toEqual([true, true, true, true]);
    expect({ near: fog.near, far: fog.far }).toEqual(park);
    // One fog, written, never replaced; and no light's castShadow is touched.
    expect(scene.fog).toBe(fog);
    expect(dayNight.keyLight.castShadow).toBe(true);
  });

  it('puts the shadows round whoever the picture is of, and round player one without', () => {
    const rig = makeRig();
    const { dayNight } = rig;
    const her = new Vector3(40, 1, -25);
    dayNight.update(contextAt(0, her));
    dayNight.fitShadowsTo(rig.ground, 0);
    expect(dayNight.keyLight.target.position).toEqual(her);
    const other = new Vector3(-70, 2, 12);
    dayNight.fitShadowsTo(rig.ground, 0, other);
    expect(dayNight.keyLight.target.position).toEqual(other);
    dayNight.fitShadowsTo(rig.ground, 0);
    expect(dayNight.keyLight.target.position).toEqual(her);
  });

  it('the park keeps time while player one is in a room and another child is outdoors', () => {
    // Over a dusk, player one indoors throughout. Today's rule (one player: the control) freezes the park's look.
    const dusk = (parkLit: boolean | undefined) => {
      const rig = makeRig();
      const { dayNight, scene } = rig;
      dayNight.setTimeOfDay(0.7);
      const at = new Vector3();
      dayNight.update(contextAt(0, at));
      const first = { night: dayNight.nightFactor, fog: (scene.fog as Fog).color.getHex(), sun: dayNight.sunLight.intensity };
      for (let step = 1; step < 60; step += 1) {
        dayNight.setIndoors(true);
        if (parkLit === undefined) dayNight.update(contextAt(step, at));
        else dayNight.update(contextAt(step, at), parkLit);
      }
      // Player one's own picture is a room's either way.
      expect(dayNight.sunLight.visible).toBe(false);
      return { rig, first, last: { night: dayNight.nightFactor, fog: (scene.fog as Fog).color.getHex(), sun: dayNight.sunLight.intensity } };
    };
    const frozen = dusk(undefined);
    expect(frozen.last).toEqual(frozen.first);
    const kept = dusk(true);
    expect(kept.last.night).toBeGreaterThan(kept.first.night + 0.5);
    expect(kept.last.fog).not.toBe(kept.first.fog);
    expect(kept.last.sun).toBeLessThan(kept.first.sun);
    // And the other child's picture of the park is what one player out in it has at that hour.
    const alone = makeRig();
    alone.dayNight.setTimeOfDay(0.7);
    for (let step = 0; step < 60; step += 1) alone.dayNight.update(contextAt(step, new Vector3()));
    kept.rig.dayNight.useRig(false, false);
    expect(stateOf(kept.rig)).toEqual(stateOf(alone));
  });

  it('with the script of the golden and parkLit given as the default would be, is the same day', () => {
    const rig = makeRig();
    const { digest } = digestOfDay(rig, (context, step) => {
      const indoors = (step >= 60 && step < 130) || (step >= 300 && step < 330);
      rig.dayNight.update(context, !indoors);
    });
    expect(digest).toBe(GOLDEN);
  });
});

describe('a stand-in for the scene', () => {
  it('is the scene to everything but an identity test, and knows which scene it is', () => {
    const scene = new Scene();
    const standIn = standInFor(scene);
    expect(standIn).not.toBe(scene);
    expect(standIn.children).toBe(scene.children);
    expect(standIn.isScene).toBe(true);
    expect(standIn instanceof Scene).toBe(true);
    scene.fog = null;
    expect(standIn.fog).toBe(null);
    expect(realScene(standIn)).toBe(scene);
    expect(realScene(scene)).toBe(scene);
    // A WeakMap, as the renderer keeps its light states, holds the two apart.
    const states = new WeakMap<object, string>([[scene, 'hers']]);
    expect(states.get(standIn)).toBe(undefined);
  });

  /**
   * The stand-in is worth having only while three keeps a scene's light state
   * by the scene object and a material remembers one version of it. Read off
   * three's own source, so an upgrade that changes either fails here and
   * somebody measures again (`HANDOFF-mp-s1-views.md`, step 8).
   */
  it('three still keeps light state by scene object, and one version a material', () => {
    const three = new URL('../../node_modules/three/', import.meta.url);
    const read = (path: string): string => readFileSync(new URL(path, three), 'utf8');
    expect((JSON.parse(read('package.json')) as { version: string }).version).toBe('0.185.1');
    const states = read('src/renderers/webgl/WebGLRenderStates.js');
    expect(states).toContain('let renderStates = new WeakMap();');
    expect(states).toContain('function get( scene, renderCallDepth = 0 )');
    const renderer = read('src/renderers/WebGLRenderer.js');
    expect(renderer).toContain('currentRenderState = renderStates.get( scene, renderStateStack.length );');
    expect(renderer).toContain('materialProperties.lightsStateVersion !== lights.state.version');
    expect(read('src/renderers/webgl/WebGLLights.js')).toContain('state.version = nextVersion ++;');
  });
});

describe('the crowd is on screen in any picture', () => {
  const camera = (x: number): PerspectiveCamera => {
    const made = new PerspectiveCamera(40, 1, 0.5, 200);
    made.position.set(x, 20, 20);
    made.lookAt(x, 0, 0);
    made.updateMatrixWorld(true);
    return made;
  };

  it('one picture: the one frustum, as ever; two: either', () => {
    const view = new NpcView();
    view.note(camera(0));
    expect(view.onScreen(0, 0, 0, 1)).toBe(true);
    expect(view.onScreen(500, 0, 0, 1)).toBe(false);
    view.note(camera(500), 1);
    expect(view.onScreen(500, 0, 0, 1)).toBe(true);
    expect(view.onScreen(0, 0, 0, 1)).toBe(true);
    expect(view.onScreen(250, 0, 0, 1)).toBe(false);
    // The second picture is no longer drawn: three frames on its camera is forgotten, player one's being noted still.
    for (let i = 0; i < 3; i += 1) {
      view.tick();
      view.note(camera(0));
    }
    expect(view.onScreen(500, 0, 0, 1)).toBe(false);
  });
});

// --- on the real World ---------------------------------------------------------

const DT = 1 / 60;
let world: World;
let scene: Scene;
let player: Player;
let spaceAt: (x: number, z: number) => string;
let spaceIsIndoors: (space: string) => boolean;
let worldScope: typeof import('../../src/game/views/worldScope.ts').worldScope;
let input: FrameContext['input'];
let inPark: Vector3;
let frame = 0;
let quietly: <T>(body: () => T) => T;

function step(others: readonly Vector3[] | null = null): void {
  const players: FramePlayer[] | null = others
    ? [player.position, ...others].map((position, index) => ({ index, position, controls: input, space: spaceAt(position.x, position.z) }))
    : null;
  const context: FrameContext = { dt: DT, elapsed: frame * DT, input, playerPosition: player.position, cameraForward: new Vector3(0, 0, 1), frame, ...(players ? { players } : {}) };
  frame += 1;
  quietly(() => world.update(context));
}

/** The lights a picture drawn now would be lit by: every light visible all the way up to the scene, by kind, and how many of them cast a shadow. */
function lightsDrawn(): string {
  const count = { directional: 0, point: 0, spot: 0, hemisphere: 0, ambient: 0, casting: 0 };
  const visit = (node: Object3D): void => {
    if (!node.visible) return;
    const light = node as Object3D & { isLight?: boolean; isDirectionalLight?: boolean; isPointLight?: boolean; isSpotLight?: boolean; isHemisphereLight?: boolean; isAmbientLight?: boolean; castShadow: boolean };
    if (light.isLight) {
      if (light.isDirectionalLight) count.directional += 1;
      else if (light.isPointLight) count.point += 1;
      else if (light.isSpotLight) count.spot += 1;
      else if (light.isHemisphereLight) count.hemisphere += 1;
      else if (light.isAmbientLight) count.ambient += 1;
      if (light.castShadow) count.casting += 1;
    }
    for (const child of node.children) visit(child);
  };
  visit(scene);
  return JSON.stringify(count);
}

/** The world's scope asks nothing of the view itself. */
const NO_VIEW = null as unknown as import('../../src/game/views/RenderView.ts').RenderView;

interface Room {
  readonly name: string;
  readonly enter: () => boolean;
  readonly leave: () => void;
}
let rooms: Room[];

describe('on the real World', () => {
  beforeAll(async () => {
    const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
    const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
      builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
    };
    (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
      builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
    await import('../../procgen/install.ts');
    const harness = await import('../../scripts/park-harness.mts');
    quietly = harness.quietly;
    const { saveFlags } = await import('../../src/state/flags.ts');
    const { InputSystem } = await import('../../src/core/input/InputSystem.ts');
    const { Player: PlayerClass } = await import('../../src/entities/Player.ts');
    const { groundNear } = await import('../../src/world/building/ground.ts');
    const { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } = await import('../../src/world/entrance/layout.ts');
    const { CASTLE_ROOF } = await import('../../src/world/building/floors.ts');
    const { CASTLE_GREAT_HALL_DECK } = await import('../../src/world/building/castleFurniture.ts');
    ({ spaceAt } = await import('../../src/world/spaces.ts'));
    ({ spaceIsIndoors } = await import('../../src/world/indoors.ts'));
    ({ worldScope } = await import('../../src/game/views/worldScope.ts'));
    saveFlags.markArrived();
    const park = quietly(() => harness.buildHeadlessPark());
    world = park.world;
    scene = park.scene;
    input = new InputSystem();
    player = quietly(() => new PlayerClass(world.physics, park.camera, new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z)));
    scene.add(player.group);
    quietly(() => world.attachPlayer(player));
    inPark = new Vector3(ENTRANCE_PLAYER_X, groundNear(world.physics, ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, 3), ENTRANCE_PLAYER_Z);
    player.teleportTo(inPark.x, inPark.y, inPark.z, 0);
    for (let i = 0; i < 10; i += 1) step();

    const building = world.building as unknown as { spaces: { changeTo(midpoint: () => void): void }; leaveInterior(): void };
    const leaveCastle = (): void => building.spaces.changeTo(() => building.leaveInterior());
    const hotelInterior = (): { leaveToPark(): void } | null => (world.hotel as unknown as { interior: { leaveToPark(): void } | null }).interior;
    const outside = (of: unknown) => (): void => (of as { standOutside(facing: number): void }).standOutside(0);
    rooms = [
      { name: 'hotel lobby', enter: () => world.hotel.requestEnterLobby(), leave: () => hotelInterior()?.leaveToPark() },
      { name: 'library', enter: () => world.library.requestEnter(), leave: outside(world.library) },
      { name: 'arcade', enter: () => world.arcade.requestEnter(), leave: outside(world.arcade) },
      { name: 'planetarium', enter: () => world.planetarium.requestEnter(), leave: outside(world.planetarium) },
      { name: 'penguin house', enter: () => world.penguinHouse.requestEnter(), leave: outside(world.penguinHouse) },
      { name: 'reptile house', enter: () => world.reptileHouse.requestEnter(), leave: () => (world.reptileHouse as unknown as { leaveToOutside(): void }).leaveToOutside() },
      { name: 'castle mall', enter: () => world.building.enterCastleSpawn(0), leave: leaveCastle },
      { name: 'castle great hall', enter: () => world.building.enterCastleSpawn(CASTLE_GREAT_HALL_DECK), leave: leaveCastle },
      { name: 'castle roof', enter: () => world.building.enterCastleSpawn(CASTLE_ROOF.index), leave: leaveCastle },
    ];
  }, 180_000);

  it('a space is a room exactly where player one is indoors, and each picture of two has the lights one player has there', () => {
    // One player in the park: what a picture of the park is lit by.
    expect(spaceIsIndoors(spaceAt(player.position.x, player.position.z))).toBe(world.playerInAnyInterior);
    const parkLights = lightsDrawn();
    expect(JSON.parse(parkLights)).toMatchObject({ directional: 3, hemisphere: 1 });
    const seen: string[] = [];
    let indoorsSeen = 0;
    for (const room of rooms) {
      expect(quietly(() => room.enter()), `${room.name}: its door let her in`).toBe(true);
      // The door's midpoint, then the frame `setIndoors` lags by.
      for (let i = 0; i < 3; i += 1) step();
      const space = spaceAt(player.position.x, player.position.z);
      expect(space, room.name).not.toBe('garden');
      // The control of `indoors.ts`: by space, the answer the buildings give for player one.
      expect(spaceIsIndoors(space), `${room.name} (${space})`).toBe(world.playerInAnyInterior);
      if (world.playerInAnyInterior) indoorsSeen += 1;
      // One player in this room: its lights, and none of the park's.
      const alone = lightsDrawn();
      const aloneFog = { near: (scene.fog as Fog | null)?.near, far: (scene.fog as Fog | null)?.far };

      // A second child out in the park: both spaces are drawn now, and the frame's light is player one's.
      for (let i = 0; i < 3; i += 1) step([inPark]);
      expect(world.parkDrawn, `${room.name}: the park is drawn for the child in it`).toBe(true);
      const both = lightsDrawn();
      const scope = worldScope({ world, spaceOf: (index) => (index === 0 ? space : 'garden') });
      const census = world.drawnSpaces.census();
      scope.enter(0, NO_VIEW);
      const hers = lightsDrawn();
      expect(hers, `${room.name}: player one's picture is lit as one player's is there`).toBe(alone);
      if (world.playerInAnyInterior) expect({ near: (scene.fog as Fog | null)?.near, far: (scene.fog as Fog | null)?.far }).toEqual(aloneFog);
      scope.enter(1, NO_VIEW);
      expect(lightsDrawn(), `${room.name}: the other picture is lit as the park is`).toBe(parkLights);
      scope.leave();
      expect(lightsDrawn(), `${room.name}: the frame's own again`).toBe(both);
      expect(world.drawnSpaces.census()).toEqual(census);
      seen.push(`${room.name} ${alone}${both === alone ? '' : ` (unmasked ${both})`}`);

      quietly(() => room.leave());
      for (let i = 0; i < 3; i += 1) step();
      expect(spaceAt(player.position.x, player.position.z), `${room.name}: leaving`).toBe('garden');
      expect(lightsDrawn(), `${room.name}: back in the park`).toBe(parkLights);
    }
    process.stderr.write(`viewRig: the park ${parkLights}; ${rooms.length} rooms, ${indoorsSeen} of them indoors:\n  ${seen.join('\n  ')}\n`);
    // Every room but the castle's roof, which is open to the sky.
    expect(indoorsSeen).toBe(rooms.length - 1);
  });
});
