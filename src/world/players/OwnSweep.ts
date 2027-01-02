import { Vector3, type PerspectiveCamera } from 'three';
import { smoothstep } from '../../core/mathUtils';
import { EYE_SWEEP_SECONDS, HIDE_HER_WITHIN, RideGlide } from '../../core/rideGlide';
import type { Actor } from './Actor';

/**
 * **One child's own view moving into a first-person shot and out of it, in
 * her own half**: what `Game.sweepView` does for the whole screen with one
 * player (Jim, 19 Dec 2026: *"everywhere else we go to first person should
 * transition"*), for each child of two. The same glide ({@link RideGlide}),
 * the same time, and she is hidden near the same eye.
 *
 * It holds a claim on her picture only while it moves. Whatever the view was
 * going to claims it for itself when the move is over ({@link into}'s
 * `there`), and on the way home her follow camera simply has it back.
 *
 * It cuts, as one player's does, behind her own iris, and for a stand-in with
 * no camera or no screen (a check).
 */
export class OwnSweep {
  private readonly actor: Actor;
  private readonly glide = new RideGlide();
  private readonly eyeAt = new Vector3();
  private letGo: (() => void) | null = null;
  private to: PerspectiveCamera | null = null;
  private there: (() => void) | null = null;
  private for = 0;

  constructor(actor: Actor) {
    this.actor = actor;
  }

  /** From her follow camera into `eye`, then `there`, which claims her picture for it. */
  into(eye: PerspectiveCamera, there: () => void): void {
    const { camera, screen, player } = this.actor;
    if (!camera || !screen || screen.wiping) {
      this.stop();
      player.group.visible = false;
      there();
      return;
    }
    this.begin(this.letGo ? this.glide.camera : camera.camera, eye, there);
  }

  /** Out of `eye`, or out of a move into it that had not got there, to her follow camera. `cut`: she has been put somewhere else. */
  outOf(eye: PerspectiveCamera, cut = false): void {
    const { camera, screen, player } = this.actor;
    const from = this.letGo ? this.glide.camera : eye;
    if (!camera || !screen || screen.wiping || cut) {
      this.stop();
      player.group.visible = true;
      return;
    }
    eye.getWorldPosition(this.eyeAt);
    // Settled on her where she is, so that the move heads somewhere still (`Game.sweepView`).
    camera.snapToPlayer(player.position);
    this.begin(from, null, null);
  }

  private begin(from: PerspectiveCamera, to: PerspectiveCamera | null, there: (() => void) | null): void {
    this.glide.start(from, this.actor.player.position);
    this.to = to;
    this.there = there;
    this.for = 0;
    this.letGo ??= this.actor.screen!.claimCamera({ camera: this.glide.camera });
    this.update(0);
  }

  /** A frame on, `dt` seconds. */
  update(dt: number): void {
    if (!this.letGo) return;
    const { player, camera } = this.actor;
    const own = camera!.camera;
    this.for += dt;
    const k = smoothstep(0, 1, this.for / EYE_SWEEP_SECONDS);
    const { glide, to } = this;
    glide.blend(to ?? own, player.position, k);
    // As wide as her picture is, whatever shape the shot it goes to has yet.
    if (glide.camera.aspect !== own.aspect) {
      glide.camera.aspect = own.aspect;
      glide.camera.updateProjectionMatrix();
    }
    to?.getWorldPosition(this.eyeAt);
    player.group.visible = glide.camera.position.distanceTo(this.eyeAt) > HIDE_HER_WITHIN;
    if (k < 1) return;
    player.group.visible = to === null;
    const { there } = this;
    // The shot's own claim first, so that her picture is never her follow camera's for a frame between.
    this.there = null;
    there?.();
    this.stop();
  }

  /** She has been put somewhere else: no more of a move that was going, and she is drawn. */
  cut(): void {
    if (!this.letGo) return;
    this.stop();
    this.actor.player.group.visible = true;
  }

  /** Her picture given back where it is. */
  private stop(): void {
    this.letGo?.();
    this.letGo = null;
    this.to = null;
    this.there = null;
  }
}
