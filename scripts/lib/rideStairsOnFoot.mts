/**
 * **She walks a big ride's stairs**, for `check:fast-coaster` and `check:log-flume` (Jim, 31 Dec
 * 2026: *"too narrow, can't pass an NPC on them, and also they're possible to
 * fall off"*): the real `Player` on the built park. Past one of the crowd, up
 * and down both staircases; and pushed every way from every part of them.
 */
import { Object3D, Vector3 } from 'three';
import { RealPlayer } from '../realPlayer.mts';
import { quietly, type HeadlessPark } from '../park-harness.mts';
import { NPC_RADIUS, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { gameStore } from '../../src/state/store.ts';
import type { RidePlace } from '../../src/world/thrillRide/frame.ts';
import type { StationSpots } from '../../src/world/thrillRide/station.ts';
import type { ThrillRide } from '../../src/world/thrillRide/ThrillRide.ts';

const DT = 1 / 60;
/** How much further out than the crowd she turns at the stairs' head, metres: past somebody stood right at it. */
const ROUND_THE_HEAD = 0.6;

export function rideStairsOnFoot(world: HeadlessPark['world'], ride: ThrillRide, place: RidePlace, say: (ok: boolean, what: string) => void): void {
  const { physics } = world;
  const { station } = (ride as unknown as { options: { station: StationSpots } }).options;
  const w = new Vector3();
  const d = new Vector3();
  const [, footUp, headUp, onUp] = station.wayUp;
  /** The stairs across, as somebody walking them finds them: how far out from the crowd's lane the floor goes on. */
  const laneZ = footUp!.z;
  const middle = (footUp!.x + headUp!.x) / 2;
  let [near, far] = [laneZ, laneZ];
  while (station.floor(middle, near - 0.01) > 0.5) near -= 0.01;
  while (station.floor(middle, far + 0.01) > 0.5) far += 0.01;
  const stairFoot = (() => {
    let x = middle;
    while (station.floor(x + 0.01, laneZ) > station.foot.y + 0.1) x += 0.01;
    return -x;
  })();
  const at = (x: number, z: number, over = 0): Vector3 => place.world({ x, y: station.floor(x, z) + over, z }, w);

  for (const wheelchair of [false, true]) {
    gameStore.setWheelchair(wheelchair);
    const her = quietly(() => new RealPlayer(physics, 0, 0));
    const who = wheelchair ? 'in her wheelchair' : 'on foot';
    const here = (): Vector3 => place.design(her.position, d);
    const toward = (x: number, z: number): boolean => {
      const h = here();
      const [dx, dz] = [x - h.x, z - h.z];
      if (Math.hypot(dx, dz) < 0.25) return true;
      place.world({ x, y: h.y, z }, w);
      her.step(DT, w.x - her.position.x, w.z - her.position.z, false);
      return false;
    };

    // ---- past one of the crowd, on each staircase, both ways
    const other = new Object3D();
    const body = physics.movingCapsule(other, NPC_RADIUS, KID_HEIGHT, 'somebody on the stairs');
    const stand = (): void => {
      other.updateMatrixWorld(true);
      physics.notePlaced();
      for (let k = 0; k < 3; k += 1) physics.step(DT);
    };
    const stuck: string[] = [];
    let passed = 0;
    const lane = far - PLAYER_RADIUS - 0.12;
    for (const side of [-1, 1]) {
      const up = [[0, far + 1], [0, lane], [side * Math.abs(headUp!.x), lane], [side * (Math.abs(onUp!.x) + ROUND_THE_HEAD), lane], [side * (Math.abs(onUp!.x) + ROUND_THE_HEAD), onUp!.z]] as const;
      for (const [how, way] of [['up', up], ['down', [...up].reverse()]] as const) {
        for (const share of [0.1, 0.5, 0.9]) {
          const x = side * (Math.abs(footUp!.x) + (Math.abs(headUp!.x) - Math.abs(footUp!.x)) * share);
          at(x, laneZ);
          other.position.copy(w);
          stand();
          const [sx, sz] = way[0]!;
          at(sx, sz, 0.03);
          her.teleportTo(w.x, w.y, w.z);
          let leg = 1;
          for (let k = 0; k < 60 * 14 && leg < way.length; k += 1) if (toward(...way[leg]!)) leg += 1;
          if (leg === way.length) passed += 1;
          else stuck.push(`${how} the ${side < 0 ? 'way in' : 'way out'} past somebody ${(share * 100).toFixed(0)}% along: she stopped at (${here().x.toFixed(1)}, ${here().z.toFixed(1)})`);
        }
      }
    }
    physics.setMoverEnabled(body, false);
    say(stuck.length === 0 && passed === 12, `the stairs, ${who}: ${far > near ? (far - near).toFixed(2) : '?'} m wide, and she passed somebody on them ${passed} times of 12${stuck.length > 0 ? `; ${stuck.slice(0, 4).join('; ')}` : ''}`);

    // ---- pushed every way from every part of both, walking and running: never off the side (a jump over the rail is hers to make, as over every rail in the park)
    const off: string[] = [];
    let pushes = 0;
    for (const side of [-1, 1]) {
      for (let x = stairFoot + 0.7; x < Math.abs(headUp!.x) + 0.6; x += Math.min(1.1, (Math.abs(headUp!.x) - stairFoot) / 5)) {
        for (const z of [near + PLAYER_RADIUS + 0.1, (near + far) / 2, far - PLAYER_RADIUS - 0.1]) {
          for (let turn = 0; turn < 16; turn += 1) {
            const sprint = turn % 2 === 1;
            {
              const a = (turn * Math.PI) / 8;
              at(side * x, z, 0.03);
              her.teleportTo(w.x, w.y, w.z);
              const start = her.position.clone();
              place.world({ x: side * x + Math.cos(a), y: station.floor(side * x, z), z: z + Math.sin(a) }, w);
              const [dx, dz] = [w.x - start.x, w.z - start.z];
              pushes += 1;
              let h = here();
              let beyond = false;
              // Off by the foot, where the stairs are open, is a way off; so is on up to the platform.
              for (let k = 0; k < 75 && !beyond && Math.abs(h.x) > stairFoot && !(h.z < near && h.y > station.deckY - 0.5); k += 1) {
                her.step(DT, dx, dz, sprint);
                h = here();
                beyond = Math.abs(h.x) > stairFoot && (h.z > far || (h.z < near && h.y < station.deckY - 0.5));
              }
              if (beyond) off.push(`from (${(side * x).toFixed(1)}, ${z.toFixed(1)}) to (${h.x.toFixed(1)}, ${h.y.toFixed(1)}, ${h.z.toFixed(1)})${sprint ? ', running' : ''}`);
            }
          }
        }
      }
    }
    say(off.length === 0 && pushes > 400, `pushed ${pushes} ways from every part of both stairs, ${who}: off the side ${off.length} times${off.length > 0 ? ` (${off.slice(0, 4).join('; ')})` : ''}`);
    at(0, far + 4, 0.03);
    her.teleportTo(w.x, w.y, w.z);
  }
  gameStore.setWheelchair(false);
}
