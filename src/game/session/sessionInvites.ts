import type { Sprite, Vector3 } from 'three';
import { PLAYER_RADIUS } from '../../core/constants';
import type { FrameContext, GameSystem } from '../../core/types';
import type { LabelManager, ManagedLabel } from '../../ui/LabelManager';
import { invitesFor, PetInvites, type InviteStage } from '../../world/petInvite/invites';
import type { Actor } from '../../world/players';
import type { World } from '../../world/World';
import type { PlayerSession } from './PlayerSession';

/**
 * **A child after player one asks a pet to join her, in her own half**
 * (`world/petInvite/`): the same scene of the two of them that player one
 * has, with her own camera, her own walk, her own line of pets and her own
 * store.
 *
 * Player one's is the game's (`Game.invites`), where it always was. What the
 * game does round it for her is done here for a child who is not player one:
 *
 * - **her controls are the scene's** from the press (`holdButtons`: a panel
 *   of hers with no buttons, so her chips and rainbow are put away), and what
 *   she presses meanwhile is for nothing (`PlayerSession.readControls`);
 * - **her half is her own picture** while it plays, however close the two
 *   children stand (a camera claim on her own follow camera: `Together`
 *   splits for a claim), so the other child's picture is never taken down to
 *   the pet with hers;
 * - **the other child is somebody to look round**, as a child of the crowd
 *   who will not move is, never somebody to move; her pets walk off the
 *   floor the two stand on, as her own do;
 * - the bubble over the pet is one more label, not the only one on the page:
 *   the other child's names and chips stay up.
 *
 * One of her session's own systems, so with one player it is never made.
 */
export class SessionInvites implements GameSystem {
  readonly name = 'sessionInvites';
  readonly invites: PetInvites;
  private readonly session: PlayerSession;
  private give: (() => void) | null = null;
  private letGo: (() => void) | null = null;
  private focused = false;
  /** The scene's words over the two of them, while it has any up. */
  private bubble: Sprite | null = null;
  private readonly first: Actor;

  constructor(session: PlayerSession, world: World) {
    this.session = session;
    const { player, parade, tapNavigator, camera } = session;
    const wild = world.wildPets;
    // The page's labels, but for `solo`: hers is one half of the screen.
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
    this.first = world.players.first;
    const others = function* (): Generator<{ readonly at: Readonly<Vector3>; readonly radius: number; readonly height: number }> {
      yield* world.npcs.standingStill();
      for (const actor of world.players.all) {
        if (actor.player !== player && !actor.player.riding) yield { at: actor.player.position, radius: PLAYER_RADIUS, height: actor.player.topHeight };
      }
    };
    const stage: InviteStage = {
      scene: session.scene,
      camera,
      player,
      physics: world.physics,
      labels,
      store: session.profile.store,
      holdButtons: () => {
        this.give ??= session.screen.takeControls({});
        this.letGo ??= session.screen.claimCamera({ camera: camera.camera });
      },
      walk: (x, y, z, done) => {
        tapNavigator.cancel();
        return tapNavigator.walkFor([{ x, y, z }], () => done(), true);
      },
      stopWalk: () => tapNavigator.cancel(),
      keepOff: (floor) => {
        // Every child's pets, the other child's too: hers stroll over as readily as her own.
        for (const actor of world.players.all) actor.parade?.keepOffStage(floor);
        world.npcs.keepOffStage(floor);
        for (const one of wild) one.keepOffStage(floor);
      },
      cameraTaken: () => false,
      clear: () => world.players.all.every((actor) => actor.parade?.stageClear !== false) && world.npcs.stageClear && wild.every((one) => one.stageClear),
      people: others,
      ignore: [player.group, parade.group, world.npcs.group, ...wild.map((one) => one.root), session.heldBalloons.group, tapNavigator.group],
      welcome: (uid, at, facing) => parade.welcome(uid, at, facing),
      save: () => session.profile.autosave?.flush(),
    };
    this.invites = new PetInvites(stage);
    invitesFor(session.index, (guest) => this.invites.ask(guest));
  }

  /** The scene is playing: nothing she presses does anything. */
  get active(): boolean {
    return this.invites.active;
  }

  /** Her camera's part, before it follows her: the scene's focus while it has one. */
  aim(): void {
    const { camera } = this.session;
    const focus = this.invites.applyCamera();
    if (focus) {
      camera.setFocusOverride(focus);
      this.focused = true;
    } else if (this.focused) {
      camera.clearFocusOverride();
      this.focused = false;
    }
  }

  update({ dt, elapsed }: FrameContext): void {
    this.invites.update(dt, elapsed);
    // The scene sized its words for her camera. Every label on the page is taken to be sized for player
    // one's, and is fitted from that to each picture (`hud/viewLabels.ts`): so it is handed over as one.
    const theirs = this.first.camera?.worldUnitsPerPixel;
    if (this.bubble && theirs) this.bubble.scale.multiplyScalar(theirs / this.session.camera.worldUnitsPerPixel);
    if (this.invites.active || !this.give) return;
    // Over: her buttons and her place in the one picture are given back.
    this.give();
    this.letGo?.();
    this.give = this.letGo = null;
  }

  dispose(): void {
    invitesFor(this.session.index, null);
    this.invites.dispose();
    this.give?.();
    this.letGo?.();
  }
}
