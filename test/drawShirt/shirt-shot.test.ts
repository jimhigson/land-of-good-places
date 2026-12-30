import { Group, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_DISTANCE } from '../../src/core/constants.ts';
import { IsoCamera } from '../../src/core/IsoCamera.ts';
import type { Player } from '../../src/entities/Player.ts';
import { SHIRT_HOLD, ShirtShot } from '../../src/world/shirtShot.ts';

const DT = 1 / 60;

/** Her, standing in the mall, with the camera at a zoom she chose. */
function scene(still = false) {
  const camera = new IsoCamera();
  camera.resize(390, 844);
  camera.snapZoomTarget(1.3);
  const root = new Group();
  const torso = new Group();
  torso.name = 'torso';
  torso.position.y = 0.6;
  root.add(torso);
  const player = { position: new Vector3(2000, 0, 0), riding: false, model: { root }, faceTheCamera() {} } as unknown as Player;
  root.position.copy(player.position);
  const kept: boolean[] = [];
  const ended: boolean[] = [];
  const shot = new ShirtShot({ camera, player, keepOff: (floor) => void kept.push(floor !== null), still: () => still });
  camera.snapToPlayer(player.position);
  const usual = camera.camera.position.clone();
  const usualZoom = camera.targetZoom;
  shot.begin((seen) => void ended.push(seen));
  const away = (): number => camera.camera.position.distanceTo(player.position);
  const play = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) shot.apply(DT, false);
  };
  return { camera, shot, kept, ended, away, play, usual, usualZoom };
}

describe('her new T-shirt, close up', () => {
  it('opens close, holds, and goes smoothly back to where the camera was', () => {
    const { camera, shot, kept, ended, away, play, usual, usualZoom } = scene();
    shot.apply(DT, false);
    expect(away()).toBeLessThan(2.5);
    play(SHIRT_HOLD - 0.1);
    expect(shot.close).toBe(true);
    expect(away()).toBeLessThan(2.5);
    let longest = 0;
    for (let t = 0; shot.active && t < 3; t += DT) {
      const before = away();
      shot.apply(DT, false);
      longest = Math.max(longest, Math.abs(away() - before));
    }
    expect(longest).toBeLessThan(CAMERA_DISTANCE / 20);
    expect(ended).toEqual([true]);
    expect(kept.at(-1)).toBe(false);
    expect(camera.camera.position.distanceTo(usual)).toBeLessThan(0.01);
    expect(camera.targetZoom).toBeCloseTo(usualZoom, 6);
  });

  it('any press goes straight back', () => {
    for (const after of [0.5, SHIRT_HOLD + 0.4]) {
      const { camera, shot, ended, play, usual, usualZoom } = scene();
      play(after);
      expect(shot.apply(DT, true)).toBeNull();
      expect(ended).toEqual([false]);
      expect(camera.camera.position.distanceTo(usual)).toBeLessThan(0.01);
      expect(camera.targetZoom).toBeCloseTo(usualZoom, 6);
    }
  });

  it('is cut back from, with less motion asked for', () => {
    const { camera, shot, away, usual } = scene(true);
    for (let t = 0; shot.active && t < 5; t += DT) {
      shot.apply(DT, false);
      if (shot.active) expect(away()).toBeLessThan(2.5);
    }
    expect(camera.camera.position.distanceTo(usual)).toBeLessThan(0.01);
  });
});
