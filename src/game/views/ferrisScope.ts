import type { World } from '../../world';
import type { ViewScope } from './viewScope';

/** No space's name: every space's roots read as undrawn under it (`DrawnSpaces.drawOnly`). */
const ABOVE_THE_CLOUDS = 'aboveTheClouds';

/**
 * **A ride on the Space Ferris Wheel is its own child's picture's, and only
 * hers** (Jim, 1 Jan 2027: the other child keeps her park in her half). With
 * one player the ride takes the park's sky into space and puts the whole
 * park away above the clouds; with two that is done for each picture in
 * turn, just before it is drawn:
 *
 * - her car, her wheel and the sky show round her are in her picture and no
 *   other, and the park's own wheel in the picture of a child who is not on
 *   it (`world/ferrisWheel/wheelShare.ts`);
 * - the sky, the haze and the sunlight are as high as she is
 *   (`DayNight.useSpace`);
 * - above the clouds the park and its crowd are not in her picture: masked,
 *   never taken out of the scene, so the park goes on for the other child.
 *
 * Added after the world's own scope (`worldScope.ts`), whose choice of space
 * it then narrows. With nobody on the wheel each call is a comparison.
 */
export function ferrisScope(world: World): ViewScope {
  /** The crowd's own word on whether it is drawn, kept while a picture above the clouds has it away. */
  let crowd: boolean | null = null;
  const crowdBack = (): void => {
    if (crowd === null) return;
    world.npcs.group.visible = crowd;
    crowd = null;
  };
  return {
    enter(index: number): void {
      crowdBack();
      const sky = world.ferrisWheel.enterPicture(index);
      world.dayNight.useSpace(sky?.space ?? 0);
      if (!sky || sky.park) return;
      world.drawnSpaces.drawOnly(ABOVE_THE_CLOUDS);
      crowd = world.npcs.group.visible;
      world.npcs.group.visible = false;
    },
    leave(): void {
      crowdBack();
      world.ferrisWheel.leavePicture();
      world.dayNight.useSpace(null);
    },
  };
}
