import { Group, Mesh } from 'three';
import { GLOW, toonMaterial } from '../../art/style/materials';
import type { ModelThing } from '../../ui/thingIcon';
import type { CarKind } from './carPlan';
import { buildCar, rocketFlames } from './spaceCars';

/** What each kind of car is called, for her to choose between. */
export const CAR_NAMES: Readonly<Record<CarKind, string>> = {
  rocket: 'Rocket',
  saucer: 'Flying saucer',
  planet: 'Planet',
  moon: 'Moon',
};

/** A picture of a car, taken of the very model that hangs on the wheel; the rocket is flying. */
export function carPicture(kind: CarKind): ModelThing {
  return {
    kind: 'model',
    id: `ferris:car:${kind}`,
    view: { yaw: 0.45, pitch: 0.05 },
    build: () => {
      const root = new Group();
      const { body, lamps, glass } = buildCar(kind, 24);
      const pane = new Mesh(glass, toonMaterial(0xffffff, { vertexColors: true, transparent: true, side: 2 }));
      pane.renderOrder = 1;
      root.add(
        new Mesh(body, toonMaterial(0xffffff, { vertexColors: true, side: 2, glow: 0 })),
        new Mesh(lamps, toonMaterial(0xffffff, { vertexColors: true, glow: GLOW })),
        pane,
      );
      if (kind === 'rocket') {
        const flames = new Mesh(rocketFlames(), toonMaterial(0xffffff, { vertexColors: true, glow: GLOW }));
        flames.position.y = -0.2;
        flames.scale.y = 1.5;
        root.add(flames);
      }
      return { root };
    },
  };
}
