import type { Camera } from 'three';
import type { ViewWarmup } from '../../core/viewWarmup';
import { foods } from '../../entities/food';
import { spaceStem } from '../../world/occupied';
import type { RenderHost } from './RenderHost';

/**
 * Metres round her that a cover's warm-up compiles whether or not this
 * frame's camera sees them (`core/viewWarmup.ts`'s `drawnBy`). Every room is
 * its own plate, hundreds of metres from the next, and none is wider than
 * this from wherever she can stand in it, so it is the room she is in.
 */
const WARM_NEAR_RADIUS = 70;

/**
 * Every pass `ParkRender.draw` renders the park in, handed to a warm-up: the
 * park through `camera`, and the ferris car's second pass on its own layer —
 * whose lights are not the same set, so neither are its programs.
 *
 * `picture`: with more than one picture on the screen, which this is: the
 * room warmed is the one *its* child is in. Not given with one.
 */
export function warmPasses(host: RenderHost, warmup: ViewWarmup, camera: Camera, picture = -1): void {
  const { world } = host;
  const { scene } = host.engine;
  // The room she is in, whole, and not just the part this frame's camera
  // sees: she walks on, the camera follows, and the rest of it is a second
  // away — see `drawnBy`.
  const reach = {
    centre: picture < 0 ? host.player.position : host.positionOf(picture),
    radius: WARM_NEAR_RADIUS,
    // What goes wherever she goes, whole: drawn here soon whatever it is
    // doing now (`drawnBy`).
    travelling: host.travelling(),
  };
  warmup.add(scene, camera, reach);
  // What she may eat here, before it is in her hand.
  const food = foods()?.sample;
  if (food) warmup.addRoots([food], scene, camera);
  // Her dissolve for the claw machine's close-up (#825): a dithered clone of
  // every material of hers and her pets', other programs, which would
  // otherwise link on the frame the fade began (`art/style/modelFade.ts`).
  const herFade = world.arcade.herFadeVariant() ?? world.reptileHouse.herFadeVariant();
  if (herFade) herFade.during(() => warmup.addRoots(herFade.roots, scene, camera));
  // And her dissolve for the suite's telly, under the hotel's lights.
  if (picture < 0 ? world.hotel.playerIsInside : spaceStem(host.spaceOf(picture)) === 'hotel') {
    const tvFade = host.tvFade();
    tvFade.during(() => warmup.addRoots(tvFade.roots, scene, camera));
  }
  // By day and by night: a ride is long enough for one to turn into the other.
  if (world.ferrisWheel.isRiding) for (const lighting of world.parkLightings()) lighting.during(() => world.ferrisWheel.warm((roots, layer) => {
    camera.layers.set(layer);
    warmup.addRoots(roots, scene, camera);
    camera.layers.set(0);
  }));
}
