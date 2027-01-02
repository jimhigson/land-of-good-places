import type { Engine } from '../../core/Engine';
import { screens } from '../../core/input/Screens';
import { MiniGameHost, type HostPlace, type OpenableGame } from '../../minigames/MiniGameHost';
import type { Actor } from '../../world/players';
import type { World } from '../../world/World';
import type { PlayerSession } from '../session/PlayerSession';
import type { PlayerSessions } from '../session/PlayerSessions';
import type { GameViews } from '../views/GameViews';

/** What of the game the booths are played in. */
export interface BoothsHost {
  readonly engine: Engine;
  readonly world: World;
  readonly sessions: PlayerSessions;
  readonly views: GameViews;
  /** Player one's own host, the game's: made where it always was. */
  readonly first: MiniGameHost;
  readonly touch: boolean;
  /** The real pause: the only thing that stops both children, a game in her half included. */
  paused(): boolean;
  /**
   * Player one is on her way in through a booth's door (`Game.intoBooth`'s
   * close shot): her host is not started until she is at it.
   */
  goingIn(): boolean;
  /** The real pause put on, or taken off. */
  setPaused(paused: boolean): void;
  /** The page's pause button, for a mouse (`ui/ScreenControls.ts`). Absent in a test with no page. */
  readonly controls?: { pauseInstead: (() => boolean) | null };
}

/**
 * **A curtain mini-game for each child** (Jim, 1 Jan 2027: *"Own half, other
 * plays on"*): with two players each has a `MiniGameHost` of her own, whose
 * curtain, game and HUD are in her own half and played from her own
 * controls, while the park goes on for the other. Two children may be in two
 * different games at once; the same booth is first come, first served.
 *
 * Player one's host is the game's own (`Game.miniGames`), so everything that
 * asks it whether *she* is in a game is unchanged; with two players it is
 * only given her half ({@link placeOf}) and no longer stops the park. A
 * second child's is made the first time she goes into a booth. **With one
 * player nothing here is made and nothing is different.**
 */
export class Booths {
  private readonly host: BoothsHost;
  /** A second child's own host, by her session's number. Empty with one player. */
  private readonly others: (MiniGameHost | undefined)[] = [];
  /** Gives each playing child's controls back to the park (`ActorScreen.takeControls`). */
  private readonly gives: ((() => void) | undefined)[] = [];
  /**
   * The booth player one pressed and is walking into: hers from the press,
   * not from the moment its curtain closes over her. Without it a second
   * child who pressed while she was still at the door got in too, and the
   * two were in one booth's game, a half each.
   */
  private firstGoing: string | null = null;

  constructor(host: BoothsHost) {
    this.host = host;
    const { stalls } = host.world;
    // A booth with a game behind its curtain is every child's; one that sells a ride is its ride's to say.
    stalls.forEveryone = (stallId) => this.each && !host.world.sellsARide(stallId) && stalls.stalls.some(({ definition }) => definition.id === stallId && definition.create !== undefined);
    stalls.playedBy = (stallId) => this.playedBy(stallId);
    // Player one's own host has her half from now on, not the whole screen.
    if (!this.each) return;
    host.first.place = this.placeOf(0);
    // The page's pause button while player one is in a game of her own: the real pause, for both children.
    // Left to press `menu` as it does in the park, it was her game's way out (`MiniGameHost.updateGame`).
    if (host.controls) {
      host.controls.pauseInstead = () => {
        if (!host.first.active) return false;
        host.setPaused(!host.paused());
        return true;
      };
    }
  }

  /** Two players: each child's game is in her own half and the park goes on. */
  get each(): boolean {
    return this.host.sessions.shared;
  }

  /** The host of the child whose picture is `index`: player one's, or another child's once she has been in a booth. */
  at(index: number): MiniGameHost | null {
    return index === 0 ? this.host.first : (this.others[index] ?? null);
  }

  /** Whose game a booth's is now, or null. */
  playedBy(stallId: string): Actor | null {
    const { sessions, world } = this.host;
    if (this.firstGoing === stallId && this.host.goingIn()) return world.players.at(0);
    for (let i = 0; i < sessions.all.length; i += 1) if (this.at(i)?.playing === stallId) return world.players.at(i);
    return null;
  }

  /**
   * **One child's part of the screen and her own things, as her games find
   * them.** Player one's host is given hers too: only asked with two players.
   */
  placeOf(index: number): HostPlace {
    const { sessions, views, engine } = this.host;
    const session = (): PlayerSession => sessions.at(index) ?? sessions.first;
    return {
      // Her half while the screen is shared out; all of it for the moment it is not yet.
      size: () => (views.split ? (session().view?.rect ?? engine) : engine),
      overlay: () => session().screen.overlay(),
      // Player one's HUD is the page's own; another child's is in her pane.
      hud: () => (index === 0 ? document.body : session().screen.overlay()),
      store: () => session().store,
      buttons: () => session().screen.buttons,
      hint: () => session().hint,
      paused: () => this.host.paused(),
      hands: () => ({
        keyboard: session().devices.keyboard,
        gamepad: session().devices.gamepad,
        // Her pane is laid over her picture, wherever the screen's line is.
        area: () => session().screen.pane?.getBoundingClientRect() ?? engine.renderer.domElement.getBoundingClientRect(),
      }),
    };
  }

  /**
   * **A child goes into a booth**: its chip, or its door. Player one's way
   * in is the game's own (`first`: the door's close shot, then her host); a
   * second child's curtain closes over her own half at once. Refused while
   * the other child is in this one, while she is in one already, or while a
   * ride has her.
   */
  enter(stallId: string, by: Actor | undefined, first: () => void): void {
    const { host } = this;
    const taken = this.playedBy(stallId);
    if (taken && taken.index !== (by?.index ?? 0)) return;
    if (!by || by.index === 0) {
      if (this.each) this.firstGoing = stallId;
      return first();
    }
    const session = host.sessions.at(by.index);
    if (!session || by.player.riding) return;
    const hers = (this.others[by.index] ??= this.hostFor(session));
    if (hers.active) return;
    session.tapNavigator.cancel();
    hers.open(stallId);
  }

  /**
   * **A game with no booth** (the arcade's Keeb-Kerb cabinet), for whichever
   * child pressed its Play: in her own host, so with two players it is in her
   * own half. False while the other child is in it, while she is in a game
   * already, or while a ride has her.
   */
  play(game: OpenableGame, by: Actor | undefined): boolean {
    const { host } = this;
    const taken = this.playedBy(game.id);
    if (taken && taken.index !== (by?.index ?? 0)) return false;
    if (!by || by.index === 0) return host.first.openGame(game);
    const session = host.sessions.at(by.index);
    if (!session || by.player.riding) return false;
    const hers = (this.others[by.index] ??= this.hostFor(session));
    if (hers.active || !hers.openGame(game)) return false;
    session.tapNavigator.cancel();
    return true;
  }

  /** A second child's own host, and what keeps her still while she is in a game. */
  private hostFor(session: PlayerSession): MiniGameHost {
    const { host } = this;
    const hers = new MiniGameHost({
      engine: host.engine,
      input: session.input,
      uiRoot: session.screen.overlay(),
      stalls: host.world.stalls.stalls,
      touch: host.touch,
      place: this.placeOf(session.index),
    });
    // A screen of her own with nothing in it, for as long as she plays: her controls are taken after the
    // game has read them, so she does not walk with them (`ownScreens.ts`). A game with buttons of its
    // own adds its screen over this one.
    const { buttons } = session.screen;
    if (buttons !== screens) buttons.add({ name: 'booth', root: session.screen.overlay(), isOpen: () => hers.active, press: () => undefined, move: () => undefined });
    return hers;
  }

  /**
   * **Straight after every child's controls are read** (`Game.tick`), before
   * anything else hears them: a second child's game has this frame's
   * controls first. Her own screens take them after it (`hostFor`), so she
   * neither walks nor presses anything in the park with them. Her half is
   * her own for as long as she plays. Nothing with one player.
   */
  control(dt: number): void {
    const { all } = this.host.sessions;
    for (let i = 1; i < all.length; i += 1) {
      const hers = this.others[i];
      if (!hers) continue;
      if (!this.host.paused()) hers.update(dt);
      this.hold(all[i]!, hers);
    }
  }

  /**
   * **Player one, with two players**, once her own host has had its frame
   * (`Game.tick`): the park is not stopped for her game, so it is her own
   * controls that are: she does not walk with what steers her dodgem.
   */
  holdFirst(): void {
    if (!this.each) return;
    // At the door no longer: in (her host says so from here), or turned away.
    if (this.firstGoing !== null && !this.host.goingIn()) this.firstGoing = null;
    this.hold(this.host.sessions.first, this.host.first);
  }

  /** A child in a game: her controls are the game's, her picture is her own, and nothing in the park is hers to press. */
  private hold(session: PlayerSession, hers: MiniGameHost): void {
    const { index, screen, player } = session;
    const playing = hers.active;
    // Behind the curtain she is in the booth, not standing at it: the other child neither sees her nor
    // walks into her. Her pets go in with her. (Player one's line is `Game`'s to show, and asks `away`.)
    if (player.away !== hers.inside) {
      player.setAway(hers.inside);
      if (index > 0) session.parade.group.visible = !hers.inside;
    }
    if (playing) {
      // Player one's are the page's, which her own game has already read this frame.
      if (index === 0 || screen.buttons === screens) session.input.silence();
      this.gives[index] ??= screen.takeControls({});
      screen.ownShot = true;
    } else if (this.gives[index]) {
      this.gives[index]!();
      this.gives[index] = undefined;
      screen.ownShot = false;
    }
  }

  dispose(): void {
    for (const hers of this.others) hers?.dispose();
    this.others.length = 0;
    for (const session of this.host.sessions.all) {
      if (!session.player.away) continue;
      session.player.setAway(false);
      session.parade.group.visible = true;
    }
    for (const give of this.gives) give?.();
    this.gives.length = 0;
    if (this.host.controls) this.host.controls.pauseInstead = null;
  }
}
