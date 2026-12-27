import { Mesh, Vector3, type BufferAttribute, type Scene } from 'three';
import type { World } from '../../src/world/World.ts';

/**
 * **The fountain's axolotl, swum for minutes in one built park** (#1070), and
 * every drawn point of it measured against the stone of that park's fountain:
 * `invariants.ts`'s `theAxolotlStaysInTheWater` holds the figures below.
 *
 * She is taken through everything that changes what it does: nowhere near,
 * stood at the rim on each side, in the water with it, and asking it to
 * join her from far enough round that it must hurry.
 */
export interface AxolotlSwimFacts {
  readonly frames: number;
  /** How far round the pool it has been, in 30 degree slices of 12. */
  readonly slices: number;
  readonly peeps: number;
  readonly hurries: number;
  /** Furthest any drawn point got from the fountain's middle, metres, and the nearest it came. */
  readonly furthest: number;
  readonly nearest: number;
  /** What those may be: the inner side of the rim, and the bowl with its jets (`Fountain.ts`). */
  readonly openWater: number;
  readonly bowl: number;
  /** Its lowest point over the basin's floor, and the lowest its back ever is over the water: out of sight below 0. */
  readonly overFloor: number;
  readonly overWater: number;
  /** Drawn points found inside a solid of the park, with where. */
  readonly inStone: readonly string[];
  readonly probes: number;
  /** Points walked out through the basin's wall asked the same way: the probe can see the stone. */
  readonly control: boolean;
}

export async function swimTheAxolotl(world: World): Promise<AxolotlSwimFacts> {
  // Imported here, after this seed's park is built (`parkFacts.ts`'s rule).
  await import('../../scripts/lib/keebKerbPetBody.mts');
  const { FountainAxolotl } = await import('../../src/world/fountainAxolotl.ts');
  const { ASK_PAST_PEOPLE } = await import('../../src/physics/Physics.ts');
  const { BASIN_FLOOR_TOP, BOWL_RADIUS, FOUNTAIN_RIM_RADIUS, OPEN_WATER_RADIUS, WATER_HEIGHT } = await import('../../src/world/Fountain.ts');
  const { fountain, physics } = world;
  physics.flush();

  const her = new Vector3();
  const stand = (bearing: number, out: number): Vector3 =>
    her.set(Math.sin(bearing) * out, 0, Math.cos(bearing) * out).applyQuaternion(fountain.group.quaternion).add(fountain.centre);
  /** What solid a point is on the skin of or inside, if any. A child paddling is not one: they come and go. */
  const touches = (x: number, y: number, z: number): string | null => {
    let hit: string | null = null;
    physics.world.intersectionsWithShape(
      { x, y, z },
      { x: 0, y: 0, z: 0, w: 1 },
      new physics.R.Ball(0.005),
      (collider) => {
        const what = physics.infoOf(collider)?.what ?? 'something unnamed';
        // The train waits at the world's middle until its first frame, which this park never has.
        if (what.startsWith('train ')) return true;
        hit = what;
        return false;
      },
      physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
      ASK_PAST_PEOPLE,
    );
    return hit;
  };
  const at = new Vector3();
  // The basin is solid as drawn, a skin: walk a point out through its wall and it must be met.
  let control = false;
  for (let out = OPEN_WATER_RADIUS - 0.3; out < FOUNTAIN_RIM_RADIUS + 0.4; out += 0.01) {
    stand(1, out);
    if (touches(her.x, her.y + 0.6, her.z)) control = true;
  }

  const swimmer = new FountainAxolotl(fountain, stand(0, 50));
  world.fountainAxolotl.root.add(swimmer.root);
  const drawn: Mesh[] = [];
  swimmer.root.traverse((node) => {
    if (node instanceof Mesh && node.visible) drawn.push(node);
  });

  const been = new Set<number>();
  const inStone: string[] = [];
  let [frames, peeps, hurries, probes] = [0, 0, 0, 0];
  let [furthest, nearest, overFloor, overWater] = [0, Infinity, Infinity, Infinity];
  let was: string = swimmer.state;
  const dt = 1 / 30;
  /** Every how many frames it is measured, and every how many points one is asked of the solids. */
  const LOOK_EVERY = 5;
  const PROBE_EVERY = 97;

  const measure = (): void => {
    world.fountainAxolotl.root.updateMatrixWorld(true);
    let top = -Infinity;
    for (const mesh of drawn) {
      const points = mesh.geometry.getAttribute('position') as BufferAttribute;
      for (let i = frames % 7; i < points.count; i += 7) {
        // Into the world, and into the fountain's own frame, where its stone is round.
        at.fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld);
        if (i % PROBE_EVERY === 0) {
          probes += 1;
          const met = touches(at.x, at.y, at.z);
          if (met && inStone.length < 5) inStone.push(`${met}: ${swimmer.state} at ${at.toArray().map((v) => v.toFixed(2)).join(', ')}`);
        }
        fountain.group.worldToLocal(at);
        const out = Math.hypot(at.x, at.z);
        furthest = Math.max(furthest, out);
        nearest = Math.min(nearest, out);
        overFloor = Math.min(overFloor, at.y - BASIN_FLOOR_TOP);
        top = Math.max(top, at.y);
      }
    }
    overWater = Math.min(overWater, top - WATER_HEIGHT);
  };
  const live = (seconds: number, where: (t: number) => Vector3): void => {
    for (let t = 0; t < seconds; t += dt) {
      frames += 1;
      swimmer.update(dt, frames * dt, where(t));
      if (swimmer.state !== was) {
        was = swimmer.state;
        if (was === 'peep') peeps += 1;
      }
      if (frames % LOOK_EVERY === 0) measure();
      swimmer.worldOf(at).sub(fountain.centre);
      been.add(Math.floor(((Math.atan2(at.x, at.z) + Math.PI) / (2 * Math.PI)) * 12) % 12);
    }
  };
  fountain.group.updateMatrixWorld(true);
  live(60, () => stand(0, 50));
  for (const bearing of [0.4, 2.2, 3.9, 5.5]) live(20, () => stand(bearing, FOUNTAIN_RIM_RADIUS + 1.6));
  live(20, (t) => stand(t * 0.35, OPEN_WATER_RADIUS - 1.2));
  for (const bearing of [0, 1.6, 3.1, 4.7]) {
    stand(bearing, FOUNTAIN_RIM_RADIUS + 1.6);
    live(0.1, () => her);
    swimmer.ask();
    hurries += 1;
    live(2.4, () => stand(bearing, FOUNTAIN_RIM_RADIUS + 1.6));
    live(3, () => stand(bearing + Math.PI, FOUNTAIN_RIM_RADIUS + 1.6));
  }
  swimmer.dispose();
  return { frames, slices: been.size, peeps, hurries, furthest, nearest, openWater: OPEN_WATER_RADIUS, bowl: BOWL_RADIUS, overFloor, overWater, inStone, probes, control };
}

/**
 * **Asking it, from all the way round the rim, in this built park** (#1085):
 * how much of the two of them the scene's own camera would see, on a computer
 * and on an upright phone. The people of the park are not asked: they move.
 */
export interface AxolotlAskFacts {
  readonly asked: number;
  readonly triangles: number;
  /** The places something is in front of one of them, with how much is seen. */
  readonly covered: readonly string[];
  /** Whether a view straight through the fountain's own bowl is called covered: the test can see stone. */
  readonly control: boolean;
}

export async function askTheAxolotl(world: World, scene: Scene): Promise<AxolotlAskFacts> {
  const { solve } = await import('../../src/world/petInvite/shot.ts');
  const { gather, crossed } = await import('../../src/world/surroundings.ts');
  const { IsoCamera } = await import('../../src/core/IsoCamera.ts');
  const { FOUNTAIN_RIM_RADIUS, WATER_HEIGHT } = await import('../../src/world/Fountain.ts');
  const { FountainAxolotl } = await import('../../src/world/fountainAxolotl.ts');
  const { CAMERA_YAW_DEGREES, PLAYER_RADIUS } = await import('../../src/core/constants.ts');
  const { KID_HEIGHT } = await import('../../src/art/models/kidHeight.ts');
  const { fountain, physics } = world;
  const drain = <T>(work: Generator<void, T>): T => {
    for (;;) {
      const step = work.next();
      if (step.done) return step.value;
    }
  };
  scene.updateMatrixWorld(true);
  const place = (bearing: number, out: number, up: number): Vector3 => new Vector3(Math.sin(bearing) * out, up, Math.cos(bearing) * out).applyQuaternion(fountain.group.quaternion).add(fountain.centre);
  const around = drain(gather(scene, fountain.centre, [world.npcs.group, world.fountainAxolotl.root], 14));
  const covered: string[] = [];
  let asked = 0;
  for (const [shape, width, height] of [['computer', 1280, 800], ['phone', 390, 844]] as const) {
    const camera = new IsoCamera();
    camera.resize(width, height);
    for (let i = 0; i < 12; i += 1) {
      const bearing = (i * Math.PI) / 6;
      const swimmer = new FountainAxolotl(fountain, place(bearing, FOUNTAIN_RIM_RADIUS + 2, 0));
      const { home, sunk, handle } = swimmer.ask();
      const shot = drain(
        solve(
          camera,
          around,
          [],
          { at: home!.stand.clone(), height: KID_HEIGHT, radius: PLAYER_RADIUS, wide: 1.12, sunk: 0 },
          { at: home!.at.clone(), height: handle.height, radius: 0.6, wide: 0.6, sunk: sunk ?? 0 },
          CAMERA_YAW_DEGREES,
          (eye) => physics.standsClear({ radius: 0.2, height: 0.4 }, eye.x, eye.y - 0.2, eye.z), // flat-ok: a lens-sized ball round a point
        ),
      );
      asked += 1;
      if (shot.seen < 1 || !(shot.zoom > 0)) covered.push(`${shape}, ${i * 30} degrees round: ${(shot.seen * 100).toFixed(0)}% seen, zoom ${shot.zoom.toFixed(2)}`);
      swimmer.dispose();
    }
  }
  const control = crossed(around, place(0, 6, WATER_HEIGHT + 0.4), place(Math.PI, 6, WATER_HEIGHT + 0.4));
  return { asked, triangles: around.count, covered, control };
}
