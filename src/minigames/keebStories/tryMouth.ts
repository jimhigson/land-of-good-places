import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { KEEB_KERB_SIZE } from './sizes';
import type { Cast, StoryStage } from './story';
import { createRoom } from './room';

/** Seconds from shut to wide open to shut again. */
const SECONDS = 6;

/**
 * **Only him, close to, his mouth opening slowly and shutting again**, every
 * other time with his eyes shut, seen a little from each side in turn: what the
 * link `/keeb-dinner?mouth` shows, to look at his mouth by.
 */
export function stageMouth({ him, her }: Cast): StoryStage {
  const room = createRoom();
  room.scene.add(him.root);
  him.setSize(KEEB_KERB_SIZE);
  const camera = new PerspectiveCamera(40, 1, 0.1, 60);
  const middle = new Vector3();
  let aspect = 1;
  return {
    scene: room.scene,
    camera,
    crown: new Vector3(),
    cues: [],
    pose(at, dt) {
      const wide = 0.5 - 0.5 * Math.cos((at / SECONDS) * 2 * Math.PI);
      him.pose({ time: at, dt, stride: 0, mouthOpen: wide < 0.01 ? 0 : wide, blink: Math.floor(at / SECONDS) % 2, expression: 'calm' });
      him.root.updateMatrixWorld(true);
      him.mouth.place();
      const { out, across, up } = him.mouth;
      const away = (Math.max(1, 1 / aspect) * 0.77 * KEEB_KERB_SIZE) / Math.tan(MathUtils.degToRad(camera.fov / 2));
      const round = Math.sin((at / (SECONDS * 4)) * 2 * Math.PI) * 0.8;
      him.root.localToWorld(middle.set(0, him.rig.middle * KEEB_KERB_SIZE, 0));
      camera.position.copy(middle).addScaledVector(out, Math.cos(round) * away).addScaledVector(across, Math.sin(round) * away).addScaledVector(up, away * 0.08);
      camera.lookAt(middle);
      camera.updateMatrixWorld();
    },
    resize(width, height) {
      aspect = width / Math.max(1, height);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    dispose() {
      him.dispose();
      her.dispose?.();
      room.dispose();
    },
  };
}
