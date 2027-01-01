import { beforeAll, describe, expect, it } from 'vitest';
import type { ScriptedSource } from '../../src/core/input';
import type { PlayerSession } from '../../src/game/session/PlayerSession';
import type { PlayerSessions } from '../../src/game/session/PlayerSessions';
import type { Physics } from '../../src/physics/Physics';

/**
 * **Two local players, each a `PlayerSession`**: each moves under her own
 * controls, a tap in a view walks that view's child, the two are solid to
 * each other, and one player is built as she always was.
 *
 * Headless: the real `Player`, `TapNavigator`, `Parade` and `InputSystem` on
 * a bare physics world (the terrain alone), stepped in the order `Game.tick`
 * steps them. Every park module is imported after the checked-in park is
 * offered (`test/lazy/castleDoor.test.ts` says why).
 */

interface Rig {
  readonly physics: Physics;
  readonly sessions: PlayerSessions;
  readonly first: PlayerSession;
  readonly second: PlayerSession | null;
  /** What each player's hands are doing: scripted, in place of a device. */
  readonly hands: readonly ScriptedSource[];
  /** `frames` frames of a 60th of a second, in the game's order. */
  run(frames: number): void;
}

let makeRig: (players: 1 | 2) => Rig;
let gameStore: unknown;
let playerRadius = 0;

beforeAll(async () => {
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  const { Scene, Vector3 } = await import('three');
  const { InputSystem, ScriptedSource: Scripted } = await import('../../src/core/input');
  const { IsoCamera } = await import('../../src/core/IsoCamera');
  const { PLAYER_RADIUS } = await import('../../src/core/constants');
  const { Player, PLAYER_PUT_DOWN } = await import('../../src/entities/Player');
  const { Physics: PhysicsClass } = await import('../../src/physics/Physics');
  const { circleBoundary } = await import('../../src/world/boundary');
  const { NavGrid } = await import('../../src/world/NavGrid');
  const { capMesh } = await import('../../src/world/terrain');
  const { RouteScheduler } = await import('../../src/world/routeScheduler');
  const { playerOne } = await import('../../src/state/profile');
  const { EVERYTHING } = await import('../../src/game/session/deviceSplit');
  const { PlayerSession: Session } = await import('../../src/game/session/PlayerSession');
  const { PlayerSessions: Sessions } = await import('../../src/game/session/PlayerSessions');
  const { makeSecondPlayer } = await import('../../src/game/session/secondPlayer');
  gameStore = (await import('../../src/state')).gameStore;
  playerRadius = PLAYER_RADIUS;

  makeRig = (players) => {
    const physics = new PhysicsClass();
    const scene = new Scene();
    // Open ground with nothing on it: the planet's cap.
    const boundary = circleBoundary(60);
    const ground = capMesh(boundary.extent, 4, 8);
    physics.addStatic(physics.R.ColliderDesc.trimesh(ground.vertices, ground.indices), 'ground');
    physics.step(0);
    const navGrid = new NavGrid(physics, PLAYER_PUT_DOWN, boundary);
    const routes = new RouteScheduler();
    const hands = [new Scripted(), new Scripted()];
    const camera = new IsoCamera();
    const none = { keyboard: false, mouse: false, gamepad: false } as const;
    const input = new InputSystem({ ...none, sources: [hands[0]!] });
    const player = new Player(physics, camera, new Vector3(0, 0, 0));
    scene.add(player.group);
    const first = new Session({
      index: 0,
      profile: playerOne,
      devices: EVERYTHING,
      input,
      camera,
      player,
      physics,
      scene,
      navGrid,
      routes,
      visibleCeiling: () => Infinity,
    });
    camera.snapToPlayer(player.position);
    const sessions = new Sessions(first);
    let second: PlayerSession | null = null;
    if (players === 2) {
      second = makeSecondPlayer({
        first,
        devices: none,
        sources: [hands[1]!],
        physics,
        scene,
        navGrid,
        routes,
        visibleCeiling: () => Infinity,
        attach: () => {},
      });
      sessions.join(second);
    }
    physics.step(0);
    let elapsed = 0;
    let frame = 0;
    const dt = 1 / 60;
    return {
      physics,
      sessions,
      first,
      second,
      hands,
      run(frames) {
        for (let i = 0; i < frames; i += 1) {
          elapsed += dt;
          frame += 1;
          first.readControls();
          sessions.readOthers();
          first.frame.dt = dt;
          first.frame.elapsed = elapsed;
          first.frame.frame = frame;
          first.walk(false, false, true, dt);
          sessions.walkOthers(first.frame, false, false, dt);
          first.follow();
          sessions.followOthers(dt, true);
          for (const system of first.systems) system.update(first.frame);
          sessions.updateOthers();
          physics.step(dt);
          routes.endFrame();
        }
      },
    };
  };
}, 120_000);

/** Takes a player's body out of the physics' reckoning: the control for "solid to each other". */
function ghost(session: PlayerSession): void {
  (session.player as unknown as { body: { collider: { setCollisionGroups(groups: number): void } } }).body.collider.setCollisionGroups(0);
}

const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('two player sessions', () => {
  it('each child moves under her own controls and the other stands still', () => {
    const rig = makeRig(2);
    const one = rig.first.player.position;
    const two = rig.second!.player.position;
    rig.run(30);
    const oneAt = one.clone();
    const twoAt = two.clone();
    expect(flat(oneAt, twoAt), 'control: the second child is put down beside the first, not on her').toBeGreaterThan(1);

    rig.hands[1]!.move(1, 0);
    rig.run(60);
    rig.hands[1]!.rest();
    expect(flat(two, twoAt), "player two walks on player two's stick").toBeGreaterThan(2);
    expect(flat(one, oneAt), "player one does not move on player two's stick").toBeLessThan(0.02);

    // She comes to rest first.
    rig.run(60);
    const twoThen = two.clone();
    rig.hands[0]!.move(-1, 0);
    rig.run(60);
    rig.hands[0]!.rest();
    expect(flat(one, oneAt), "player one walks on player one's stick").toBeGreaterThan(2);
    expect(flat(two, twoThen), "player two does not move on player one's stick").toBeLessThan(0.02);
  });

  it("a tap in view 1 walks player two only, and the mouse over her half walks nobody", () => {
    const rig = makeRig(2);
    const one = rig.first.player.position;
    const two = rig.second!.player.position;
    rig.run(30);
    const oneAt = one.clone();
    const twoAt = two.clone();

    // Player one's mouse, over player two's half: outside her own view.
    expect(rig.sessions.takesTap({ owner: 0, ndcX: 1.6, ndcY: 0, doubleTap: false, mouse: true }), 'the mouse over the other half is dealt with').toBe(true);
    rig.run(60);
    expect(flat(one, oneAt), 'and walks player one nowhere').toBeLessThan(0.02);
    expect(flat(two, twoAt), 'nor player two').toBeLessThan(0.02);

    expect(rig.sessions.takesTap({ owner: 1, ndcX: 0.5, ndcY: 0.3, doubleTap: false }), "a tap in player two's view is hers").toBe(true);
    expect(rig.second!.tapNavigator.isNavigating, 'and she sets off').toBe(true);
    expect(rig.first.tapNavigator.isNavigating, 'and player one does not').toBe(false);
    rig.run(120);
    expect(flat(two, twoAt), 'player two walked to it').toBeGreaterThan(1.5);
    expect(flat(one, oneAt), 'player one stayed where she was').toBeLessThan(0.02);

    expect(rig.sessions.takesTap({ owner: 0, ndcX: 0.2, ndcY: 0.2, doubleTap: false }), "a tap in player one's own view is left for the game").toBe(false);
  });

  it('the two children are solid to each other', () => {
    const rig = makeRig(2);
    const one = rig.first.player.position;
    const two = rig.second!.player.position;
    rig.run(30);
    const gap = flat(one, two);
    expect(gap, 'control: they start apart').toBeGreaterThan(1);
    if (process.env['LGP_TEST_GHOST']) ghost(rig.second!);
    const twoAt = two.clone();
    // Player two is put down along player one's camera's right: push player
    // one straight at her for three seconds, far longer than the walk to her.
    const towards = rig.first.camera.right;
    rig.hands[0]!.move(1, 0);
    let closest = Infinity;
    for (let i = 0; i < 180; i += 1) {
      rig.run(1);
      closest = Math.min(closest, flat(one, two));
    }
    rig.hands[0]!.rest();
    const past = (one.x - twoAt.x) * towards.x + (one.z - twoAt.z) * towards.z;
    expect(closest, 'control: player one reached her').toBeLessThan(playerRadius * 2 + 0.2);
    expect(closest, 'their bodies never overlap').toBeGreaterThan(playerRadius * 2 - 0.02);
    expect(past, 'player one is stopped by her, and does not come out the other side').toBeLessThan(0);
    expect(flat(two, twoAt), 'and player two stands her ground').toBeLessThan(0.1);
  });

  it('nothing speeds up for a tapped journey while there are two', () => {
    const alone = makeRig(1);
    const shared = makeRig(2);
    for (const rig of [alone, shared]) Object.defineProperty(rig.first.tapNavigator, 'timeScale', { get: () => 4 });
    expect(alone.sessions.journeyTimeScale(), 'one player: the world runs as fast as her journey asks').toBe(4);
    expect(shared.sessions.journeyTimeScale(), 'two players: real time').toBe(1);
  });
});

describe('one player session', () => {
  it('is built as one player always was', () => {
    const rig = makeRig(1);
    const { first, sessions } = rig;
    expect(sessions.shared).toBe(false);
    expect(sessions.all).toHaveLength(1);
    expect(first.frame.players, 'no list of players: the frame is hers').toBeUndefined();
    expect(first.frame.input).toBe(first.input);
    expect(first.frame.playerPosition).toBe(first.player.position);
    expect(first.frame.cameraForward).toBe(first.camera.forward);
    expect(first.profile.store, "player one's store is the game's").toBe(gameStore);
    // The order the game registers them in, and always did.
    expect(first.systems).toEqual([first.wornFlower, first.wornHat, first.wornJetpack, first.wornKeychain, first.parade]);
    expect(first.player.wornHat).toBe(first.wornHat);
    expect(first.player.wornJetpack).toBe(first.wornJetpack);
    expect(first.selection, 'her selection is the game to give').toBeNull();
    // No iris of her own: the whole screen's is hers, and hers reads as down until one is given.
    expect(first.wipe).toBeNull();
    expect(first.wipeUp).toBeNull();
    expect(first.wiping).toBe(false);
    let up = false;
    first.wipeUp = () => up;
    expect(first.wiping).toBe(false);
    up = true;
    expect(first.wiping, "her own half's iris is up").toBe(true);
    first.wipeUp = null;
    // Every tap is the game's to act on.
    expect(sessions.takesTap({ owner: 0, ndcX: 1.6, ndcY: 0, doubleTap: false })).toBe(false);
    // And the others' part of each frame is nobody's.
    const at = first.player.position.clone();
    rig.hands[0]!.move(0, 1);
    rig.run(60);
    expect(flat(first.player.position, at), 'she walks on her own stick').toBeGreaterThan(2);
  });
});
