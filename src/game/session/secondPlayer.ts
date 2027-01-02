import { Vector3, type Scene } from 'three';
import { InputSystem, type InputSystemOptions } from '../../core/input';
import { IsoCamera } from '../../core/IsoCamera';
import { Player } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { SaveSystem } from '../../SaveSystem';
import { guestProfile, type PlayerProfile } from '../../state/profile';
import { activeSlot, SAVE_SLOTS, type SaveSlot } from '../../state/slots';
import type { NavGrid } from '../../world/NavGrid';
import type { RouteScheduler } from '../../world/routeScheduler';
import type { SpaceTransitionControls } from '../../world/SpaceManager';
import { playBoundsAt } from '../../world/spaceBounds';
import { besideSpot } from './besideSpot';
import type { PlayerDevices } from './deviceSplit';
import { dressGuest } from './guestLook';
import { PlayerSession } from './PlayerSession';
import { doorControlsFor } from './sessionDoors';

/** One player's part of the machine, as her controls are made from it. */
export function controlsOptions(devices: PlayerDevices): Pick<InputSystemOptions, 'keyboard' | 'mouse' | 'gamepad'> {
  return { keyboard: devices.keyboard, mouse: devices.mouse, gamepad: devices.gamepad };
}

/** A slot that is not the page's own, for a guest: player one's game is never hers to write. */
function guestSlot(): SaveSlot {
  const page = activeSlot();
  return SAVE_SLOTS.find((slot) => slot !== page) ?? SAVE_SLOTS[1];
}

/**
 * A guest with a look of her own and nothing else: no save is read for her
 * and none is written. Until the start screen lets her pick her saved
 * character, this is who a second child is.
 */
export function defaultGuest(): PlayerProfile {
  const profile = guestProfile(guestSlot());
  dressGuest(profile.store);
  return profile;
}

/** What a second player is made in. */
export interface SecondPlayerHost {
  /** Player one's session: she shares its hardware and is put down beside her. */
  readonly first: PlayerSession;
  readonly devices: PlayerDevices;
  readonly physics: Physics;
  readonly scene: Scene;
  readonly navGrid: NavGrid;
  readonly routes: RouteScheduler;
  readonly visibleCeiling: () => number;
  /**
   * Puts her in the park: its ground under her, her name among its labels, and
   * every building told of her, with the controls its doors move her by
   * (`World.attachVisitor`).
   */
  readonly attach: (player: Player, controls: SpaceTransitionControls) => void;
  /** Whose she is. {@link defaultGuest} when absent. */
  readonly profile?: PlayerProfile;
  /** More ways of asking than her devices: a check's script, a player on another machine. */
  readonly sources?: InputSystemOptions['sources'];
}

/**
 * **A second child, on foot, beside player one**: controls of her own on the
 * hardware player one's read, a camera of her own, a body of her own, and a
 * session round them.
 */
export function makeSecondPlayer(host: SecondPlayerHost): PlayerSession {
  const { first } = host;
  const profile = host.profile ?? defaultGuest();
  const input = new InputSystem({ devices: first.input.devices, ...controlsOptions(host.devices), ...(host.sources ? { sources: host.sources } : {}) });
  const camera = new IsoCamera();
  const player = new Player(host.physics, camera, first.player.position, profile.store);
  player.group.name = 'player-2';
  host.scene.add(player.group);
  // Before her session: her line is built over the ground the park gives her
  // here. Her doors ask for the session when one is walked through, by when
  // there is one.
  let made: PlayerSession | null = null;
  host.attach(player, doorControlsFor(() => made!));
  const session = new PlayerSession({
    index: 1,
    profile,
    devices: host.devices,
    input,
    camera,
    player,
    physics: host.physics,
    scene: host.scene,
    navGrid: host.navGrid,
    routes: host.routes,
    visibleCeiling: host.visibleCeiling,
  });
  made = session;
  standBeside(first, session);
  return session;
}

/**
 * What the sessions ask of the park about a second child and its buildings
 * (`World`): whether she may be left in a space without player one, and that
 * she has been taken out of whatever room she was in.
 */
export interface SessionPark {
  visitorServedIn(space: string): boolean;
  releaseVisitor(player: Player): void;
}

/**
 * Puts `second` down at `first`'s side and inside the space she is in
 * ({@link besideSpot}), facing as she faces, with her camera on her. The
 * building she was in, if any, is told she has gone (`park`): it is not one
 * of its doors that takes her.
 */
export function standBeside(first: PlayerSession, second: PlayerSession, park: SessionPark | null = null): void {
  park?.releaseVisitor(second.player);
  const { position } = first.player;
  const spot = besideSpot(position, first.camera.right, playBoundsAt(position.x, position.z));
  second.player.teleportTo(spot.x, position.y, spot.z, first.player.facing);
  second.camera.snapToPlayer(second.player.position);
}

/** How far behind player one's autosave hers beats, so the two are never written in the same gap between frames (`SaveSystem.start`). */
export const SECOND_SAVE_DELAY_MS = 2500;

/**
 * **A second child's own autosave**: her store, her flags and where she is
 * standing, into her own slot and no other (`SaveSystem`, "One per child").
 * For a child who chose a saved character or made one; a guest nobody chose
 * for has none. `parkCanSave` is the park's part of "not now" (a mini-game, a
 * wipe between spaces); her own part is her riding.
 */
export function secondPlayerSave(session: PlayerSession, parkCanSave: () => boolean): SaveSystem {
  const feet = new Vector3();
  const { player } = session;
  return new SaveSystem(
    {
      // In the air, the spot she will come down on: a save is somewhere to stand.
      position: () => player.feetSurfaceAt(feet),
      facing: () => player.facing,
      canSave: () => parkCanSave() && !player.riding,
    },
    session.profile,
  );
}
