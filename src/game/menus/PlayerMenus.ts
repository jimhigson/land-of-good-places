import type { PerspectiveCamera, WebGLRenderer } from 'three';
import { Controls, type ControlOwner } from '../../core/input/Controls';
import { Screens } from '../../core/input/Screens';
import type { Selfie } from '../../selfie/Selfie';
import { gameStore } from '../../state';
import { GAMEPAD_ACTION_BINDINGS, type InteractFreeAction } from '../../core/input/actions';
import type { PlayerControls } from '../../core/input/PlayerControls';
import { CuteODex } from '../../ui/CuteODex';
import type { Hud } from '../../ui/Hud';
import type { MapPane, ParkMap } from '../../ui/ParkMap';
import { PetMenu } from '../../ui/PetMenu';
import { queueIconWarm } from '../../ui/thingIcon';
import { companionThings } from '../../world/PetPrompt';
import type { GameViews } from '../views/GameViews';
import { layoutViews } from '../views/ViewLayout';
import { childMap } from './childMap';
import type { World } from '../../world/World';
import type { PlayerSession } from '../session/PlayerSession';
import type { PlayerSessions } from '../session/PlayerSessions';
import { takeChildSelfie } from './childSelfie';
import { PauseCard } from './PauseCard';
import { PausePresses } from './pausePresses';
import { realPause } from './realPause';
import { mayPause } from '../session/pauseForAll';
import { giveDevice, keyboardIsNobodys, OFFER_KEYBOARD, offersFor } from '../session/otherDevice';
import { isTouchDevice } from '../../core/device';

/** What of the game the children's own menus are made in. `Game` is one. */
export interface MenusHost {
  readonly world: World;
  readonly sessions: PlayerSessions;
  readonly views: GameViews;
  readonly engine: { readonly width: number; readonly height: number; readonly renderer: WebGLRenderer };
  /** Player one's map: the game's own, in her own half while there is a second child. */
  readonly parkMap: ParkMap;
  /** Player one's Cute-o-dex: the game's own, in her own half too, and stopping nobody. */
  readonly cuteODex: CuteODex;
  /** Player one's own pause button: whether the park may be paused just now (`ScreenControls.pausable`, as `Game.updateHud` last said). */
  readonly screenControls: { readonly pausable: boolean };
  /** The card of what is new, up over everybody in the first moment of a visit: either child's button shuts it. */
  readonly whatsNew: { readonly isOpen: boolean; close(): void };
  /** Player one's curtain game: Keeb-Kerb pauses itself on the pad's RB, which is then not the park's. */
  readonly miniGames: { readonly ownsPadStartAndBack: boolean };
}

/** Any button of a pad but the one that uses a thing: while one of her things is up front in her book, it puts it back (`Game`'s own list, for player one). */
const REVEAL_PRESSES: readonly InteractFreeAction[] = Object.values(GAMEPAD_ACTION_BINDINGS).filter(
  (action): action is InteractFreeAction => action !== 'interact' && action !== 'interactSecond' && action !== 'interactThird' && action !== 'jump',
);

/** What `Game` alone can do for them. */
export interface MenusParts {
  /** The page's root: what is for both children (who paused) goes here. */
  readonly page: HTMLElement;
  /** The park drawn once through `camera`, as picture `index` of the screen is (`ParkRender.picture`). */
  picture(camera: PerspectiveCamera, width: number, height: number, exposure: number, sameShadows: boolean | undefined, index: number): HTMLCanvasElement;
  /** A second child's own purse row (`hud/PlayerHalves.ts`): her selfie button goes in it. */
  hudOf(index: number): Hud | null;
}

/**
 * **The game's own menus and tools, for a child who is not player one, in
 * her own half**: her selfie (P, LB), her map (M, Select), her Cute-o-dex
 * (I, Start) with her own things in it, the pets in her own backpack (B,
 * R3), and the real pause from her own pause button (Escape, RB). Jim, 1 Jan 2027: *"both players should be able to do
 * everything in their split"*, and a menu one child opens never stops the
 * other: only the real pause stops both.
 *
 * Player one's are the game's own, where they always were (`Game.takeSelfie`,
 * `parkControls`, the Cute-o-dex, the map); what changes for her with a
 * second child is said where each is. **Built only with two players**: with
 * one none of this exists and nothing here runs.
 *
 * Her controls are her own (`PlayerSession.input`), so the keyboard's
 * shortcuts are the keyboard's child's alone, and each pad's Select, Start,
 * RB and LB are its own child's, with nothing decided here.
 */
export class PlayerMenus {
  private readonly host: MenusHost;
  private readonly children: ChildMenus[] = [];
  private readonly pauseCard: PauseCard;
  /** Each child's own pause, heard before anything else hears her buttons. */
  private readonly presses: PausePresses;

  constructor(host: MenusHost, parts: MenusParts) {
    this.host = host;
    // On the page itself, not in the game's own layer: a child's map is beside that, and the card is over both.
    this.pauseCard = new PauseCard(document.body, (index) => realPause.press(index), (index, offer) => this.give(index, offer));
    const { all } = host.sessions;
    for (let i = 1; i < all.length; i += 1) this.children.push(new ChildMenus(all[i]!, host, parts, () => this.mapPane(i)));
    this.presses = new PausePresses(all.map((session) => session.input), (index) => index === 0 && host.miniGames.ownsPadStartAndBack);
    host.sessions.afterRead = () => this.presses.hear();
    // The real pause puts no child's map away: it is there when the park carries on.
    host.parkMap.staysThroughPause = true;
    for (const child of this.children) child.map.staysThroughPause = true;
    // Player one's map is in her own half too from here on, not beside the whole game.
    host.parkMap.inPane(() => this.mapPane(0));
    // And her Cute-o-dex, which no longer stops the park; the keyboard's own keys for it are hers only if the keyboard is.
    const first = host.sessions.first;
    host.cuteODex.inHalf(first.screen.overlay(), first.devices.keyboard);
  }

  /**
   * **Where player `index`'s map goes**: her own half, divided again the
   * other way (Jim, 1 Jan 2027). As the screen is laid out now; on the frame
   * she opens it, before the pictures have made room, where they are about
   * to put it.
   */
  mapPane(index: number): MapPane | null {
    const { views, engine } = this.host;
    const laid = views.layout.split ? views.layout.maps[index] : null;
    if (laid) return laid;
    return layoutViews(engine.width, engine.height, { kind: 'two', maps: [index === 0 || this.host.parkMap.isOpen, index === 1 || (this.children[0]?.map.isOpen ?? false)] }).maps[index] ?? null;
  }

  /** Whether a pointer event is on a second child's map: the park's own taps and pinches leave it alone. */
  holds(target: EventTarget | null): boolean {
    for (const child of this.children) if (child.map.holds(target)) return true;
    // Nor a press on the card over the stopped park: it walks nobody.
    return this.pauseCard.holds(target);
  }

  /**
   * A finger or the mouse came down somewhere: a second child's map has her
   * controls if it was on it. A press anywhere else may be the other child's
   * (the mouse is player one's), so it takes nothing from her; her own tap
   * on her own picture gives her controls back to the park (`ChildMenus.control`).
   */
  pressedOn(target: EventTarget | null): void {
    for (const child of this.children) if (child.map.holds(target)) child.map.pressedOn(target);
  }

  /**
   * Once a frame, straight after every child's controls are read and before
   * anybody walks: each child's menus take her controls, or leave them to
   * the park.
   */
  control(dt: number): void {
    // Whoever has a selfie up says so again this frame (`LabelManager.hushed`).
    const { hushed } = this.host.world.labels;
    for (let i = 0; i < hushed.length; i += 1) hushed[i] = false;
    // Player one's book no longer stops the park, which is what used to shut her map under it.
    if (this.host.cuteODex.isOpen) this.host.parkMap.close();
    for (const child of this.children) child.control(dt);
    // Whose map is open: her half is divided again, and the two are not one picture meanwhile.
    const { views, sessions, parkMap, cuteODex } = this.host;
    views.setMaps(parkMap.isOpen, this.children[0]?.map.isOpen ?? false);
    // Whose book is open, over her own half: they are not one picture then either, so nobody is under it.
    let reading = cuteODex.isOpen;
    for (const child of this.children) reading ||= child.dex.isOpen;
    // The same for a face paint picker, either child's, at the park's stall or the Penguin House's.
    views.panelOpen = reading || this.host.world.facePaintStall.pickerOpen;
    // Each map names its own child's buttons (the F or X on its list), or none for a mouse: it is not in her pane.
    parkMap.hintsFor(sessions.first.hint);
  }

  /** Once a frame, after everything in the park has moved and before it is drawn. */
  update(dt: number): void {
    for (const child of this.children) child.update(dt);
    const { all } = this.host.sessions;
    this.pauseCard.show(realPause.holder, all, this.offers);
    // A keyboard that is nobody's, offered to a child whose controller has gone: a key pressed on it is the asking.
    if (realPause.holder >= 0 && keyboardIsNobodys(all) && all[0]!.input.devices.keyboard.wentDown.size > 0) {
      for (let i = 0; i < all.length; i += 1) {
        if ((this.offers(i) & OFFER_KEYBOARD) === 0) continue;
        this.give(i, OFFER_KEYBOARD);
        break;
      }
    }
  }

  /** What player `index` could be given in place of a controller that is all she has and has gone (`session/otherDevice.ts`). Made once. */
  private readonly offers = (index: number): number => offersFor(index, this.host.sessions.all, this.touchScreen);
  private readonly touchScreen = isTouchDevice();

  /** Player `index` is given the keyboard or her half of the glass, from the pause card; whoever had the keyboard beside something else gives it up. */
  private give(index: number, offer: number): void {
    const { all, first } = this.host.sessions;
    giveDevice(index, offer, all);
    // Each book's own keys are its child's only while the keyboard is.
    this.host.cuteODex.inHalf(null, first.devices.keyboard);
    for (const child of this.children) child.keysAreHers();
  }

  /** How much of picture `index` its child's own selfie has, between the black bands; null for all of it. */
  betweenOf(index: number): { readonly wide: number; readonly tall: number } | null {
    return this.children[index - 1]?.selfie?.between ?? null;
  }

  /** The menus of player `index` (1 is the second child), for a check or a developer's console. */
  of(index: number): ChildMenus | null {
    return this.children[index - 1] ?? null;
  }

  dispose(): void {
    this.host.sessions.afterRead = null;
    this.host.parkMap.staysThroughPause = false;
    for (const child of this.children) child.dispose();
    this.pauseCard.dispose();
  }
}

/** One child's own menus: see {@link PlayerMenus}. */
export class ChildMenus {
  /** Her own screens of buttons (a photo's Save and Skip), worked by her controls. The page's one focus stays the game's own. */
  readonly screens = new Screens({ focus: false });
  /** Her selfie while one is being taken, or null. */
  selfie: Selfie | null = null;
  /** Her own park map, in her own half. */
  readonly map: ParkMap;
  /** Gives her use button back to the park: taken while her map has her controls. */
  private mapGive: (() => void) | null = null;
  /** Her own Cute-o-dex: her things, in her half, stopping nobody. */
  readonly dex: CuteODex;
  private dexGive: (() => void) | null = null;
  /** The pets in her own backpack (B, the right stick pressed in, and a button in her row): one chosen hops out to her. */
  readonly pets: PetMenu;
  private petsGive: (() => void) | null = null;
  private readonly session: PlayerSession;
  private readonly host: MenusHost;
  private readonly parts: MenusParts;
  private readonly controls: Controls;
  /** Her selfie's camera is being fetched. */
  private fetching = false;
  /** Gives her use button back to the park: taken while her selfie has it. */
  private giveBack: (() => void) | null = null;
  private selfieShown = true;

  constructor(session: PlayerSession, host: MenusHost, parts: MenusParts, mapPane: () => MapPane | null) {
    this.session = session;
    this.host = host;
    this.parts = parts;
    // Her purse first in her row, then her map, then her selfie: the order of player one's.
    this.map = childMap(session, host.world, host.engine.renderer, () => this.mapBlocked());
    this.map.inPane(mapPane);
    this.dex = new CuteODex(session.screen.overlay(), { store: session.store, flags: session.profile.flags, half: true, keys: session.devices.keyboard });
    parts.hudOf(session.index)?.mountDexPill(this.dex.pill);
    this.pets = new PetMenu({
      bringOut: (uid) => session.parade.bringOut(uid),
      mayOpen: () => !this.mapBlocked() && !this.map.focused && !gameStore.get().paused && !this.panelHasHer(),
      store: session.store,
      // The mouse is player one's: a click is never a keys-or-pad child's, so it must fall through to the park and not shut her menu.
      shutByPressElsewhere: session.devices.mouse,
    });
    // The pictures of her own pets, made behind the cover she arrives under, as player one's are (`Game`): not the paw.
    queueIconWarm(companionThings(session.store));
    const leaves = (input: PlayerControls): boolean => input.justPressed('menu') || input.justPressed('cancel');
    const owners: ControlOwner[] = [
      this.screens.owner(true),
      {
        // One of her things is up front in her book for a look: A uses it, and any other button puts it back.
        name: 'dexReveal',
        control: (input) => {
          if (!this.dex.viewing) return false;
          if (input.justPressed('jump')) this.dex.pressChosen();
          else if (REVEAL_PRESSES.some((action) => input.justPressed(action))) this.dex.putBack();
          return true;
        },
      },
      {
        name: 'cuteODex',
        control: (input) => {
          if (!this.dex.isOpen) return false;
          if (leaves(input) || input.justPressed('inventory')) this.dex.close();
          else {
            this.dex.steer(input.moveX, input.moveY);
            if (input.justPressed('jump')) this.dex.pressChosen();
          }
          return true;
        },
      },
      // The phone held up. The press that takes one out is the park's: `parkKeys`.
      { name: 'selfie', control: () => this.selfie?.control() ?? false },
      this.map,
      this.pets,
      this.screens.owner(false),
    ];
    this.controls = new Controls(owners);
    // Her own selfie button, in her own row: the only way to one for a child who plays by touch.
    const hud = parts.hudOf(session.index);
    hud?.mountSelfiePill(() => this.takeSelfie());
    // Last in her row, as in player one's: it comes and goes, and must move nothing.
    hud?.mountPetMenu(this.pets.root);
  }

  /** The keyboard has changed hands (`session/otherDevice.ts`): her book's own keys are hers only while it is hers. */
  keysAreHers(): void {
    this.dex.inHalf(null, this.session.devices.keyboard);
  }

  control(dt: number): void {
    const { input } = this.session;
    // Everybody back where the park has them, before it looks (`Selfie.pose`).
    this.selfie?.unpose();
    // The park stands still for everybody: her pause button carries on, and nothing else of hers is for anything.
    // Her map shuts itself the frame anything takes her or her picture, and follows her about while nothing does.
    this.map.update();
    this.map.hintsFor(this.session.hint);
    this.pets.update();
    if (gameStore.get().paused) {
      // "What's new" is over both children, and player one may have no keys at all: her way back shuts it too.
      const { whatsNew } = this.host;
      if (whatsNew.isOpen) {
        if (input.justPressed('menu') || input.justPressed('cancel') || input.justPressed('jump')) whatsNew.close();
      }
      // Her pause button carries on from a pause a pause button made; a park something else stopped (player one's book) is not hers to start.
      // That press was the pause button's and nothing else's: the same Escape is her way off a ride and out of a
      // game, which are asked later this frame of a park that is no longer stopped (`RideScreens.showOther`).
      else realPause.carryOn(this.session.index, input);
      this.shareUse();
      return;
    }
    // A finger of hers came down on her own picture: the park has her controls again, and her map stays up beside it.
    if (this.map.focused && input.pointerPress) this.map.pressedOn(null);
    // F3 on her keyboard: the developer's line, which is the park's and not a child's.
    if (input.justPressed('debug')) gameStore.toggleDebugOverlay();
    // Select on her pad and M on her keyboard work her map from anywhere, whoever has her controls.
    if (input.justPressed('map')) this.map.press(input.gamepadFrame?.held.has('map') === true);
    this.shareUse();
    if (this.controls.give(input, dt)) this.parkKeys();
    // The phone is up: a press is for nothing else.
    if (this.selfie) input.takeAnyPress();
  }

  update(dt: number): void {
    const { session } = this;
    if (this.selfie) {
      // Nobody's name is in her photo's way, in her own picture.
      this.host.world.labels.hushed[session.index] = true;
      this.selfie.update(dt);
    }
    // What she just collected flies to her own book's button, as soon as it is on the screen with nothing of hers over it.
    if (this.dex.flightWaiting && !gameStore.get().paused && !session.wiping && !session.unseen && !session.screen.controlsTaken) this.dex.fly();
    const hud = this.parts.hudOf(session.index);
    const may = this.selfieMayStart();
    if (may !== this.selfieShown) {
      this.selfieShown = may;
      hud?.setSelfieAvailable(may);
    }
    // Her row of buttons is there while she is on her own feet with her picture to herself, as player one's is (#404).
    hud?.setMenuAvailable(!session.player.riding && !this.selfie && !session.screen.claim);
  }

  /** Takes a selfie of her, in her own half. False if anything has her or her part of the screen. */
  takeSelfie(): boolean {
    if (!this.selfieMayStart()) return false;
    this.map.close();
    this.pets.close();
    this.shareUse();
    this.fetching = true;
    const { session } = this;
    const others = this.host.sessions.all;
    void takeChildSelfie(session, { world: this.host.world, others, picture: this.parts.picture, screens: this.screens }, () => this.selfieMayStart(true), () => this.selfieOver()).then((selfie) => {
      this.fetching = false;
      if (!selfie) return;
      this.selfie = selfie;
      // Her use button takes the photo, and then works its Save and Skip; nothing in the park is offered to her meanwhile.
      this.giveBack = session.screen.takeControls({
        press: () => {
          if (this.screens.anyOpen) this.screens.press();
          else this.selfie?.shoot();
        },
      });
    });
    return true;
  }

  dispose(): void {
    this.selfie?.end();
    this.mapGive?.();
    this.map.dispose();
    this.dexGive?.();
    this.dex.dispose();
    this.petsGive?.();
    this.pets.dispose();
  }

  /** Her use button is her map's while her map has her controls, and nothing in the park is offered to her; the park's again when it has not. */
  private shareUse(): void {
    const reading = this.dex.isOpen;
    if (reading && !this.dexGive) this.dexGive = this.session.screen.takeControls({ press: () => this.dex.pressChosen() });
    else if (!reading && this.dexGive) {
      this.dexGive();
      this.dexGive = null;
    }
    const choosing = this.pets.isOpen;
    if (choosing && !this.petsGive) this.petsGive = this.session.screen.takeControls({ press: () => this.pets.pressChosen() });
    else if (!choosing && this.petsGive) {
      this.petsGive();
      this.petsGive = null;
    }
    const { focused } = this.map;
    if (focused && !this.mapGive) this.mapGive = this.session.screen.takeControls({ press: () => this.map.pickPointed(), second: () => this.map.turnOver() });
    else if (!focused && this.mapGive) {
      this.mapGive();
      this.mapGive = null;
    }
  }

  /** Her book opens over her own picture: not while something has her, her picture, or her buttons. Her map shuts under it. */
  private dexMayOpen(): boolean {
    const { session } = this;
    return !(session.player.riding || session.wiping || session.unseen || session.screen.claim !== null || this.selfie !== null || this.panelHasHer());
  }

  /** A panel that is not one of these menus has her buttons: a shop's, a card's. Her map and her pets' list give way to what she opens next; that does not. */
  private panelHasHer(): boolean {
    return this.session.screen.controlsTaken && !this.mapGive && !this.petsGive && !this.dexGive && !this.selfie;
  }

  /** Her map is not to be had: something has her, or her part of the screen. */
  private mapBlocked(): boolean {
    const { session } = this;
    return session.player.riding || session.wiping || session.unseen || session.screen.claim !== null || this.selfie !== null || this.dex.isOpen;
  }

  private selfieOver(): void {
    this.selfie = null;
    this.giveBack?.();
    this.giveBack = null;
  }

  /** Her own feet, her own picture, and nothing of hers over it. `fetched`: asked again once the camera has come. */
  private selfieMayStart(fetched = false): boolean {
    const { session } = this;
    const { arrival } = this.host.world.entrance;
    return !(
      this.selfie ||
      (this.fetching && !fetched) ||
      gameStore.get().paused ||
      session.player.riding ||
      session.wiping ||
      session.unseen ||
      session.screen.claim ||
      // A panel of hers, but not her map: that shuts for it.
      this.dex.isOpen ||
      this.panelHasHer() ||
      (arrival && !arrival.finished)
    );
  }

  /** The park's own buttons, on a frame the park has her controls: the selfie and the pause. */
  private parkKeys(): void {
    const { input } = this.session;
    // "Let me go" from the fireworks, which she watches beside player one: Escape, B or RB ends the one show for both.
    const { fireworks } = this.host.world;
    if (fireworks?.isRiding && this.session.player.riding && (input.justPressed('menu') || input.justPressed('cancel'))) {
      fireworks.endRide();
      return;
    }
    if (this.map.isOpen && (input.justPressed('menu') || input.justPressed('cancel'))) {
      this.map.close();
      return;
    }
    if (input.justPressed('photo') && this.takeSelfie()) return;
    if (input.justPressed('inventory') && this.dexMayOpen()) {
      this.pets.close();
      this.dex.openBook();
      this.shareUse();
      return;
    }
    // Escape where it is the way out of nothing: the real pause. Not from a ride's seat, whose way out it is.
    // Player one's ride, panel or game is no reason she may not (her own pause is heard first, from anywhere: `pausePresses.ts`).
    if (input.justPressed('menu') && !this.session.player.riding && mayPause(this.session, realPause.pressable)) realPause.toggle(this.session.index);
  }
}
