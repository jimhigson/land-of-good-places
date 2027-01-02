import { tintMarker } from '../../art/models/tapMarker';
import { gameStore } from '../../state';
import type { ActionChips, ChipNeighbours, ChipPart } from '../../ui/ActionChips';
import { FindArrows } from '../../ui/FindArrows';
import { Hud } from '../../ui/Hud';
import { ScreenControls, type ControlsExtent } from '../../ui/ScreenControls';
import { Transitions } from '../../ui/Transitions';
import type { Highlights } from '../../world/Highlights';
import { doorToward } from '../../world/doorToward';
import type { World } from '../../world/World';
import type { HoverIntent } from '../pointer/HoverIntent';
import { fingersAreHers } from '../session/deviceSplit';
import { PadsInPlay } from '../session/padsInPlay';
import { mayPause } from '../session/pauseForAll';
import { playerColour, playerColourCss } from '../session/playerColours';
import type { PlayerSession } from '../session/PlayerSession';
import type { PlayerSessions } from '../session/PlayerSessions';
import { giveWipe, takeWipe } from '../session/sessionWipe';
import type { GameViews } from '../views/GameViews';
import { keepMouseOut } from '../views/paneMouse';
import { buttonsAcross } from '../views/angledRule';
import { PlayerPanes } from '../views/PlayerPanes';
import { ViewOnly } from '../views/viewOnly';
import { addViewScope } from '../views/viewScope';
import { ownInsets, setOwnHud, setOwnPart } from './ownPart';
import { ViewLabels } from './viewLabels';

export { resolveLabels } from './viewLabels';

/** What of the game the halves are made from. `Game` is one. */
export interface HalvesHost {
  readonly sessions: PlayerSessions;
  readonly views: GameViews;
  readonly world: World;
  /** Player one's rainbow ring and its flash. */
  readonly highlights: Highlights;
  /** Where a click of the mouse would send player one. */
  readonly hoverIntent: HoverIntent;
  /** Player one's hop button, the pause and the way out. */
  readonly screenControls: ScreenControls;
  /** The whole screen's iris: every pane's waits for what it waits for. */
  readonly transitions: Transitions;
  /** Player one's action chips: the page's, over her own picture and kept inside it (`bounds`). */
  readonly actionChips: ActionChips;
  /** Both children aboard one vehicle are one full-screen picture from outside (`session/RideScreens.ts`): each is in it. */
  readonly rideScreens: { readonly shared: unknown };
}

/** One player's part of the screen. */
interface Half {
  readonly session: PlayerSession;
  readonly pane: HTMLElement;
  /** The iris over her own half. */
  readonly iris: Transitions;
  /** A second child's own purse and controller hint. Player one's are the game's, where they always were. */
  readonly hud: Hud | null;
  /** A second child's own hop button. Player one's is the game's, moved into her pane. */
  readonly controls: ScreenControls | null;
  readonly extent: { right: number; bottom: number; width: number };
  input: string;
}

/**
 * **What each of two players has to herself on the screen**: a pane over her
 * own half with her own iris, hop button and purse in it; her own name, spot
 * and outline in her own picture and not the other child's; each label over
 * the park at its own size in each half; and everything of hers in her own
 * colour (`session/playerColours.ts`).
 *
 * **Built only with two players** (`sessions.shared`), once the second has
 * joined. With one player none of this exists: no pane, no scope, no work in
 * a frame, and `#ui-root` is exactly what it was.
 *
 * What is still the whole screen's, and player one's: everything `#ui-root`
 * already held (her purse and row of buttons, her chips, the pause button,
 * the way out of a ride) and the whole-screen iris, which still carries the
 * rides, the deep links and the boot.
 */
export class PlayerHalves {
  /** The labels over the park, for each picture. */
  readonly labels: ViewLabels;
  private readonly host: HalvesHost;
  private readonly panes: PlayerPanes;
  private readonly halves: Half[] = [];
  /** What each child's chips keep clear of in one picture of them all ({@link neighboursOf}). */
  private readonly neighbours: ChipNeighbours[] = [];
  private readonly only = new ViewOnly();
  /** The badge in each half that points the way to the other child. */
  private readonly arrows: FindArrows;
  /** Whether something is over player `index`'s picture: her own iris, or the whole screen's. Made once. */
  private readonly covered = (index: number): boolean => this.host.transitions.wiping || (this.halves[index]?.session.wiping ?? false);
  private readonly removeScopes: (() => void)[] = [];
  private readonly uiRoot: HTMLElement;
  /** Whose controller is whose when one goes and comes back, and the park stopped meanwhile. */
  private readonly pads: PadsInPlay;
  /** The layout player one's corner was last written for (`GameViews.revision`). */
  private cornerAt = -1;

  constructor(host: HalvesHost, uiRoot: HTMLElement) {
    this.host = host;
    this.uiRoot = uiRoot;
    const { sessions, views, world } = host;
    this.panes = new PlayerPanes(uiRoot, sessions.all.length);
    this.labels = new ViewLabels(world.labels, sessions, views);

    for (const session of sessions.all) {
      const { index, player } = session;
      const pane = this.panes.panes[index]!;
      const colour = playerColour(index);
      const first = index === 0;

      // What she opens goes in her own pane from here on (`SessionScreen.overlay`).
      session.screen.pane = pane;
      // The mouse is one child's: it presses nothing of the other's (`views/paneMouse.ts`).
      if (!session.devices.mouse) this.removeScopes.push(keepMouseOut(pane));
      // Her own purse first, so that everything after it in the pane is over it.
      let hud: Hud | null = null;
      if (!first) {
        const holder = document.createElement('div');
        holder.className = 'pane-hud';
        // The seam's own first user: what is hers on the screen is mounted where her screen says.
        session.screen.overlay().append(holder);
        hud = new Hud(holder, session.profile.store);
      }

      // Her hop button, in her own corner. Player one's is the one the game
      // already has, so what shows it, hides it and re-skins it is unchanged.
      const extent = { right: 0, bottom: 0, width: 0 };
      const measure = (): ControlsExtent => extent;
      let controls: ScreenControls | null = null;
      // Whose corner has a pause button in it: player one's always (the page's, moved to her corner below), another
      // child's only with the glass. What is opened in her pane keeps its own cross clear of it (`ui/playerPane.css`).
      pane.dataset.pause = String(first || fingersAreHers(session.devices));
      if (first) host.screenControls.moveHop(pane, measure);
      else {
        // Her own way out of a ride and her own pause, in her own top corner.
        controls = new ScreenControls(pane, session.input, pane, measure);
        // Nothing to press in the half of a child who has none of the glass.
        controls.fingers = fingersAreHers(session.devices);
        controls.fingersPause = true;
      }

      // Her own iris, last: over everything else in her half. It waits for
      // the same warm-up the whole screen's does before it opens. (Until each
      // view is warmed by itself that request holds both pictures still for
      // the warm-up: the other child's half stops for as long.)
      const iris = new Transitions(pane);
      host.transitions.shareHoldWith(iris);
      giveWipe(session, iris);

      // Her name, her spot and the ring of her own colour.
      player.label.setAccent(colour, session.profile.store.get().player.name);
      // Two names were both "the player's", and a thing has one label: the second child's was never drawn.
      if (!first) player.label.identity.item = `player:${index}`;
      // In her own half her own name is the one that stays, when one child stands behind the other.
      world.labels.favour(player.label, index);
      tintMarker(session.tapNavigator.group, colour);
      this.only.only(session.tapNavigator.group, index);
      // A second child's own outline and chips (`SessionActions.ts`): her own picture's alone, as player one's are hers.
      if (session.actions) this.only.only(session.actions.highlights.group, index);

      this.halves.push({ session, pane, iris, hud, controls, extent, input: '' });
    }

    // Player one's alone, and so her own picture's alone: where a click would
    // send her, the rainbow round what she has selected, and her chips.
    tintMarker(host.hoverIntent.group, playerColour(0));
    this.only.only(host.hoverIntent.group, 0);
    this.only.only(host.highlights.group, 0);
    // Each child's chips are her own from here on: both stand at one thing, each in her colour, and in one
    // picture of them both a second child's row keeps clear of player one's (`ActionChips.share`).
    for (const { index, actions } of sessions.all) {
      if (index === 0) host.actionChips.share(0, sessions.at(1)?.actions?.chips ?? null);
      else actions?.chips.share(index, host.actionChips);
    }

    // The way to the other child. Each door is its own building's: nothing here knows where one is.
    this.arrows = new FindArrows(sessions.all, this.panes.panes, views, {
      wayOut: (space) => world.buildingOf(space)?.wayOut() ?? null,
      doorToward,
    });

    host.screenControls.fingersPause = true;
    uiRoot.style.setProperty('--own-corner-colour', playerColourCss(0));
    this.pads = new PadsInPlay(sessions, uiRoot);
    this.removeScopes.push(addViewScope(this.only), addViewScope(this.labels));
    this.place();
  }

  /**
   * Once a frame, after everything has moved and every follow camera with it:
   * the panes where the pictures are, each child's own buttons, and which
   * labels each picture draws. `dt` is the frame's real length.
   */
  frame(dt: number): void {
    this.update();
    this.labels.resolve(dt);
  }

  private update(): void {
    this.place();
    const paused = gameStore.get().paused;
    for (let i = 0; i < this.halves.length; i += 1) {
      const half = this.halves[i]!;
      const { session, hud, controls } = half;
      if (hud) hud.setGamepadConnected(session.input.gamepadConnected);
      if (controls) {
        // Nothing to hop while something has her, while the park stands still, behind her own shut iris or under a panel that has her buttons.
        controls.setVisible(!paused && !session.player.riding && !session.wiping && !session.screen.controlsTaken && this.panes.shown(i));
        controls.setJetpackAvailable(session.player.canFlyHere);
        // Her way off a ride that has her picture: it presses her own `cancel`, as B and Backspace do.
        const { claim } = session.screen;
        controls.setLeave(claim !== null && claim.vehicle !== undefined && this.panes.shown(i));
        // Her pause is everybody's (Jim: *"only the real pause button stops both"*): Escape, her pad's, or the button in her corner.
        // The button is shown here; the press itself, from any of the three, is heard once, by her own menus
        // (`menus/PlayerMenus.ts`, `realPause`), which also say on the card who stopped the park.
        const pausable = mayPause(session, this.host.screenControls.pausable) && this.panes.shown(i);
        controls.setPause(pausable ? paused : null);
      }
      // Which keycaps her own pane shows: her own device's, and none for a mouse (`ui/useKey.ts`).
      const input = session.hint;
      if (input !== half.input) {
        half.input = input;
        half.pane.dataset.input = input;
      }
    }
    // After each child's own pause: a press that carried the park on is not heard twice.
    this.pads.update();
    this.arrows.update(this.covered);
  }

  /** A second child's own row of buttons and purse, or null: player one's are the game's. */
  hudOf(index: number): Hud | null {
    return this.halves[index]?.hud ?? null;
  }

  /** The iris over player `index`'s half, for whoever must know it is there (a check, a developer's console). */
  irisOf(index: number): Transitions | null {
    return this.halves[index]?.iris ?? null;
  }

  /** Is `target` a hop button, anybody's: the button that is held to work it (`PointerControlsOptions.holds`)? */
  holds(target: EventTarget | null): boolean {
    if (this.host.screenControls.isHeldButton(target)) return true;
    for (const { controls } of this.halves) if (controls?.isHeldButton(target)) return true;
    return false;
  }

  dispose(): void {
    this.host.screenControls.fingersPause = false;
    this.pads.dispose();
    this.uiRoot.style.removeProperty('--own-corner-right');
    this.uiRoot.style.removeProperty('--own-corner-top');
    this.uiRoot.style.removeProperty('--own-corner-colour');
    setOwnPart(this.uiRoot, null);
    setOwnHud(this.uiRoot, null);
    for (const remove of this.removeScopes) remove();
    for (const { session, iris, hud, controls } of this.halves) {
      takeWipe(session);
      session.screen.pane = null;
      session.unseen = false;
      iris.dispose();
      hud?.dispose();
      controls?.dispose();
    }
    this.arrows.dispose();
    this.host.highlights.view = undefined;
    this.host.actionChips.bounds = null;
    this.host.actionChips.part = null;
    this.host.actionChips.menuAt = null;
    this.host.actionChips.neighbours = null;
    this.host.actionChips.share(null, null);
    for (const { session } of this.halves) session.actions?.chips.share(null, null);
    this.panes.dispose();
  }

  /** Which corner of her own part player one's purse and buttons are in. */
  private readonly hudAt = { right: false, down: false, across: 3 };
  /** How they were when the chips last measured them. */
  private hudWas = -1;
  private readonly chipParts: ChipPart[] = [];

  /** Child `index`'s part of a screen whose line lies at `angle`, as her chips want it. */
  private chipPart(index: number, angle: number): ChipPart {
    const home = this.panes.rect(index);
    const part = (this.chipParts[index] ??= { home, wayX: 0, wayY: 0 });
    const to = index === 0 ? -1 : 1;
    part.home = home;
    part.wayX = to * Math.cos(angle);
    part.wayY = to * Math.sin(angle);
    return part;
  }

  /**
   * What child `index`'s chips keep clear of in one picture of everybody: the
   * other children, and the rows of the children before her (so that two rows
   * are never each stepping round the other). Made once, and again only when
   * a child's chips are made.
   */
  private neighboursOf(index: number): ChipNeighbours {
    const { sessions, actionChips } = this.host;
    const kept = this.neighbours[index];
    let same = kept !== undefined;
    let before = 0;
    for (let i = 0; i < index; i += 1) {
      const chips = i === 0 ? actionChips : sessions.all[i]!.actions?.chips;
      if (!chips) continue;
      if (kept?.rows[before] !== chips) same = false;
      before += 1;
    }
    if (kept && same && kept.rows.length === before) return kept;
    const rows: ActionChips[] = [];
    for (let i = 0; i < index; i += 1) {
      const chips = i === 0 ? actionChips : sessions.all[i]!.actions?.chips;
      if (chips) rows.push(chips);
    }
    const players = sessions.all.filter((session) => session.index !== index).map((session) => session.player);
    return (this.neighbours[index] = { players, rows });
  }

  /** Every pane where its picture is, and each hop button told how big its corner is. Free unless the layout changed. */
  private place(): void {
    const { views } = this.host;
    this.panes.place(views);
    if (views.revision !== this.cornerAt) {
      this.cornerAt = views.revision;
      // Player one's pause and way out are the page's still: put in the top right corner of her own part of it.
      const own = this.panes.rect(0);
      // An angled screen's panes do not cover it between them: its right edge is the screen's own.
      const { screen } = views.panes;
      let right = screen ? screen.x + screen.width : 0;
      for (const rect of views.panes.views) right = Math.max(right, rect.x + rect.width);
      // In one picture of them both, beside a child with no buttons on the screen, the screen's own corner is free: hers is that.
      const hers = this.panes.shown(0) && !(views.joined && !this.halves.some(({ controls }) => controls?.shown));
      this.uiRoot.style.setProperty('--own-corner-right', `${hers ? Math.max(0, right - own.x - own.width) : 0}px`);
      this.uiRoot.style.setProperty('--own-corner-top', `${hers ? own.y : 0}px`);
      // What takes her presses over the whole page (the stall keeper's talk) keeps to her own picture: a finger in the other half is the other child's.
      const part = ownInsets(own, views.panes.views, this.panes.shown(0) && !views.joined, screen);
      setOwnPart(this.uiRoot, part);
      // Where the split can be angled her purse and her row of buttons go to her own corner of the display with her part:
      // on an angled screen, and on a straight one too, where she may have the right-hand half or the lower.
      const corner = views.angled?.regions[0].corner ?? -1;
      const hud = views.angle !== null && this.panes.shown(0) && !views.joined;
      const { hudAt } = this;
      hudAt.right = corner >= 0 ? corner === 1 || corner === 2 : own.x > 0;
      hudAt.down = corner >= 0 ? corner >= 2 : own.y > 0;
      hudAt.across = buttonsAcross(own.width, hudAt.down);
      setOwnHud(this.uiRoot, hud ? part : null, hudAt.right, hudAt.down, hudAt.across);
    }
    for (let i = 0; i < this.halves.length; i += 1) {
      const { extent } = this.halves[i]!;
      const rect = this.panes.rect(i);
      extent.right = rect.x + rect.width;
      extent.bottom = rect.y + rect.height;
      extent.width = rect.width;
    }
    // Each child's chips keep to her own picture: placed in it, and never over the line into the other child's.
    // In one picture of them both each has the whole of it, as with one player; so has her rainbow.
    const { labels } = this.host.world;
    for (let i = 0; i < this.halves.length; i += 1) {
      const { session } = this.halves[i]!;
      const shown = this.panes.shown(i);
      const own = shown && !views.joined;
      const chips = i === 0 ? this.host.actionChips : session.actions?.chips;
      const highlights = i === 0 ? this.host.highlights : session.actions?.highlights;
      if (chips) {
        // On an angled screen her picture is laid over the whole of it: the row is over its thing in that, and on her side of the line.
        const angled = own ? views.angled : null;
        chips.bounds = own ? (angled ? views.at(i).rect : this.panes.rect(i)) : null;
        chips.part = angled ? this.chipPart(i, angled.angle) : null;
        if (i === 0) {
          const { hudAt } = this;
          chips.menuAt = own && views.angle ? hudAt : null;
          // Her buttons go to another corner, or beside her pause button when that comes: the chips keep clear of where they are now.
          const at = (chips.menuAt ? 1 : 0) + (hudAt.right ? 2 : 0) + (hudAt.down ? 4 : 0) + (hudAt.across << 3) + (this.host.screenControls.pausable ? 32 : 0) + (views.angled ? 64 : 0);
          if (at !== this.hudWas) {
            this.hudWas = at;
            chips.menuMoved();
          }
        }
        // One picture of both on one ride: each child's chips on her own side of it, as her half would be.
        chips.rideHome = this.host.rideScreens.shared === null ? 0.5 : (i + 0.5) / this.halves.length;
        // In one picture a second child's chips for the very thing player one's are up for are drawn as well, clear of hers (`ActionChips.share`).
        if (i > 0) chips.beside = own ? null : this.host.actionChips;
        // One picture of them both: a row at the foot is at the foot of her own side of it.
        chips.home = shown && views.joined ? this.panes.rect(i) : null;
        labels.only(chips, own ? i : 0);
        // Each child's chips are her own, over whatever both have selected; and in one picture of them
        // both her row is laid clear of the other child and of the other child's row (`ActionChips.neighbours`).
        chips.identity.owner = i;
        chips.neighbours = shown && views.joined ? this.neighboursOf(i) : null;
      }
      if (highlights) highlights.view = own ? i : undefined;
      // Her picture is not on the screen at all: nothing is offered to her (`SessionActions`).
      // The one picture of both children on one ride is hers too, pane or no pane.
      session.unseen = !shown && this.host.rideScreens.shared === null;
    }
  }
}
