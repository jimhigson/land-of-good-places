import type { Object3D } from 'three';
import type { TapPoint } from '../../core/input';
import type { FrameContext } from '../../core/types';
import { SPACE_GARDEN } from '../../world/spaces';
import type { PlayerSession } from './PlayerSession';
import { outsideOwnView } from './pointerViews';
import { standBeside } from './secondPlayer';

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

  /** A second child joins. Every session's frame lists them all from now on. */
  join(session: PlayerSession): void {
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

  /** The other players' controls, straight after player one's. */
  readOthers(): void {
    for (let i = 1; i < this.all.length; i += 1) this.all[i]!.readControls();
  }

  /**
   * The other players' walks for this frame, straight after player one's, on the game's `clock`.
   *
   * **No door opens for a second child yet**, so the only rooms she can be in
   * are ones she was put down in beside player one (a link into the hotel, a
   * save made indoors). Left behind in one when player one walks out, she
   * could never leave: she is put down at player one's side instead.
   */
  walkOthers(clock: FrameContext, paused: boolean, covered: boolean, realDt: number): void {
    for (let i = 1; i < this.all.length; i += 1) {
      const session = this.all[i]!;
      if (!covered && !this.first.player.riding) {
        const space = session.space;
        if (space !== SPACE_GARDEN && space !== this.first.space) standBeside(this.first, session);
      }
      session.keepTime(clock);
      session.walk(paused, covered, true, realDt);
    }
  }

  /**
   * The other players' follow cameras, after player one's. `realDt` is the
   * frame's real length; `looks` is false while the park stands still.
   */
  followOthers(realDt: number, looks: boolean): void {
    for (let i = 1; i < this.all.length; i += 1) {
      const session = this.all[i]!;
      session.lookAbout(realDt, looks, looks);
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
    this.at(point.owner)?.tapNavigator.handleTap(point);
    return true;
  }

  /** The other players, put down at player one's side: she has just been put somewhere. */
  standOthersBeside(): void {
    for (let i = 1; i < this.all.length; i += 1) standBeside(this.first, this.all[i]!);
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
