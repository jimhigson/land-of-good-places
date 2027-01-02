import { machineDevices } from '../../core/input/devices/machineDevices';
import { DeviceScreen } from '../../ui/DeviceScreen';
import { StartScreen } from '../../ui/StartScreen';
import { choosePlaySetup } from './chosenPlaySetup';
import { ONE_PLAYER, type PlaySetup } from './playSetup';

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
        onTwo: () => new DeviceScreen(container, machineDevices, { onGo: done, onBack: start }),
      });
    };
    start();
  });
}
