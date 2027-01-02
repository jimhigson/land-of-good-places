import type { PerspectiveCamera, Scene } from 'three';
import type { TapPoint } from '../../core/input';
import type { FrameContext } from '../../core/types';
import { ActionChips } from '../../ui/ActionChips';
import { Highlights } from '../../world/Highlights';
import { zonesFor, type InteractZone } from '../../world/interact';
import { InteractRouter, type InteractClaim } from '../../world/InteractRouter';
import { PetPrompt } from '../../world/PetPrompt';
import type { Actor } from '../../world/players';
import { Selection } from '../../world/Selection';
import type { TreeClimbing } from '../../world/TreeClimbing';
import type { World } from '../../world/World';
import { newClickIntent, performClick, resolveClick, type ClickDeps } from '../pointer/clickIntent';
import { parkClickDeps } from '../pointer/parkClicks';
import { keepMouseOut } from '../views/paneMouse';
import { HerWardrobe } from './herWardrobe';
import { seatInPark } from './parkWalks';
import type { PlayerSession } from './PlayerSession';

/** What of the game a second child's actions are made in. */
export interface ActionsHost {
  readonly world: World;
  readonly scene: Scene;
  /** The page's root: her chips are laid over her own picture in it (`PlayerHalves` says where that is). */
  readonly page: HTMLElement;
  /** The camera her picture is drawn through this frame: her own half's, or the one picture's while two share it. */
  lens(session: PlayerSession): PerspectiveCamera;
  /** The real pause: the park stands still for everybody. */
  paused(): boolean;
  /** The trees (`Game`'s system, built after this is handed over: read when asked). */
  trees(): TreeClimbing;
}

/**
 * **A second child's own actions**: what she has selected, its rainbow
 * outline, the chips over it, and her use and second-action buttons, all
 * from her own controls and all done *for her* (`players/Actor.ts`).
 *
 * Player one's are the game's own members (`Game.selection`, `actionChips`,
 * `highlights`, the router among its systems), built where they always were;
 * this is the same four things again for a child who is not player one, so
 * with one player none of it exists.
 *
 * **What she is offered** is every zone that says it serves `everyone`
 * (`interact.ts`'s `zonesFor`), asked for her, and her own pets
 * (`PetPrompt`). A subsystem not yet converted is not offered to her at all.
 *
 * Updated by her session after her line of pets (`PlayerSession.updateOwn`),
 * in the order the game runs player one's: selection, button, chips, outline.
 */
export class SessionActions {
  readonly selection: Selection;
  readonly chips: ActionChips;
  /** Undoes keeping the mouse off her chips, or null: the mouse is hers. */
  private letMouseIn: (() => void) | null = null;
  readonly highlights: Highlights;
  readonly petPrompt: PetPrompt;
  /** What her presses on the park reach (`game/pointer/clickIntent.ts`): a finger in her half, as the mouse is player one's. */
  readonly clicks: ClickDeps;
  /**
   * What has her use button before the park does, most modal first
   * (`InteractRouter`): her own panel, when she has one up
   * (`ActorScreen.takeControls`). A subsystem with a card of hers adds to it.
   */
  readonly claims: InteractClaim[];
  /** Her own clothes, in her own wardrobe in the suite (`herWardrobe.ts`). */
  private readonly wardrobe: HerWardrobe;
  private readonly router: InteractRouter;
  private readonly session: PlayerSession;
  private readonly actor: Actor;
  private readonly host: ActionsHost;
  private readonly clicked = newClickIntent();
  private readonly offered: InteractZone[] = [];
  private readonly list: InteractZone[] = [];
  private listFrame = -1;

  /**
   * Gives a second child her place in the park's list of players and her own
   * actions, in one call: `Game`'s, once she has joined.
   */
  static give(session: PlayerSession, host: ActionsHost): SessionActions {
    const actions = new SessionActions(session, seatInPark(session, host.world, host.page), host);
    session.actions = actions;
    return actions;
  }

  constructor(session: PlayerSession, actor: Actor, host: ActionsHost) {
    this.session = session;
    this.actor = actor;
    this.host = host;
    const { world } = host;
    const { player, camera, parade, tapNavigator, screen } = session;

    this.petPrompt = new PetPrompt({ player, parade });
    this.highlights = new Highlights(host.scene, {
      selected: () => this.selection.selected,
      pointedAt: () => this.selection.pointedAtSelected,
      blocked: () => this.blocked(),
    }, session.index);
    // No canvas: the pointer's look is the mouse's, and the mouse is player one's.
    this.selection = new Selection(player, camera, null, {
      zones: () => this.zones(),
      blocked: () => this.blocked(),
      walkTo: (x, y, z) => tapNavigator.navigateTo(x, y, z),
      walking: () => tapNavigator.isNavigating,
      flash: (zone) => this.highlights.flashZone(zone),
      view: () => host.lens(session),
      hides: ({ origin, direction }, reach, thing) => world.physics.hides(origin, direction, reach, thing),
      by: () => actor,
    });
    this.claims = [
      {
        // A panel of hers has her controls: her use button is the panel's.
        name: 'ownPanel',
        active: () => screen.controlsTaken,
        run: () => screen.panel?.press?.(),
        second: () => screen.panel?.second?.(),
      },
      {
        // Up a tree and looking about: her use button means "come down", as player one's does (`Game`'s claim).
        name: 'treeDescend',
        active: () => host.trees().peekingOf(player),
        run: () => host.trees().descend(player),
      },
    ];
    this.router = new InteractRouter(this.claims, this.selection);
    this.wardrobe = new HerWardrobe(session, actor, world);
    this.chips = new ActionChips(host.page, this.selection, () => host.lens(session), () => player.riding, player, undefined, () => session.hint);
    world.labels.add(this.chips);
    // Her chips are on the page, over both pictures, so her pane's own rule does not reach them: the mouse is
    // another child's, and it pressed her chip for her ("Call the lift" sent her up, from the other half).
    if (!session.devices.mouse) {
      this.letMouseIn = keepMouseOut(this.chips.element);
      this.chips.element.dataset.mouse = 'out';
    }
    session.selection = this.selection;

    this.clicks = parkClickDeps({
      world,
      player,
      camera,
      input: session.input,
      parade,
      tapNavigator,
      treeClimbing: () => host.trees(),
      selection: () => this.selection,
      tvWatch: () => null,
      view: () => host.lens(session),
      ownView: () => screen.claim !== null,
      ignored: () => this.blocked(),
      second: true,
    });
  }

  /**
   * Everything she could press this frame: the park's zones that serve every
   * child, as she finds them, and her own pets. Made once a frame.
   */
  zones(): readonly InteractZone[] {
    const { frame } = this.session.frame;
    if (frame !== this.listFrame) {
      this.listFrame = frame;
      const { list } = this;
      list.length = 0;
      for (const zone of zonesFor(this.host.world.interactZones(this.actor), this.actor, this.offered)) list.push(zone);
      // The trees are `Game`'s, not the park's: every one is every child's.
      for (const zone of this.host.trees().interactZones()) list.push(zone);
      for (const zone of this.petPrompt.zones(this.session.frame.dt)) list.push(zone);
    }
    return this.list;
  }

  /** A press of hers on the park: a finger in her own half. What it does is asked and done as player one's clicks are. */
  tap(point: TapPoint): void {
    performClick(this.clicks, point, resolveClick(this.clicks, point, false, this.clicked));
  }

  /** Once a frame, on her own frame: what she has selected, her buttons, her chips, her outline. */
  update(frame: FrameContext): void {
    this.selection.update(frame);
    // Only her map has her buttons, and it lies beside her picture: what it sent her to is used when she gets there.
    const { session } = this;
    if (session.screen.panel?.beside && !this.host.paused() && !session.wiping && !session.unseen) this.selection.arrive(frame.dt);
    this.router.update(frame);
    this.chips.update(frame);
    this.highlights.update(frame);
    this.wardrobe.update(frame.dt);
  }

  dispose(): void {
    this.wardrobe.dispose();
    this.host.world.labels.remove(this.chips);
    this.letMouseIn?.();
    this.chips.dispose();
    this.highlights.dispose();
    this.selection.dispose();
    this.session.selection = null;
  }

  /**
   * Nothing of the park is hers to select or press: the park stands still,
   * her own iris is shut, a panel of hers has her controls, or her picture is
   * not on the screen at all.
   */
  private blocked(): boolean {
    const { session } = this;
    return this.host.paused() || session.wiping || session.unseen || session.screen.controlsTaken;
  }
}
