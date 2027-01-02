import { CAR_KINDS, type CarKind } from '../../minigames/ferrisWheel/carPlan';
import { CAR_NAMES, carPicture } from '../../minigames/ferrisWheel/carPictures';
import { createRideHud, type RideHud } from '../../minigames/ferrisWheel/hud';
import type { Sprite } from 'three';
import type { FrameContext } from '../../core/types';
import { FERRIS_TALK } from '../../minigames/ferrisWheel/exit';
import { flagsOf } from '../../state/profile';
import type { LabelManager, ManagedLabel } from '../../ui/LabelManager';
import { askWhich } from '../../ui/PictureChoice';
import { BoothTalk, QUESTION, type AskCar, type Talker } from '../../world/ferrisWheel/boothTalk';
import type { FerrisWheelRide } from '../../world/ferrisWheel/FerrisWheelRide';
import { stageFloorsOf } from '../../world/petInvite/stageFloors';
import type { Actor } from '../../world/players';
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
 * - **the keeper talks to her in her own half** ({@link SessionTalk}): the
 *   same scene, with her own camera, walk, controls and save;
 * - **the cars' card is in her half**, moved about and pressed with her own
 *   controls; nothing in the park is offered to her while it is up;
 * - **the ride's words and its end card are in her half** (`hud.ts`, in her
 *   pane).
 *
 * Her picture, her iris and her leave button are `RideScreens`', as for every
 * ride. With one player nothing here is made.
 */
export function ferrisForSecond(world: World, session: PlayerSession): void {
  const talker = world.stalls.talkerAt('spaceFerrisWheel');
  const talk = talker ? new SessionTalk(session, world, talker) : null;
  session.talk = talk;
  world.ferrisWheel.onSecondCar = (car) => wire(car, session, talk);
}

function wire(car: FerrisWheelRide, session: PlayerSession, talk: SessionTalk | null): void {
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
  /** The cars, in her half; her chips are away while they are up. */
  const ask = (last: CarKind | null, pick: (kind: CarKind) => void, said: (chose: boolean) => void): (() => void) => {
    shut?.();
    answered();
    session.tapNavigator.cancel();
    give = session.screen.takeControls({});
    const down = askWhichCar(
      session.screen.overlay(),
      session,
      last,
      (kind) => {
        answered();
        pick(kind);
        said(true);
      },
      () => {
        answered();
        said(false);
      },
    );
    shut = down;
    return () => {
      if (shut !== down) return;
      down();
      answered();
    };
  };
  car.choosing = () => shut !== null || (talk?.telling ?? false);
  car.held = () => talk?.sentIn ?? false;
  car.walkingIn = () => talk?.booth.walkingIn ?? false;
  car.onChoose = (last, pick) => {
    if (talk) talk.start(() => car.boarding, (said) => ask(last, pick, said));
    else ask(last, pick, () => {});
  };
}

/**
 * **The keeper's talk with a child after player one, in her own half**
 * (`world/ferrisWheel/boothTalk.ts`; Jim, 29 Dec 2026: *"Zoom in on the ride
 * keeper talking"*). Player one's is the game's; what the game does round it
 * is done here for her, as `sessionInvites.ts` does for a pet being asked:
 * her own camera has the picture of the two of them, her half is her own
 * picture while it plays, her own buttons say "Next" and "never mind", and
 * that she has heard it is kept in her own save.
 */
class SessionTalk {
  readonly booth: BoothTalk;
  private readonly session: PlayerSession;
  private readonly first: Actor;
  private boarding: () => boolean = () => false;
  private give: (() => void) | null = null;
  private letGo: (() => void) | null = null;
  private focused = false;
  private bubble: Sprite | null = null;

  constructor(session: PlayerSession, world: World, talker: Talker) {
    this.session = session;
    this.first = world.players.first;
    const { player, parade, tapNavigator, camera } = session;
    const floors = stageFloorsOf(world);
    // The page's labels, but for `solo`: hers is one half of the screen (as `sessionInvites.ts`).
    const labels = {
      add: (label: ManagedLabel) => {
        this.bubble = (label as { sprite?: Sprite }).sprite ?? null;
        world.labels.add(label);
      },
      remove: (label: ManagedLabel) => {
        this.bubble = null;
        world.labels.remove(label);
      },
      solo: null,
    } as unknown as LabelManager;
    let sent = 0;
    this.booth = new BoothTalk({
      scene: session.scene,
      camera,
      player,
      physics: world.physics,
      labels,
      store: session.profile.store,
      holdButtons: () => {},
      walk: (x, y, z, done) => {
        tapNavigator.cancel();
        return tapNavigator.walkFor([{ x, y, z }], () => done(), true);
      },
      stopWalk: () => tapNavigator.cancel(),
      keepOff: (floor) => floors.keep(session.index, floor),
      cameraTaken: () => false,
      clear: () => floors.clear,
      people: () => floors.round(player),
      ignore: [player.group, parade.group, world.npcs.group, ...world.wildPets.map((one) => one.root), session.heldBalloons.group, tapNavigator.group],
      welcome: (uid, at, facing) => parade.welcome(uid, at, facing),
      save: () => session.profile.autosave?.flush(),
      get uiRoot() {
        return session.screen.overlay();
      },
      talker,
      spot: FERRIS_TALK,
      wayIn: FERRIS_TALK.wayIn,
      walkWay: (way, done) => {
        tapNavigator.cancel();
        if (!tapNavigator.walkFor(way, () => done(), true)) done();
      },
      boarding: () => this.boarding(),
      runTo: (x, y, z) => {
        tapNavigator.runTo(x, y, z);
        sent = tapNavigator.journeys;
      },
      running: () => {
        if (session.input.manualMoveActive || tapNavigator.journeys !== sent) return 'off';
        return tapNavigator.isNavigating ? 'on' : 'done';
      },
      hop: () => session.input.hopForNavigation(),
      covered: () => session.wiping || session.unseen,
      get buttons() {
        return session.screen.buttons;
      },
      flags: flagsOf(session.profile.store),
    });
  }

  /** The keeper is still telling her about it, or her cars are up: she has not chosen yet. */
  get telling(): boolean {
    return this.booth.holds && this.booth.playing?.phase !== 'in';
  }

  /** The keeper has sent her in to her car. */
  get sentIn(): boolean {
    return this.booth.playing?.phase === 'in';
  }

  start(boarding: () => boolean, ask: AskCar): void {
    this.boarding = boarding;
    this.booth.start(ask);
  }

  /** Her camera's part, before it follows her: the picture of the two of them while there is one. */
  aim(): void {
    const { camera } = this.session;
    const focus = this.booth.applyCamera();
    if (focus) {
      camera.setFocusOverride(focus);
      this.focused = true;
    } else if (this.focused) {
      camera.clearFocusOverride();
      this.focused = false;
    }
  }

  update({ dt }: FrameContext): void {
    const { session } = this;
    this.booth.update(dt);
    const holds = this.booth.holds;
    if (holds) {
      // Her half is her own picture, and nothing in the park is offered to her, for as long as they talk.
      this.give ??= session.screen.takeControls({});
      this.letGo ??= session.screen.claimCamera({ camera: session.camera.camera });
      session.player.label.withhold();
      // The words were sized for her camera; every label on the page is taken to be sized for player one's (`hud/viewLabels.ts`).
      const theirs = this.first.camera?.worldUnitsPerPixel;
      if (this.bubble && theirs) this.bubble.scale.multiplyScalar(theirs / session.camera.worldUnitsPerPixel);
    } else if (this.give) {
      this.give();
      this.letGo?.();
      this.give = this.letGo = null;
    }
  }

  dispose(): void {
    this.booth.dispose();
    this.give?.();
    this.letGo?.();
  }
}
