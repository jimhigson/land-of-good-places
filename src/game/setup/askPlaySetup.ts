import { machineDevices } from '../../core/input/devices/machineDevices';
import { StartScreen } from '../../ui/StartScreen';
import { chunkPart } from '../../world/lazyChunks';
import { choosePlaySetup } from './chosenPlaySetup';
import { ONE_PLAYER, type PlaySetup } from './playSetup';

/** The screens only two players see (`twoScreens.ts`), fetched when "Two players" is pressed. */
export const TWO_SCREENS = chunkPart<typeof import('./twoScreens')>('the screens for two players', 'src/game/setup/twoScreens.ts', () => import('./twoScreens'));

/**
 * **One player or two, and who has what**: the two screens before "Who's
 * playing?", one after the other, and the setup they end on.
 *
 * One player goes straight on with everything, as the game always has. Two
 * players choose their controls (`ui/DeviceScreen.ts`), and can go back. What
 * was chosen is kept (`chosenPlaySetup.ts`) before the promise settles, so
 * everything after reads it from there.
 */
export function askPlaySetup(container: HTMLElement): Promise<PlaySetup> {
  return new Promise((resolve) => {
    const done = (setup: PlaySetup): void => {
      choosePlaySetup(setup);
      resolve(setup);
    };
    const start = (): void => {
      new StartScreen(container, {
        onOne: () => done(ONE_PLAYER),
        onTwo: () =>
          void TWO_SCREENS.load().then(
            ({ DeviceScreen }) => new DeviceScreen(container, machineDevices, { onGo: done, onBack: start }),
            // No connection on a first visit: back at the question, to press again.
            (error: unknown) => {
              console.error(`Land of Good Places: ${TWO_SCREENS.name} did not load`, error);
              start();
            },
          ),
      });
    };
    start();
  });
}
