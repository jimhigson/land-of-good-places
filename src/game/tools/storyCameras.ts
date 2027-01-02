import type { Physics } from '../../physics/Physics';
import type { Library } from '../../world/library/Library';
import { StoryCamera, type StoryCameraLibrary } from '../../world/library/storyCamera';
import type { ParkPlayers } from '../../world/players';
import type { PlayerSessions } from '../session/PlayerSessions';

/**
 * **Story time from her own cushion, for a child who is not player one**
 * (`world/library/storyCamera.ts`): the moment she sits, her own camera
 * comes down behind her shoulder to the owl's chair, in her own half, and
 * goes home when the story ends or she gets up. Player one's is the game's
 * own, where it always was (`Game.storyCamera`).
 *
 * One `StoryCamera` a child, made the first time she sits, asked of the
 * library as she is in it (`Library.isInside`, `Library.seatedFor`). Her
 * picture is her own while it holds, however close the other child sits.
 * Nothing with one player.
 */
export class StoryCameras {
  private readonly sessions: PlayerSessions;
  private readonly players: ParkPlayers;
  private readonly library: Library;
  private readonly physics: Physics;
  private readonly cameras: (StoryCamera | undefined)[] = [];
  /** Her camera's focus is the shot's. */
  private readonly holding: boolean[] = [];

  constructor(sessions: PlayerSessions, players: ParkPlayers, library: Library, physics: Physics) {
    this.sessions = sessions;
    this.players = players;
    this.library = library;
    this.physics = physics;
  }

  /** Once a frame, before her camera follows her: the shot is wanted or not, and her camera is the shot's or her own. */
  update(dt: number): void {
    const { all } = this.sessions;
    for (let i = 1; i < all.length; i += 1) {
      const session = all[i]!;
      const actor = this.players.at(i);
      if (!actor) continue;
      let shot = this.cameras[i];
      if (!shot) {
        if (!this.library.seatedFor(actor)) continue;
        shot = this.cameras[i] = new StoryCamera(this.seenBy(i), this.physics, session.camera, session.player);
      }
      const claim = shot.apply(session.camera, session.player, dt);
      if (claim) {
        session.camera.setFocusOverride(claim);
        if (!this.holding[i]) session.screen.ownShot = true;
        this.holding[i] = true;
      } else if (this.holding[i]) {
        this.holding[i] = false;
        session.camera.clearFocusOverride();
        session.screen.ownShot = false;
      }
    }
  }

  /** The library as the child of that number is in it: what "she" means to her own story camera. */
  private seenBy(index: number): StoryCameraLibrary {
    const { library, players } = this;
    return {
      get roomRoot() {
        return library.roomRoot;
      },
      get playerIsInside() {
        const actor = players.at(index);
        return actor !== null && library.isInside(actor.player);
      },
      get playerIsSeated() {
        const actor = players.at(index);
        return actor !== null && library.seatedFor(actor);
      },
      get storyPhase() {
        return library.storyPhase;
      },
      get storyBook() {
        return library.storyBook;
      },
      get owl() {
        return library.owl;
      },
      get children() {
        return library.children;
      },
      furniture: (id) => library.furniture(id),
    };
  }
}
