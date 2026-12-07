import { beforeAll, describe, expect, it } from 'vitest';
import type { Vector3 } from 'three';
import type { FrameContext } from '../../src/core/types';
import type { ParkTrain } from '../../src/world/train/ParkTrain';
import type { Player } from '../../src/entities/Player';
import type { IsoCamera } from '../../src/core/IsoCamera';

/**
 * **Walking into the standing train gets her on** (Jim, 7 Dec 2026: *"I'd say
 * walking onto the stopped train should board it"*).
 *
 * This is the checked-in park (`buildHeadlessPark`), with a real `Player`
 * attached the way `Game` attaches her (`World.attachPlayer`). She is ticked
 * in `Game`'s order: her, then the world. She is walked the game's own way, with
 * the stick held along the ground through the camera's basis, as a thumb
 * holds it.
 *
 * - From the platform, square at the line: she is riding the train.
 * - From the track side, walking up the line into the back of the last
 *   carriage, away from the platform: riding too.
 * - Controls on the instrument, each through the same walk:
 *   - standing still at the platform's stand, she is not on the train;
 *   - walking away from the line, she is not on it;
 *   - with boarding locked, as it is just after she gets off, the carriage
 *     is solid: she is not on the train and ends against it, on the
 *     platform's side;
 *   - boarding open again, standing against it with hands off does nothing,
 *     nor does walking along its side; from there, walking into it gets her
 *     on.
 */

/** How long each walk is held, seconds: from the platform's stand to the carriage is a metre or two. */
const WALK_SECONDS = 3;
/** How long she walks along a carriage's side: a metre or two, well short of the train's end. */
const ALONG_SECONDS = 0.5;
const DT = 1 / 60;

interface Rig {
  readonly train: ParkTrain;
  readonly player: Player;
  /** Plays `seconds` with the stick along world `(dx, dz)` (0, 0 is hands off): her, then the world, each frame. */
  readonly play: (seconds: number, dx: number, dz: number) => void;
  /** The platform's stand at the first station, the line's middle square off it, and the way from the stand to the line. */
  readonly stand: { readonly x: number; readonly z: number; readonly toLineX: number; readonly toLineZ: number; readonly lineX: number; readonly lineZ: number };
  /** The train standing at the first station, boarding open, held there; she is put at the platform's stand, off any ride. */
  readonly reset: () => void;
  /** How far her body reaches into the nearest carriage piece, metres: 0 touching, negative clear of it by that much. */
  readonly against: () => number;
}

/** Is she riding the train? */
function onTheTrain(player: Player): boolean {
  return player.riding && player.rideHolder?.holding === 'the train';
}

/** The checked-in park, built once for the file, with her attached as `Game` attaches her. */
async function buildRig(): Promise<Rig> {
  // As `test/procgen/parkFacts.ts` builds a park: hydrated from its checked-in
  // file, through variables so the test project's typecheck does not follow
  // them into Node-only code (`test/node-env.d.ts`).
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  await import('../../procgen/install.ts');
  const PARK_HARNESS = '../../scripts/park-harness.mts';
  const { buildHeadlessPark, quietly } = (await import(/* @vite-ignore */ PARK_HARNESS)) as {
    buildHeadlessPark: () => { world: { train: ParkTrain; attachPlayer(player: Player): void; update(context: FrameContext): void; collision: unknown }; camera: IsoCamera };
    quietly: <T>(body: () => T) => T;
  };
  const { Vector3: Vector3Class } = await import('three');
  const { Player: PlayerClass } = await import('../../src/entities/Player');

  const { world, camera } = buildHeadlessPark();
  const train = world.train;
  const station = train.stations[0];
  if (!station) throw new Error('the park has no station');
  const player = quietly(() => new PlayerClass(world.collision as never, camera, new Vector3Class(station.standX, station.surfaceY, station.standZ)));
  quietly(() => world.attachPlayer(player));
  // Off the cat bus she arrives on, as `check:solids` lets her off it.
  if (player.riding) player.letGo();

  const along = train.route.distanceNear(station.standX, station.standZ);
  const line: Vector3 = train.route.pointAt(along, new Vector3Class());
  const toLine = Math.hypot(line.x - station.standX, line.z - station.standZ);
  const stand = {
    x: station.standX,
    z: station.standZ,
    toLineX: (line.x - station.standX) / toLine,
    toLineZ: (line.z - station.standZ) / toLine,
    lineX: line.x,
    lineZ: line.z,
  };

  const still = {
    moveX: 0,
    moveY: 0,
    moveAmount: 0,
    manualMoveActive: false,
    isDown: () => false,
    justPressed: () => false,
    setMouseCaptureActive: (): void => {},
    setNavigationMove: (): void => {},
    setNavigationSprint: (): void => {},
  };
  const clock = { dt: DT, elapsed: 0, frame: 0, input: still, playerPosition: player.position, cameraForward: camera.forward };
  const play = (seconds: number, dx: number, dz: number): void => {
    const length = Math.hypot(dx, dz);
    const r = camera.right;
    const f = camera.forward;
    clock.input =
      length === 0
        ? still
        : { ...still, moveX: (dx * r.x + dz * r.z) / length, moveY: (dx * f.x + dz * f.z) / length, moveAmount: 1, manualMoveActive: true };
    for (let t = 0; t < seconds - 1e-9; t += DT) {
      clock.elapsed += DT;
      clock.frame += 1;
      player.update(clock as unknown as FrameContext);
      world.update(clock as unknown as FrameContext);
    }
  };
  const reset = (): void => {
    if (onTheTrain(player)) train.requestAlight();
    train.holdForHer(stand.x, stand.z);
    player.teleportTo(stand.x, station.surfaceY, stand.z);
    // A moment to settle on the platform before anything is asked.
    play(0.3, 0, 0);
  };
  const { PLAYER_RADIUS } = await import('../../src/core/constants');
  const carriages: { depthAt(x: number, z: number): number }[] = [];
  (world.collision as { forEachSolid(visit: (solid: { kind: string; depthAt(x: number, z: number): number }) => void): void }).forEachSolid((solid) => {
    if (solid.kind === 'train carriage') carriages.push(solid);
  });
  const against = (): number => Math.max(...carriages.map((piece) => piece.depthAt(player.position.x, player.position.z) + PLAYER_RADIUS));
  reset();
  return { train, player, play, stand, reset, against };
}

describe('walking into the standing train (Jim, 7 Dec 2026)', () => {
  let rig: Rig;
  beforeAll(async () => {
    rig = await buildRig();
  });

  it('standing still at the stand, or walking away from the line, does not get her on', () => {
    const { player, play, stand, reset } = rig;
    reset();
    play(WALK_SECONDS, 0, 0);
    expect(onTheTrain(player), 'standing still on the platform').toBe(false);
    play(WALK_SECONDS, -stand.toLineX, -stand.toLineZ);
    expect(onTheTrain(player), 'walking away from the line').toBe(false);
  });

  it('from the platform, square at the line, gets her on', () => {
    const { player, play, stand, reset } = rig;
    reset();
    expect(onTheTrain(player), 'control: she starts on the platform, not on the train').toBe(false);
    play(WALK_SECONDS, stand.toLineX, stand.toLineZ);
    expect(onTheTrain(player), `walked from the stand at (${stand.x.toFixed(2)}, ${stand.z.toFixed(2)}) at the line, she ended at (${player.position.x.toFixed(2)}, ${player.position.z.toFixed(2)}) not on the train`).toBe(true);
  });

  it('from the track side, walking up the line into the back of the last carriage, gets her on', async () => {
    const { train, player, play, reset } = rig;
    reset();
    const { Vector3: Vector3Class } = await import('three');
    const { CAR_GAP, CARRIAGE_LENGTH, LOCO_LENGTH } = await import('../../src/world/train/trainModel');
    // The back of the last carriage, along the line from the engine's nose.
    const back = train.noseDistance() - (LOCO_LENGTH + 3 * (CAR_GAP + CARRIAGE_LENGTH));
    const from = train.route.pointAt(train.route.wrap(back - 1.5), new Vector3Class());
    const ahead = train.route.tangentAt(train.route.wrap(back - 1.5), new Vector3Class());
    player.teleport(from.x, from.z);
    play(0.3, 0, 0);
    expect(train.stations[0]?.covers(player.position.x, player.position.z), 'control: she is on the line, not on the platform').toBe(false);
    expect(onTheTrain(player), 'control: put on the line, she is not on the train').toBe(false);
    play(WALK_SECONDS, ahead.x, ahead.z);
    expect(onTheTrain(player), `walked up the line from (${from.x.toFixed(2)}, ${from.z.toFixed(2)}), she ended at (${player.position.x.toFixed(2)}, ${player.position.z.toFixed(2)}) not on the train`).toBe(true);
  });

  it('with boarding locked, just after she got off, the carriage is solid; unlocked, standing against it or walking along it does nothing, and walking into it gets her on', async () => {
    const { Vector3: Vector3Class } = await import('three');
    const { train, player, play, stand, reset, against } = rig;
    reset();
    train.requestBoard();
    expect(onTheTrain(player), 'control: the chip gets her on at the stand').toBe(true);
    train.requestAlight();
    expect(onTheTrain(player), 'control: and off again').toBe(false);
    play(WALK_SECONDS, stand.toLineX, stand.toLineZ);
    expect(onTheTrain(player), 'walked in with boarding locked, she got on').toBe(false);
    // Still on the platform's side of the line: the carriage stopped her.
    const side = (player.position.x - stand.lineX) * stand.toLineX + (player.position.z - stand.lineZ) * stand.toLineZ;
    expect(side, `she ended ${side.toFixed(2)} m past the line's middle, towards the far side`).toBeLessThan(0);
    const gap = against();
    expect(gap, `control: the walk left her against the carriage (her body ${(-gap).toFixed(3)} m clear of it)`).toBeGreaterThanOrEqual(-0.03);

    // Boarding open again, as when the train pulls in: standing against it is not walking into it.
    train.holdForHer(stand.x, stand.z);
    play(1, 0, 0);
    expect(against(), 'control: she is still against the carriage').toBeGreaterThanOrEqual(-0.03);
    expect(onTheTrain(player), 'standing against the carriage, hands off, she got on').toBe(false);
    // Walking along its side, against it, is not walking into it either.
    const tangent = train.route.tangentAt(train.route.distanceNear(player.position.x, player.position.z), new Vector3Class());
    play(ALONG_SECONDS, tangent.x, tangent.z);
    expect(against(), 'control: walking along it, she stayed against the carriage').toBeGreaterThanOrEqual(-0.03);
    expect(onTheTrain(player), 'walking along the carriage, against its side, she got on').toBe(false);
    play(WALK_SECONDS, stand.toLineX, stand.toLineZ);
    expect(onTheTrain(player), 'from against it, walking into it, she is not on the train').toBe(true);
  });
});
