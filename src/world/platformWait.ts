import type { IsoCamera } from '../core/IsoCamera';
import type { Player } from '../entities/Player';
import { SpeechBubble } from '../ui/SpeechBubble';

/** What a ride with a platform answers {@link PlatformWait}, once a frame. */
export interface PlatformWaitRide {
  /** Is she, on foot, standing on one of this ride's platforms? */
  onPlatform(player: Player): boolean;
  /** Board her now if the vehicle can take her from where she stands; true if she is aboard. */
  tryBoard(): boolean;
}

/**
 * **Waiting on a platform: walk on, and the ride takes her when it comes.**
 *
 * Jim, 17 Dec 2026: *"at both the sky ride and the train station, just
 * entering the platform should be enough to enter a waiting mode, and when
 * the vehicle arrives, riding it should be automatic, but walking away
 * cancels this mode"*, and *"no explicit ride button to press now"*.
 *
 * The one owner of that rule, for every ride with a platform. The ride
 * answers two questions each frame and this decides the rest:
 *
 * - **Arming.** She starts waiting when she *walks onto* the platform: on
 *   foot, on it this frame, not on it the frame before. Being set down there
 *   by the ride itself does not arm it — a ride that arms on its own put-down
 *   would take her straight back round the next time it came in. To ride
 *   again she walks off and back on.
 * - **Boarding.** While she waits, each frame asks the ride to board her
 *   ({@link PlatformWaitRide.tryBoard}); the ride says no until its vehicle
 *   is in and has a seat, and yes once she is aboard.
 * - **Cancelling.** Walking off the platform ends the wait, and nothing
 *   happens.
 *
 * While she waits, a bubble over her says so ("Waiting for the train…").
 * It is a status, never a button. It is a {@link SpeechBubble} — the TEXT
 * RULE's size, scaled with the screen like every label — registered as
 * `speech` on her own item, so it stands in for her name pill (one label per
 * item, `ui/LabelManager.ts`) rather than stacking over it. Not
 * `actionFeedback`: a wait can last a lap, and only a label gone within
 * seconds may cover a chip (`docs/design/LABELS.md`, rule 5). The owner of
 * the park's `LabelManager` registers {@link label}.
 */
export class PlatformWait {
  /** Her "Waiting for …" bubble — register it with the park's `LabelManager`. */
  readonly label: SpeechBubble;
  private readonly text: string;
  private readonly camera: IsoCamera;
  private player: Player | null = null;
  private waitingNow = false;
  /**
   * Whether she was on the platform (or riding) last frame: arming is the
   * step *onto* it. Starts false, so a park that opens with her standing on
   * a platform — a `/spawn` link, a restored save — has her waiting.
   */
  private wasOn = false;

  constructor(id: string, text: string, camera: IsoCamera) {
    this.text = text;
    this.camera = camera;
    // Over the scenery: she waits under the platform's canopy, which stands
    // nearer the camera than the bubble and cut it to "Waitin… tr…" (LABELS.md).
    this.label = new SpeechBubble({ id: `platform-wait:${id}`, item: 'player', kind: 'speech' }, undefined, { overScenery: true });
  }

  /** True while she is waiting on a platform for the ride. */
  get waiting(): boolean {
    return this.waitingNow;
  }

  /** Given the player once: the bubble rides over her head. */
  attachPlayer(player: Player): void {
    this.player = player;
    player.group.add(this.label.sprite);
  }

  /** Once a frame, by the ride, after its vehicle has moved. */
  update(ride: PlatformWaitRide): void {
    const player = this.player;
    if (!player) return;
    if (player.riding) {
      // On this ride or another: whatever sets her down, it is not a step onto the platform.
      this.wasOn = true;
      this.waitingNow = false;
    } else if (!ride.onPlatform(player)) {
      this.wasOn = false;
      this.waitingNow = false;
    } else {
      if (!this.wasOn) this.waitingNow = true;
      this.wasOn = true;
      if (this.waitingNow && ride.tryBoard()) this.waitingNow = false;
    }
    this.label.setText(this.waitingNow ? this.text : null);
    if (this.waitingNow) {
      this.label.anchorAt(0, player.label.sprite.position.y, 0);
      this.label.updateScreenSize(this.camera);
    }
  }

  dispose(): void {
    this.label.sprite.removeFromParent();
    this.label.dispose();
  }
}
