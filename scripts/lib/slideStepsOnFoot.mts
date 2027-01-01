/**
 * **She walks the big slide's steps**, for `check:slide-steps`: the real
 * `Player` in the roof garden, as `rideStairsOnFoot.mts` has her on the rides'.
 * Past somebody, up and down; and pushed every way from every part of them.
 */
import { Object3D, Vector3 } from 'three';
import { RealPlayer } from '../realPlayer.mts';
import { quietly, type HeadlessPark } from '../park-harness.mts';
import { NPC_RADIUS, PLAYER_RADIUS, TWO_ABREAST } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { gameStore } from '../../src/state/store.ts';
import { CASTLE_ROOF, floorX, floorZ } from '../../src/world/building/floors.ts';
import { BUILDING_BASE_Y } from '../../src/world/building/layout.ts';
import { ROOF_SLIDE_STEPS, stepsFootBehind, stepsForward, stepsPoint } from '../../src/world/slide/steps.ts';
import { STEPS_HALF_WIDTH, STEPS_PLATFORM_LENGTH } from '../../src/world/slide/stepsSize.ts';

const DT = 1 / 60;

export function slideStepsOnFoot(world: HeadlessPark['world'], say: (ok: boolean, what: string) => void): void {
  const { physics } = world;
  const place = ROOF_SLIDE_STEPS;
  const foot = stepsFootBehind(place);
  const forward = stepsForward(place);
  const heightAt = (behind: number): number => (behind > foot ? 0 : place.rise - Math.max(0, behind - STEPS_PLATFORM_LENGTH));
  const at = (across: number, behind: number, over = 0): Vector3 => {
    const p = stepsPoint(place, across, behind);
    return new Vector3(floorX(CASTLE_ROOF, p.x), BUILDING_BASE_Y + heightAt(behind) + over, floorZ(CASTLE_ROOF, p.z));
  };
  const origin = at(0, 0);
  for (const wheelchair of [false, true]) {
    gameStore.setWheelchair(wheelchair);
    const who = wheelchair ? 'in her wheelchair' : 'on foot';
    const her = quietly(() => new RealPlayer(physics, 0, 0));
    /** Where she is: across the steps, behind the platform's front, and how high over the roof. */
    const here = (): { across: number; behind: number; up: number } => {
      const [dx, dz] = [her.position.x - origin.x, her.position.z - origin.z];
      return { across: dx * forward.z - dz * forward.x, behind: -(dx * forward.x + dz * forward.z), up: her.position.y - BUILDING_BASE_Y };
    };
    const put = (across: number, behind: number): void => {
      const p = at(across, behind, 0.05);
      her.teleportTo(p.x, p.y, p.z);
    };

    const other = new Object3D();
    const body = physics.movingCapsule(other, NPC_RADIUS, KID_HEIGHT, 'somebody on the steps');
    const lane = TWO_ABREAST / 2 - PLAYER_RADIUS - 0.03;
    const stuck: string[] = [];
    let passed = 0;
    for (const share of [0.1, 0.5, 0.9]) {
      const stood = foot - (foot - STEPS_PLATFORM_LENGTH) * share;
      other.position.copy(at(lane, stood));
      other.updateMatrixWorld(true);
      physics.notePlaced();
      for (let k = 0; k < 3; k += 1) physics.step(DT);
      for (const [how, from, to] of [['up', foot + 1, STEPS_PLATFORM_LENGTH / 2], ['down', STEPS_PLATFORM_LENGTH / 2, foot + 1]] as const) {
        put(-lane, from);
        const there = at(-lane, to);
        let h = here();
        for (let k = 0; k < 60 * 14 && Math.abs(h.behind - to) > 0.3; k += 1) {
          her.step(DT, there.x - her.position.x, there.z - her.position.z, false);
          h = here();
        }
        if (Math.abs(h.behind - to) <= 0.3 && Math.abs(h.up - heightAt(to)) < 0.4) passed += 1;
        else stuck.push(`${how} past somebody ${(share * 100).toFixed(0)}% along: she stopped ${h.behind.toFixed(1)} m behind the front, ${h.up.toFixed(1)} m up`);
      }
    }
    physics.setMoverEnabled(body, false);
    say(passed === 6, `the slide's steps, ${who}: ${TWO_ABREAST.toFixed(2)} m between the rails, and she passed somebody on them ${passed} times of 6${stuck.length > 0 ? `: ${stuck.join('; ')}` : ''}`);

    const off: string[] = [];
    let pushes = 0;
    for (let behind = 0.75; behind < foot - 0.5; behind += (foot - 1.25) / 7) {
      for (const across of [-lane, 0, lane]) {
        for (let turn = 0; turn < 16; turn += 1) {
          // Straight on down the chute is the way she goes.
          if (behind < STEPS_PLATFORM_LENGTH && [3, 4, 5].includes(turn)) continue;
          const sprint = turn % 2 === 1;
          const a = (turn * Math.PI) / 8;
          put(across, behind);
          const dx = Math.cos(a) * forward.z + Math.sin(a) * forward.x;
          const dz = -Math.cos(a) * forward.x + Math.sin(a) * forward.z;
          pushes += 1;
          let h = here();
          for (let k = 0; k < 75 && h.behind > 0 && h.behind < foot; k += 1) {
            her.step(DT, dx, dz, sprint);
            h = here();
            if (Math.abs(h.across) > STEPS_HALF_WIDTH && h.behind < foot) {
              off.push(`from ${across.toFixed(1)} across, ${behind.toFixed(1)} behind to ${h.across.toFixed(1)}, ${h.behind.toFixed(1)}${sprint ? ', running' : ''}`);
              break;
            }
          }
        }
      }
    }
    say(off.length === 0 && pushes > 250, `pushed ${pushes} ways from every part of the slide's steps, ${who}: off the side ${off.length} times${off.length > 0 ? ` (${off.slice(0, 4).join('; ')})` : ''}`);
  }
  gameStore.setWheelchair(false);
}
