import { CAR_KINDS, type CarKind } from '../../minigames/ferrisWheel/carPlan';
import { CAR_NAMES, carPicture } from '../../minigames/ferrisWheel/carPictures';
import { createRideHud, type RideHud } from '../../minigames/ferrisWheel/hud';
import { askWhich } from '../../ui/PictureChoice';
import { QUESTION } from '../../world/ferrisWheel/boothTalk';
import type { FerrisWheelRide } from '../../world/ferrisWheel/FerrisWheelRide';
import type { World } from '../../world/World';
import type { PlayerSession } from './PlayerSession';

/**
 * **The cars' card, in the half of the child who is choosing**, worked by her
 * own buttons (`ActorScreen.buttons`). `over`: her pane, or the page with one
 * player. Answers the way to take it down with no answer given.
 */
export function askWhichCar(over: HTMLElement, session: PlayerSession | null, last: CarKind | null, onPick: (kind: CarKind) => void, onBack: () => void): () => void {
  return askWhich(
    over,
    {
      label: QUESTION,
      question: QUESTION,
      aside: true,
      choices: CAR_KINDS.map((kind) => ({ id: kind, name: CAR_NAMES[kind], thing: carPicture(kind), fallback: 'ferris' })),
      start: last,
      onPick,
      onBack,
    },
    session?.screen.buttons,
  );
}

/**
 * **The Space Ferris Wheel for a child after player one** (Jim, 1 Jan 2027:
 * *"both players should be able to do everything in their split"*). Her car
 * is a second ride of the same wheel (`FerrisWheelRide.secondCar`), drawn
 * only in her picture; what the game does round player one's is done here
 * round hers:
 *
 * - **the cars' card is in her half**, moved about and pressed with her own
 *   controls; nothing in the park is offered to her while it is up;
 * - **the ride's words and its end card are in her half** (`hud.ts`, in her
 *   pane).
 *
 * Her picture, her iris and her leave button are `RideScreens`', as for every
 * ride. With one player nothing here is made.
 */
export function ferrisForSecond(world: World, session: PlayerSession): void {
  world.ferrisWheel.onSecondCar = (car) => wire(car, session);
}

function wire(car: FerrisWheelRide, session: PlayerSession): void {
  let hud: RideHud | null = null;
  let host: HTMLElement | null = null;
  const done = (): void => {
    hud?.dispose();
    host?.remove();
    hud = host = null;
  };
  car.onMoment = (moment) => {
    switch (moment.kind) {
      case 'start':
        done();
        host = document.createElement('div');
        host.className = 'ferris-hud-host';
        session.screen.overlay().append(host);
        hud = createRideHud(host);
        break;
      case 'shout':
        hud?.shout(moment.text, moment.seconds);
        break;
      case 'stick':
        // Once a frame for as long as she rides: the words' own clock goes by it.
        hud?.setStick(moment.stick);
        hud?.update(session.frame.dt);
        break;
      case 'card':
        hud?.showCard(moment.title, moment.line, moment.hint);
        break;
      case 'end':
        done();
        break;
    }
  };

  let shut: (() => void) | null = null;
  let give: (() => void) | null = null;
  const answered = (): void => {
    give?.();
    shut = give = null;
  };
  car.choosing = () => shut !== null;
  car.onChoose = (last, pick) => {
    shut?.();
    answered();
    session.tapNavigator.cancel();
    give = session.screen.takeControls({});
    shut = askWhichCar(
      session.screen.overlay(),
      session,
      last,
      (kind) => {
        answered();
        pick(kind);
      },
      answered,
    );
  };
}
