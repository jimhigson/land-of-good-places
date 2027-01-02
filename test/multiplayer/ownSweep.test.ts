import { Group, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { IsoCamera } from '../../src/core/IsoCamera';
import { EYE_SWEEP_SECONDS } from '../../src/core/rideGlide';
import { SessionScreen } from '../../src/game/session/SessionScreen';
import { OwnSweep, type Actor } from '../../src/world/players';

/**
 * **One child's own view into a first-person shot and home, in her own half**
 * (`world/players/OwnSweep.ts`): the star show and the penguins' feeding time
 * with two playing. Seen red (2 Jan 2027) cutting straight to the shot in
 * `into`: "expected true to be false" at "the shot has not got her picture yet".
 */
function child(wiping = false): { actor: Actor; screen: SessionScreen; group: Group; camera: IsoCamera } {
  const camera = new IsoCamera();
  camera.resize(640, 720);
  const position = new Vector3(4, 0, 4);
  camera.snapToPlayer(position);
  camera.update({ dt: 1 / 60, elapsed: 0, frame: 0 } as never, position, new Vector3(), undefined, 1.2, 0);
  const screen = new SessionScreen({ wipe: null, wiping });
  const group = new Group();
  return { actor: { index: 1, player: { position, group }, camera, screen } as unknown as Actor, screen, group, camera };
}

function eyeAt(x: number, y: number, z: number): PerspectiveCamera {
  const eye = new PerspectiveCamera(70, 1, 0.05, 900);
  eye.position.set(x, y, z);
  eye.lookAt(x, y + 10, z + 4);
  return eye;
}

describe('her own view, in and home', () => {
  it('goes to the shot, which has her picture from there, and comes home to her own camera', () => {
    const { actor, screen, group, camera } = child();
    const sweep = new OwnSweep(actor);
    const eye = eyeAt(4, 1.2, 4);
    let letGo: (() => void) | null = null;
    sweep.into(eye, () => (letGo = screen.claimCamera({ camera: eye })));
    expect(letGo !== null, 'the shot has not got her picture yet').toBe(false);
    const glide = screen.claim!.camera;
    expect(glide).not.toBe(eye);
    expect(glide.position.distanceTo(camera.camera.position), 'it sets off from her own camera').toBeLessThan(0.01);
    expect(glide.aspect, 'as wide as her half').toBeCloseTo(640 / 720, 5);
    expect(group.visible).toBe(true);
    for (let t = 0; t < EYE_SWEEP_SECONDS + 0.1; t += 1 / 60) sweep.update(1 / 60);
    expect(screen.claim?.camera, 'the shot has it').toBe(eye);
    expect(group.visible, 'she is not drawn round her own eyes').toBe(false);

    sweep.outOf(eye);
    letGo!();
    expect(screen.claim?.camera.position.distanceTo(eye.position), 'home from the eye').toBeLessThan(0.05);
    for (let t = 0; t < EYE_SWEEP_SECONDS + 0.1; t += 1 / 60) sweep.update(1 / 60);
    expect(screen.claim, 'her follow camera has it back').toBeNull();
    expect(group.visible).toBe(true);
  });

  it('behind her own iris it cuts, and a child put somewhere else half-way is drawn and has her picture', () => {
    const hidden = child(true);
    let there = 0;
    new OwnSweep(hidden.actor).into(eyeAt(4, 1.2, 4), () => (there += 1));
    expect(there).toBe(1);
    expect(hidden.screen.claim).toBeNull();

    const { actor, screen, group } = child();
    const sweep = new OwnSweep(actor);
    sweep.into(eyeAt(4, 1.2, 4), () => (there += 1));
    sweep.update(0.3);
    sweep.cut();
    expect(screen.claim).toBeNull();
    expect(group.visible).toBe(true);
    sweep.update(5);
    expect(there, 'and never arrives').toBe(1);
  });
});
