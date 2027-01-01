import type { PerspectiveCamera } from 'three';
import type { Screens } from '../../core/input/Screens';
import type { Selfie } from '../../selfie/Selfie';
import { SELFIE } from '../../selfie/selfieChunk';
import { selfieTaken, type SelfieBeing } from '../../state';
import { spaceIsIndoors } from '../../world/indoors';
import type { World } from '../../world/World';
import type { PlayerSession } from '../session/PlayerSession';

/** What of the game a child's own selfie is taken in. */
export interface ChildSelfieHost {
  readonly world: World;
  /** Every local player: the other child is somebody who may be in the way of the lens. */
  readonly others: readonly PlayerSession[];
  /** The park drawn once through `camera` as a picture of its own, as picture `index` of the screen is drawn (`ParkRender.picture`). */
  picture(camera: PerspectiveCamera, width: number, height: number, exposure: number, sameShadows: boolean | undefined, index: number): HTMLCanvasElement;
  /** Her own set of screens: the photo's Save and Skip are worked by her controls. */
  readonly screens: Screens;
}

/**
 * **A selfie of a child who is not player one, in her own half** (Jim, 1 Jan
 * 2027: *"player 2 can't hit 'p' to take a selfie"*). The camera is the
 * game's own (`selfie/Selfie.ts`); this is what it is handed for her: her
 * body, her pets, her controls, her pane for the flash and the photo, her
 * own book for what the photo is of, and her half's camera to come from and
 * go back to. Her picture is drawn through it by her own claim on her screen
 * (`ActorScreen.claimCamera`), so the other child's half is untouched and
 * the two stop sharing one picture for as long as it lasts.
 *
 * On her own feet only: a ride's seat is the ride's to offer her
 * (`Game.selfieRide` is player one's).
 *
 * `over` is told once everything is as it was. The answer is false if the
 * camera could not be fetched.
 */
export async function takeChildSelfie(session: PlayerSession, host: ChildSelfieHost, may: () => boolean, over: () => void): Promise<Selfie | null> {
  let loaded: typeof import('../../selfie/Selfie');
  try {
    loaded = await SELFIE.load();
  } catch (error) {
    console.error('Land of Good Places: the selfie camera did not load', error);
    return null;
  }
  // She may have walked on to a ride while it was fetched.
  if (!may()) return null;
  const { world } = host;
  const { player, parade, screen, store, index } = session;
  session.tapNavigator.cancel();
  session.camera.cancelLook();
  const holder = player.rideHolder;
  const outside = (): boolean => !spaceIsIndoors(session.space);
  let letGo: (() => void) | null = null;
  const selfie = new loaded.Selfie({
    player,
    holding: () => player.rideHolder === holder && !session.wiping,
    makeRoom: (blocks) => world.npcs.makeRoom(blocks),
    companions: () => parade.companions,
    // The crowd, and the other child: she is as much in the way of a lens as any of them.
    others: () => [
      ...world.npcs.all.map((child) => ({ feet: child.position, height: child.drawnTop })),
      ...host.others.filter((other) => other !== session).map((other) => ({ feet: other.player.position, height: other.player.topHeight })),
    ],
    airy: () => world.seenNotSolid(),
    physics: world.physics,
    input: session.input,
    ui: screen.overlay(),
    // Her own follow camera: it has gone on following her underneath.
    home: () => session.camera.camera,
    aspect: () => {
      const rect = session.view?.rect;
      return rect ? rect.width / Math.max(1, rect.height) : 1;
    },
    picture: (camera, width, height, exposure, sameShadows) => host.picture(camera, width, height, exposure, sameShadows, index),
    skin: () => store.get().player.skinColour,
    night: () => outside() && world.dayNight.isNight,
    taken: (seen) => selfieTaken({ on: null, being: being(session, world, outside()), seen }, store),
    finished: () => {
      letGo?.();
      over();
    },
    store,
    screens: host.screens,
  });
  letGo = screen.claimCamera({ camera: selfie.camera });
  return selfie;
}

/** How she and the park are, for the selfies that are of that (`Game.selfieBeing`, for a child who is not player one). */
function being(session: PlayerSession, world: World, outside: boolean): SelfieBeing[] {
  const { dayNight, weather } = world;
  const is: SelfieBeing[] = [];
  if (session.player.eating.spicy?.isRed) is.push('red');
  if (outside && dayNight.spaceFactor > 0.6) is.push('up in space');
  else if (outside && Math.max(weather.mix.lying, weather.mix.snow) > 0.5) is.push('in the snow');
  return is;
}
