import { PerspectiveCamera, Scene } from 'three';
import type { MiniGame, MiniGameContext } from '../types';

export function createKeebDinner(): MiniGame {
  let context: MiniGameContext | null = null;
  return {
    id: 'keebHouse',
    title: "Keeb-Kerb's House",
    watched: true,
    scene: new Scene(),
    camera: new PerspectiveCamera(),
    init: (given) => { context = given; },
    update: ({ elapsed }) => { if (elapsed > 3) context?.finish({ id: 'keebHouse', outcome: 'finished' }); },
    resize: () => {},
    dispose: () => {},
  };
}
