import type { Object3D, PerspectiveCamera } from 'three';
import type { CameraClaim } from '../../world/players/Actor';
import { wholePicture } from '../views/screenClaims';
import type { TapPoint } from '../../core/input';
import type { FrameContext } from '../../core/types';
import { SPACE_GARDEN } from '../../world/spaces';
import { fingersAreHers } from './deviceSplit';
import type { PlayerSession } from './PlayerSession';
import { outsideOwnView } from './pointerViews';
import { standBeside, type SessionPark } from './secondPlayer';
import { doorWipe } from './sessionDoors';
import type { Transitions } from '../../ui/Transitions';
import type { SessionWipe } from './PlayerSession';

/** How long a link has to put player one where it is going, seconds; and how long she has stood there before the others are brought. */
const LINK_WAIT = 12;
const LINK_SETTLE = 0.5;
/** Further from her than this, metres, another child has been left behind by the link. */
const LINK_APART = 6;

/**
 * **The local players, player one first.** One, unless a second has joined.
 *
 * The game runs player one's frame itself, where it always did. What a second
 * player needs at each of those moments is asked here, and each is a loop
 * over nobody while there is one player.
 */
export class PlayerSessions {
  /** Every local player's session, in the order their controls are read each frame. */
  readonly all: PlayerSession[];
  /** The park's buildings, as a second child's doors need them. Null until one has joined a park that has them. */
  private park: SessionPark | null = null;
  /** A link is putting player one somewhere ({@link followFirst}): seconds left to wait for her, and how long she has been there. */
  private linkedFor = 0;
  private thereFor = 0;
  /** Where player one stood when the link began: she is "there" in the park once she is somewhere else. */
  private readonly linkedFrom = { x: 0, z: 0 };

  constructor(first: PlayerSession) {
    this.all = [first];
  }

  /** Player one's. */
  get first(): PlayerSession {
    return this.all[0]!;
  }

  /** Whether more than one child is playing. */
  get shared(): boolean {
    return this.all.length > 1;
  }

  /** The session of player `index`, or null for nobody. */
  at(index: number): PlayerSession | null {
    return this.all[index] ?? null;
  }

  /** Whether a finger that lands in player `index`'s picture is hers (`deviceSplit.ts`). With one player, always. */
  fingersOf(index: number): boolean {
    const session = this.all[index];
    return session === undefined || fingersAreHers(session.devices);
  }

  /** A second child joins, in `park`. Every session's frame lists them all from now on. */
  join(session: PlayerSession, park: SessionPark | null = null): void {
    this.park = park;
    this.all.push(session);
    for (const one of this.all) one.frame.players = this.all;
  }

  /**
   * **How fast the world may run for a tapped journey**: as fast as player
   * one's navigator asks, while she has the park to herself. With two, a long
   * tapped walk is a real-time run (Jim, 1 Jan 2027: *"She runs there at
   * normal speed. Nothing speeds up."*), so nothing is asked of the clock.
   */
  journeyTimeScale(): number {
    return this.shared ? 1 : this.first.tapNavigator.timeScale;
  }

  /** The iris one of player one's own doors closes: her half's when she has one, else `whole`, the whole screen's ({@link doorWipe}). */
  doorWipe(whole: Transitions): SessionWipe {
    return doorWipe(this.first, whole);
  }

  /**
   * **A developer's link is for everybody playing**: it puts player one in a
   * room (`/penguin-house?at=top`, `/library`, `/castle`), through her iris,
   * or somewhere else in the park (`/statue`, `/map?pos=`), and each other
   * child is put down at her side once she is there, in place of being left
   * at the gate. A building with a way of its own of bringing the others (the
   * hotel's, by its lift) has done so by then, her iris up. A link that puts
   * her on a ride leaves the others where they are: a ride is one child's.
   */
  followFirst(): void {
    this.linkedFor = LINK_WAIT;
    this.thereFor = 0;
    const { position } = this.first.player;
    this.linkedFrom.x = position.x;
    this.linkedFrom.z = position.z;
  }

  /** {@link followFirst}, a frame on. */
  private followLink(realDt: number): void {
    this.linkedFor -= realDt;
    const { first } = this;
    const space = first.space;
    const { x, z } = first.player.position;
    const moved = space !== SPACE_GARDEN || Math.hypot(x - this.linkedFrom.x, z - this.linkedFrom.z) > LINK_APART;
    const there = moved && !first.wiping && !first.player.riding;
    this.thereFor = there ? this.thereFor + realDt : 0;
    if (this.thereFor < LINK_SETTLE) return;
    this.linkedFor = 0;
    for (let i = 1; i < this.all.length; i += 1) {
      const session = this.all[i]!;
      if (session.wiping || session.player.riding) continue;
      const hers = session.player.position;
      if (session.space !== space || Math.hypot(hers.x - x, hers.z - z) > LINK_APART) standBeside(first, session, this.park);
    }
  }

  /** The other players' controls, straight after player one's. */
  readOthers(): void {
    for (let i = 1; i < this.all.length; i += 1) this.all[i]!.readControls();
  }

  /**
   * The other players' walks for this frame, straight after player one's, on the game's `clock`.
   * `covered` is the whole screen's iris. Each child also stops for her own
   * half's ({@link PlayerSession.wiping}), and never for player one's: one
   * child's door does not stop the other's walk.
   *
   * **A building that serves every child** (`World.visitorServedIn`) lets her
   * in and out by its own doors, so she is left in its rooms. In any other
   * room she can only have been put down beside player one (a link into it, a
   * save made indoors), and left behind there when player one walks out she
   * could never leave: she is put down at player one's side instead.
   */
  walkOthers(clock: FrameContext, paused: boolean, covered: boolean, realDt: number): void {
    const { park } = this;
    if (this.linkedFor > 0 && !covered) this.followLink(realDt);
    for (let i = 1; i < this.all.length; i += 1) {
      const session = this.all[i]!;
      const hers = covered || session.wiping;
      if (!hers && !this.first.wiping && !this.first.player.riding) {
        const space = session.space;
        if (space !== SPACE_GARDEN && space !== this.first.space && !(park !== null && park.visitorServedIn(space))) {
          standBeside(this.first, session, park);
        }
      }
      session.keepTime(clock);
      session.walk(paused, hers, true, realDt);
    }
  }

  /**
   * The other players' follow cameras, after player one's. `realDt` is the
   * frame's real length; `looks` is false while the park stands still.
   */
  followOthers(realDt: number, looks: boolean): void {
    for (let i = 1; i < this.all.length; i += 1) {
      const session = this.all[i]!;
      // Not behind a camera that is not her follow camera: it would move unseen.
      session.lookAbout(realDt, looks && !session.screen.claim, looks && !session.screen.claim);
      session.follow();
    }
  }

  /**
   * A tap that is not player one's to act on, dealt with: another child's is
   * her own tapped walk, and the mouse over another child's half is nothing
   * at all. False for player one's own, and always with one player.
   */
  takesTap(point: TapPoint): boolean {
    if (!this.shared) return false;
    if (point.owner === 0) return outsideOwnView(point);
    const session = this.at(point.owner);
    // Her own press on the park, asked and done as player one's are; a child with no actions of her own only walks.
    if (session?.actions) session.actions.tap(point);
    else session?.tapNavigator.handleTap(point);
    return true;
  }

  private readonly claims: (CameraClaim | null)[] = [];

  /**
   * **The camera that has the whole screen by the children's own claims**
   * (`ActorScreen.claimCamera`), or null: every child in the same vehicle, or
   * a claim that is for everybody (`views/screenClaims.ts` has the rule).
   */
  wholeCamera(): PerspectiveCamera | null {
    const { claims, all } = this;
    claims.length = all.length;
    let any = false;
    for (let i = 0; i < all.length; i += 1) any = (claims[i] = all[i]!.screen.claim) !== null || any;
    return any ? wholePicture(claims) : null;
  }

  /**
   * What player `index`'s picture is drawn through in place of her follow
   * camera, by her own claim: the whole screen's camera if there is one,
   * else her claim's, else null.
   */
  pictureOf(index: number): PerspectiveCamera | null {
    return this.wholeCamera() ?? this.all[index]?.screen.claim?.camera ?? null;
  }

  /** The other players, put down at player one's side: she has just been put somewhere. */
  standOthersBeside(): void {
    for (let i = 1; i < this.all.length; i += 1) standBeside(this.first, this.all[i]!, this.park);
  }

  /** The other players' cameras put straight on them: each is about to be given a picture of her own. */
  lookAtOthers(): void {
    for (let i = 1; i < this.all.length; i += 1) this.all[i]!.camera.snapToPlayer(this.all[i]!.player.position);
  }

  /** Whether every other player is within `reach` metres of player one, over the ground. */
  near(reach: number): boolean {
    const { x, z } = this.first.player.position;
    for (let i = 1; i < this.all.length; i += 1) {
      const other = this.all[i]!.player.position;
      if (Math.hypot(other.x - x, other.z - z) > reach) return false;
    }
    return true;
  }

  /** What is the other players' own, after the world and the game's systems have moved. */
  updateOthers(): void {
    for (let i = 1; i < this.all.length; i += 1) this.all[i]!.updateOwn();
  }

  /** The other players' balloons, each as her own picture's camera sees them. */
  holdOthersBalloons(): void {
    for (let i = 1; i < this.all.length; i += 1) {
      const session = this.all[i]!;
      session.holdBalloons(session.view?.camera ?? session.camera.camera);
    }
  }

  /** What of the other players comes and goes with them in the scene: for a cover's warm-up, never asked in a frame she sees. */
  othersDrawn(): Object3D[] {
    const drawn: Object3D[] = [];
    for (let i = 1; i < this.all.length; i += 1) {
      const { player, parade, heldBalloons, tapNavigator } = this.all[i]!;
      drawn.push(player.group, parade.group, heldBalloons.group, tapNavigator.markerRoot);
    }
    return drawn;
  }

  /** Each player as a developer's `?perf=1` reads her: where she is, what her camera follows, what she plays with. */
  report(): readonly Record<string, unknown>[] {
    const round = (n: number): number => Math.round(n * 100) / 100;
    return this.all.map(({ player, camera, devices, profile }) => ({
      // Whose character she is: her name, and the saved game she is written to.
      name: profile.store.get().player.name,
      slot: profile.slot,
      at: [round(player.position.x), round(player.position.y), round(player.position.z)],
      looksAt: [round(camera.focusPoint.x), round(camera.focusPoint.y), round(camera.focusPoint.z)],
      // Whether something has her (a ride, the cat bus) or she is under her own controls.
      riding: player.riding,
      devices,
    }));
  }

  /** The other players start listening to their devices. */
  attachOthers(): void {
    for (let i = 1; i < this.all.length; i += 1) this.all[i]!.input.attach();
  }

  detachOthers(): void {
    for (let i = 1; i < this.all.length; i += 1) this.all[i]!.input.detach();
  }

  /** Every session the game did not make out of its own members. */
  disposeOthers(): void {
    for (let i = 1; i < this.all.length; i += 1) this.all[i]!.dispose();
    this.all.length = 1;
  }
}
